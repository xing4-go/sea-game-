import { offshore } from './offshore.js'
import { wave,surfaceWaveGLSL } from './paint.js'
import { trackDiver } from './encounters.js'
import { seabed } from './seabed.js'
import { additionalSpecies } from './species.js'
import { wildlife, school, discover } from './animals.js'
import { marineLife } from './life.js'
import { biomes } from './biomes.js'
import { seeded } from './rng.js'
import {
  ground,
  getSurfaceLandmarkLayout,
  registerShoreObstacles,
  getRelicPosition
} from './routes.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  PBR_TIERS,
  addPart,
  addUnlit,
  strut,
  latheY,
  createFresnelGlassMaterial,
  bakeTiered,
  bakeUnlit
} from './craft.js'

const PI = Math.PI
const tau = PI * 2

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}

export function mesh(parent, geo, color, x = 0, y = 0, z = 0, lit = true) {
  const mat = lit ? new T.MeshStandardMaterial({ color, flatShading: true }) : new T.MeshBasicMaterial({ color })
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

function coastalRockGeo(seed) {
  const geo = new T.IcosahedronGeometry(1, 2)
  const p = geo.attributes.position
  const cols = new Float32Array(p.count * 3)
  const cWet = new T.Color(0x132238)
  const cMid = new T.Color(0x213a5a)
  const cCrest = new T.Color(0x3a5b82)
  const col = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const strata = 0.11 * Math.sin(y * 7.5 + seed) + 0.08 * Math.cos(x * 5.2 - z * 4.7 + seed)
    const crag = 1 + strata + 0.06 * Math.sin(x * 11 + y * 6 + z * 9)
    p.setXYZ(i, x * crag, y * (0.94 + 0.08 * strata), z * crag)
    const h = T.MathUtils.clamp((y + 1) * 0.5, 0, 1)
    col.copy(cWet).lerp(cMid, T.MathUtils.smoothstep(h, 0.12, 0.58))
    col.lerp(cCrest, T.MathUtils.smoothstep(h, 0.62, 1.0) * 0.72)
    cols[i * 3] = col.r
    cols[i * 3 + 1] = col.g
    cols[i * 3 + 2] = col.b
  }
  geo.deleteAttribute('uv')
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  return geo
}

function addCoastalRock(parent, x, y, z, rx, ry, rz, seed) {
  const m = addPart(parent, coastalRockGeo(seed), 0xffffff, x, y, z, 'stone')
  m.scale.set(rx, ry, rz)
  return m
}

function gableRoofGeo(width, depth, ridgeH) {
  const hw = width * 0.5
  const shape = new T.Shape()
  shape.moveTo(-hw, 0)
  shape.lineTo(0, ridgeH)
  shape.lineTo(hw, 0)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1
  })
  geo.translate(0, 0, -depth * 0.5)
  geo.computeVertexNormals()
  return geo
}

let glowMapCache = null
export function getGlowMap() {
  if (typeof document === 'undefined') return null
  if (glowMapCache) return glowMapCache
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const fill = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  ;['#ffffffff', '#ffffff7a', '#ffffff26', '#ffffff00'].forEach((v, i) => fill.addColorStop([0, 0.14, 0.43, 1][i], v))
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 128, 128)
  glowMapCache = new T.CanvasTexture(c)
  return glowMapCache
}

export function glow(g, x, y, z, size, color) {
  const m = new T.Sprite(new T.SpriteMaterial({
    map: getGlowMap(),
    color,
    blending: T.AdditiveBlending,
    depthWrite: false
  }))
  g.add(m)
  m.position.set(x, y, z)
  m.scale.setScalar(size)
  return m
}

// Parametric lofted wooden sailboat hull (sharp bow stem, flared clinker topsides, rising sheer, flat transom).
function createLoftedHullGeometry() {
  const Nu = 32
  const Nv = 14
  const positions = []
  const colors = []
  const indices = []

  const cBottom = new T.Color(0x442034)
  const cStripe = new T.Color(0xebb45c)
  const cPlankA = new T.Color(0x8e4228)
  const cPlankB = new T.Color(0xa9522e)
  const cSheer = new T.Color(0xffb950)
  const cInner = new T.Color(0x8a4828)
  const cTransom = new T.Color(0x7a3824)
  const cRail = new T.Color(0x63301c)

  function halfBeam(u) {
    if (u <= 0.52) {
      const s = Math.sin((u / 0.52) * Math.PI * 0.5)
      return 0.015 + 0.945 * Math.pow(s, 0.78)
    }
    const c = Math.cos(((u - 0.52) / 0.48) * Math.PI * 0.5)
    return 0.62 + 0.34 * Math.pow(Math.max(0, c), 1.35)
  }
  function sheerY(u) {
    const fwd = Math.max(0, (0.56 - u) / 0.56)
    const aft = Math.max(0, (u - 0.56) / 0.44)
    return 0.72 + 0.22 * Math.pow(fwd, 1.9) + 0.10 * Math.pow(aft, 1.8)
  }
  function keelY(u) {
    const fwd = Math.max(0, (0.42 - u) / 0.42)
    const aft = Math.max(0, (u - 0.42) / 0.58)
    return -0.24 + 0.50 * Math.pow(fwd, 2.3) + 0.12 * Math.pow(aft, 1.7)
  }
  function zOf(u) {
    return -2.18 + u * 4.20
  }
  function outerPt(u, v, side) {
    const hb = halfBeam(u)
    const y0 = keelY(u)
    const y1 = sheerY(u)
    const fullness = 0.35 + 0.65 * Math.sin(Math.min(1, u / 0.6) * Math.PI * 0.5)
    const xFrac = Math.pow(Math.sin(v * Math.PI * 0.5), 1.0 - 0.42 * fullness)
    const flare = 1 + 0.08 * (1 - u) * Math.pow(v, 2.4)
    const clinker = 0.008 * Math.sin(v * Math.PI * 10) * (1 - Math.exp(-v * 6))
    const x = side * (hb * xFrac * flare + clinker)
    const y = y0 + (y1 - y0) * Math.pow(v, 0.86)
    return [x, y, zOf(u)]
  }
  function hullColor(v) {
    if (v < 0.25) return cBottom
    if (v < 0.33) return cStripe
    if (v >= 0.86) return cSheer
    return Math.floor(v * 14) % 2 === 0 ? cPlankA : cPlankB
  }

  function pushVert(x, y, z, col) {
    const idx = positions.length / 3
    positions.push(x, y, z)
    colors.push(col.r, col.g, col.b)
    return idx
  }

  // Outer port (-1) & starboard (+1) clinker planked shells
  for (const side of [-1, 1]) {
    const base = positions.length / 3
    for (let i = 0; i <= Nu; i++) {
      const u = i / Nu
      for (let j = 0; j <= Nv; j++) {
        const v = j / Nv
        const [x, y, z] = outerPt(u, v, side)
        pushVert(x, y, z, hullColor(v))
      }
    }
    const stride = Nv + 1
    for (let i = 0; i < Nu; i++) {
      for (let j = 0; j < Nv; j++) {
        const a = base + i * stride + j
        const b = a + stride
        const c = b + 1
        const d = a + 1
        if (side > 0) indices.push(a, d, c, a, c, b)
        else indices.push(a, c, d, a, b, c)
      }
    }
  }

  // Inner hull bulwark lining + varnished gunwale rub-rail cap
  const wallT = 0.055
  for (const side of [-1, 1]) {
    const base = positions.length / 3
    for (let i = 0; i <= Nu; i++) {
      const u = i / Nu
      const [ox, oy, oz] = outerPt(u, 1, side)
      const ix = side * Math.max(0.01, Math.abs(ox) - wallT)
      const soleY = Math.min(oy - 0.05, 0.50)
      const sx = side * Math.max(0.01, Math.abs(ox) - wallT * 1.45)
      pushVert(ox, oy, oz, cRail)          // 0: meet the outer shell exactly
      pushVert(ix, oy + 0.015, oz, cRail)  // 1: inner rail
      pushVert(sx, soleY, oz, cInner)      // 2: inner cockpit wall base
    }
    for (let i = 0; i < Nu; i++) {
      const r0 = base + i * 3
      const r1 = r0 + 3
      if (side > 0) {
        indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1)
        indices.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1)
      } else {
        indices.push(r0, r1 + 1, r0 + 1, r0, r1, r1 + 1)
        indices.push(r0 + 1, r1 + 2, r0 + 2, r0 + 1, r1 + 1, r1 + 2)
      }
    }
  }

  // Closed flat transom stern at u = 1.0
  const transomCenter = pushVert(0, 0.42, zOf(1), cTransom)
  const transomRing = []
  for (let j = 0; j <= Nv; j++) {
    const [x, y, z] = outerPt(1, j / Nv, 1)
    transomRing.push(pushVert(x, y, z, j >= Nv - 1 ? cSheer : cTransom))
  }
  for (let j = Nv; j >= 0; j--) {
    const [x, y, z] = outerPt(1, j / Nv, -1)
    transomRing.push(pushVert(x, y, z, j >= Nv - 1 ? cSheer : cTransom))
  }
  for (let k = 0; k < transomRing.length - 1; k++) {
    indices.push(transomCenter, transomRing[k], transomRing[k + 1])
  }

  // Close the narrow stem between the two shells, including the inner rail.
  let stem = positions.length / 3
  for (let j=0; j<=Nv; j++) {
    for (const side of [-1,1]) pushVert(...outerPt(0,j/Nv,side),cRail)
    if (j) indices.push(stem,stem+2,stem+1,stem+1,stem+2,stem+3)
    if (j) stem+=2
  }

  // Follow the very same stations as the bulwarks. Interpolate at the two
  // coamings so the well fits the curved hull without gaps at oblique angles.
  const caulk = new T.Color(0x502920)
  const teak = [0xbd773e,0xb86b34,0xa85c31,0xc37c41,0xb36533].map(c=>new T.Color(c))
  function section(z, raised) {
    const f=T.MathUtils.clamp((z+2.18)/4.2,0,1)*Nu
    const i=Math.min(Nu-1,Math.floor(f))
    const [ax,ay]=outerPt(i/Nu,1,1)
    const [bx,by]=outerPt((i+1)/Nu,1,1)
    const y=T.MathUtils.lerp(ay,by,f-i)
    const x=T.MathUtils.lerp(ax,bx,f-i)
    const top=raised ? y-.021 : .538
    const width=Math.max(.01,x-wallT*(1+.45*(y+.015-top)/(y+.015-.5)))
    return {z,top,width:Math.min(x-.001,width+.005)}
  }
  function deck(z0,z1,raised) {
    const rows=[section(z0,raised)]
    for(let i=1;i<Nu;i++) {
      const z=zOf(i/Nu)
      if(z>z0 && z<z1) rows.push(section(z,raised))
    }
    rows.push(section(z1,raised))
    // Two flush caulking seams per board share edges with the planks.
    for(let j=0;j<13;j++){
      const tint=teak[(j*3+(raised?1:0))%teak.length]
      for(const [l,r,col] of [[0,.022,caulk],[.022,.978,tint],[.978,1,caulk]]){
        const base=positions.length/3
        for(const {z,top,width} of rows){
          pushVert(width*(2*(j+l)/13-1),top,z,col)
          pushVert(width*(2*(j+r)/13-1),top,z,col)
        }
        for(let k=base;k<positions.length/3-2;k+=2)
          indices.push(k,k+2,k+1,k+1,k+2,k+3)
      }
    }
    if(!raised)return
    for(const row of [rows[0],rows.at(-1)]){
      const {z,top,width}=row
      const w=section(z,false).width
      const a=positions.length/3
      pushVert(-w,.5,z,cInner)
      pushVert(w,.5,z,cInner)
      pushVert(-width,top,z,cInner)
      pushVert(width,top,z,cInner)
      if(z===z1) indices.push(a,a+1,a+2,a+2,a+1,a+3)
      else indices.push(a,a+2,a+1,a+1,a+2,a+3)
    }
  }
  deck(zOf(0),-.74,true)
  deck(-.74,1.49,false)
  deck(1.49,zOf(1),true)

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return { geo, halfBeam, sheerY, zOf }
}

export function boat(scene) {
  const rng = seeded('boat-fabric-v2')
  const g = group(scene)
  const hullGroup = group(g)

  // --- 1. Parametric Lofted Wooden Hull + Deep Curved Keel Fin ---
  const { geo: hullGeo, halfBeam, sheerY, zOf } = createLoftedHullGeometry()
  addPart(hullGroup, hullGeo, 0xffffff, 0, 0, 0, 'wood')

  // Deep curved keel fin & bow stempost
  const keelShape = new T.Shape()
  keelShape.moveTo(-2.14, 0.24)
  keelShape.quadraticCurveTo(-1.45, -0.36, -0.25, -0.45)
  keelShape.quadraticCurveTo(0.95, -0.46, 1.98, -0.34)
  keelShape.lineTo(1.98, -0.06)
  keelShape.lineTo(-2.14, 0.36)
  keelShape.closePath()
  const keelGeo = new T.ExtrudeGeometry(keelShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2
  })
  keelGeo.translate(0, 0, -0.045)
  keelGeo.rotateY(-Math.PI / 2)
  addPart(hullGroup, keelGeo, 0x3a1d30, 0, 0, 0, 'wood')

  // --- 2. Recessed Planked Cockpit Well, Foredeck, Stern Deck & Thwart Benches ---
  // The cockpit sole, decks and bulkheads are lofted with the hull above.
  addPart(hullGroup,new T.CylinderGeometry(.142,.157,.055,28),0x61301d,0,.565,0,'wood')
  addPart(hullGroup,new T.CylinderGeometry(.107,.122,.043,28),0xca8d46,0,.613,0,'metal')
  // Raised cockpit coaming lip framing the cockpit well
  addPart(hullGroup, new T.BoxGeometry(1.36, 0.095, 0.065), 0x6c351e, 0, 0.78, -0.74, 'wood')
  addPart(hullGroup, new T.BoxGeometry(1.22, 0.095, 0.065), 0x6c351e, 0, 0.76, 1.49, 'wood')
  for (const side of [-1, 1]) {
    strut(hullGroup, 0x6c351e, [side * 0.68, 0.77, -0.74], [side * 0.74, 0.74, 0.36], 0.036, 1, 'wood', 8)
    strut(hullGroup, 0x6c351e, [side * 0.74, 0.74, 0.36], [side * 0.61, 0.76, 1.49], 0.036, 1, 'wood', 8)
    // Tie the coaming to the hull with curved ribs instead of floating rails.
    for(const z of [-.62,.02,.64,1.38]){
      const u=(z+2.18)/4.2
      const x=side*(halfBeam(u)*(1+.08*(1-u))-.064)
      strut(hullGroup,0x804220,[x*.963,.534,z],[x,sheerY(u),z],.029,1,'wood',10)
      strut(hullGroup,0x864528,[x,sheerY(u)-.015,z],[side*(z>1?.62:.71),.741,z],.029,1,'wood',10)
    }
    // Stanchion posts along gunwales
    for (let i = -3; i <= 3; i++) {
      const z = i * 0.45
      const u = T.MathUtils.clamp((z + 2.18) / 4.20, 0.08, 0.94)
      const x = side * (halfBeam(u) - 0.025)
      const y = sheerY(u)
      strut(hullGroup, 0xbc7c3b, [x, y - 0.04, z], [x, y + 0.16, z], 0.026, 0.82, 'wood', 8)
    }
  }
  // Foredeck teak hatch with brass ring & hinges
  addPart(hullGroup, new T.BoxGeometry(0.46, 0.126, 0.42), 0x68331c, 0, 0.796, -1.24, 'wood')
  addPart(hullGroup, new T.BoxGeometry(0.41, 0.028, 0.37), 0xb86e37, 0, 0.865, -1.24, 'wood')
  const hatchRing = addPart(hullGroup, new T.TorusGeometry(0.036, 0.008, 6, 16), 0xf2b246, 0, 0.885, -1.12, 'metal')
  hatchRing.rotation.x = Math.PI / 2
  for (const s of [-1, 1]) {
    addPart(hullGroup, new T.BoxGeometry(0.055, 0.018, 0.036), 0xf2b246, s * 0.13, 0.872, -1.43, 'metal')
  }
  // Twin thwart benches with supporting wooden hanging knees
  for (const bz of [-0.34, 1.18]) {
    const bu = (bz + 2.18) / 4.20
    const bw = halfBeam(bu) * 1.66
    addPart(hullGroup, new T.BoxGeometry(bw, 0.072, 0.30), 0xef9a52, 0, 0.72, bz, 'wood')
    for (const side of [-1, 1]) {
      strut(hullGroup, 0x7c3e24, [side * (bw * 0.44), 0.70, bz], [side * (bw * 0.48), 0.53, bz], 0.036, 0.85, 'wood', 6)
    }
  }
  // Coiled bow mooring line on foredeck
  for (let c = 0; c < 3; c++) {
    const coil = addPart(hullGroup, new T.TorusGeometry(0.065 + c * 0.028, 0.015, 8, 32), 0xc8a46e, 0.397, 0.777 + c * 0.003, -1.04, 'wood')
    coil.rotation.x = Math.PI / 2 + .105
  }
  // 4 brass mooring cleats (2 bow, 2 stern) & gunwale chainplates
  for (const [cx, cy, cz] of [[-0.40, 0.86, -1.52], [0.40, 0.86, -1.52], [-0.56, 0.81, 1.72], [0.56, 0.81, 1.72]]) {
    strut(hullGroup, 0xf2b246, [cx, cy - 0.02, cz], [cx, cy + 0.035, cz], 0.016, 0.9, 'metal', 8)
    strut(hullGroup, 0xf2b246, [cx, cy + 0.035, cz - 0.065], [cx, cy + 0.035, cz + 0.065], 0.014, 1, 'metal', 8)
  }

  // --- 3. Bowsprit, Bobstay, Tapered Mast, Mast Hoops & Standing Rigging ---
  strut(hullGroup, 0x6d3720, [0, 0.87, -1.58], [0, 1.07, -2.84], 0.056, 0.62, 'wood', 12)
  addPart(hullGroup, new T.TorusGeometry(0.044, 0.012, 8, 16), 0xf2b246, 0, 0.95, -2.14, 'metal')
  // Bobstay bracing bowsprit tip to bow cutwater
  strut(hullGroup, 0x7c4f31, [0, 1.05, -2.76], [0, 0.28, -2.14], 0.013, 1, 'wood', 6)

  // Tapered wooden mast + brass gooseneck + 6 mast hoops (luff rings)
  strut(hullGroup, 0x683420, [0, 0.52, 0], [0, 4.78, 0], 0.082, 0.48, 'wood', 14)
  addPart(hullGroup, new T.CylinderGeometry(0.088, 0.092, 0.09, 14), 0xf2b246, 0, 1.66, 0, 'metal')
  addPart(hullGroup, new T.BoxGeometry(0.05, 0.06, 0.09), 0xf2b246, 0, 1.66, 0.08, 'metal')
  for (let i = 0; i < 6; i++) {
    const hy = 1.92 + i * 0.44
    const r = 0.096 - i * 0.005
    const hoop = addPart(hullGroup, new T.TorusGeometry(r, 0.011, 6, 18), 0xd89c44, 0, hy, 0.012, 'metal')
    hoop.rotation.x = Math.PI / 2
  }
  // Taut forestay, backstay & twin side shrouds with brass chainplates
  strut(hullGroup, 0x784a2d, [0, 4.48, -0.04], [0, 1.07, -2.78], 0.014, 1, 'wood', 6)
  strut(hullGroup, 0x784a2d, [0, 4.54, 0.04], [0, 0.80, 1.98], 0.012, 1, 'wood', 6)
  for (const side of [-1, 1]) {
    // Sweep the shrouds aft to clear the forward sightline from the port seat.
    for(const [z,head,radius] of [[.94,4.38,.011],[.68,3.2,.009]]){
      const u=(z+2.18)/4.2
      const x=side*(halfBeam(u)*(1+.08*(1-u))-.025),y=sheerY(u)
      strut(hullGroup,0x784a2d,[0,head,0],[x,y+.11,z],radius,1,'wood',8)
      strut(hullGroup,0xbc8248,[x,y-.015,z],[x,y+.11,z],.021,.83,'metal',10)
      addPart(hullGroup,new T.BoxGeometry(.045,.105,.075),0xf2b246,x,y-.029,z,'metal')
    }
    // Stern lantern posts + brass/iron lantern cages
    strut(hullGroup, 0x4a2422, [side * 0.62, 0.74, 1.38], [side * 0.62, 1.15, 1.38], 0.032, 0.92, 'wood', 10)
    addPart(hullGroup, new T.CylinderGeometry(0.145, 0.145, 0.042, 12), 0x633519, side * 0.62, 1.16, 1.38, 'metal')
    addPart(hullGroup, new T.CylinderGeometry(0.04, 0.155, 0.075, 12), 0x633519, side * 0.62, 1.44, 1.38, 'metal')
    for (let j = 0; j < 4; j++) {
      const a = (j * PI) / 2 + PI / 4
      strut(hullGroup, 0x572717,
        [side * 0.62 + 0.125 * Math.cos(a), 1.17, 1.38 + 0.125 * Math.sin(a)],
        [side * 0.62 + 0.125 * Math.cos(a), 1.42, 1.38 + 0.125 * Math.sin(a)],
        0.011, 1, 'metal', 6)
    }
  }
  bakeTiered(hullGroup, 'wood')

  // --- 4. Glowing Stern Lantern Cores (1 draw call) + Fresnel Glass Chimneys (1 draw call) ---
  const lanternCores = group(g)
  const glassParts = []
  for (const side of [-1, 1]) {
    addUnlit(lanternCores, new T.SphereGeometry(0.072, 12, 8), 0xffec8c, side * 0.62, 1.29, 1.38)
    const pane = new T.CylinderGeometry(0.112, 0.112, 0.24, 14, 1, true)
    pane.translate(side * 0.62, 1.29, 1.38)
    glassParts.push(pane)
    glow(g, side * 0.62, 1.29, 1.38, 2.2, 0xff9d31)
  }
  bakeUnlit(lanternCores)
  const lanternGlassGeo = mergeGeometries(glassParts, false)
  for (const gp of glassParts) gp.dispose()
  const lanternGlass = new T.Mesh(lanternGlassGeo, createFresnelGlassMaterial({
    tint: 0xffd27a,
    rim: 0xfff6d2,
    opacity: 0.22,
    rimOpacity: 0.72,
    power: 2.0,
    side: T.DoubleSide
  }))
  g.add(lanternGlass)

  // --- 5. Hinged Boom, Mainsheet Pulley Blocks & Painterly Linen Mainsail ---
  const boomRig = group(g, 0, 0, 0)
  const boomGroup = group(boomRig)
  // Hinged wooden boom along sail foot (clears helmsman's head at y = 1.66)
  strut(boomGroup, 0x6b351e, [0, 1.66, 0.05], [0, 1.68, 1.78], 0.044, 0.80, 'wood', 12)
  // Mainsheet tackle & wooden pulley blocks anchored cleanly inside hull beam at full swing
  addPart(boomGroup, new T.BoxGeometry(0.055, 0.095, 0.075), 0x8f4c26, 0, 1.59, 1.48, 'wood')
  addPart(boomGroup, new T.BoxGeometry(0.055, 0.095, 0.075), 0x8f4c26, 0, 0.87, 1.36, 'wood')
  strut(boomGroup, 0xc8a46e, [-0.018, 1.58, 1.48], [-0.018, 0.88, 1.36], 0.010, 1, 'wood', 6)
  strut(boomGroup, 0xc8a46e, [0.018, 1.58, 1.48], [0.018, 0.88, 1.36], 0.010, 1, 'wood', 6)
  bakeTiered(boomGroup, 'wood')

  // Painterly Van Gogh linen mainsail (preserving the 512px canvas texture & ✦ emblem)
  const sail = new T.PlaneGeometry(1, 1, 20, 20)
  const sailPos = sail.attributes.position
  const sailUv = sail.attributes.uv
  function updateMainsail(t, fill) {
    for (let i = 0; i < sailPos.count; i++) {
      const u = sailUv.getX(i) // 0 at mast luff -> 1 at leech/clew
      const h = sailUv.getY(i) // 0 at boom foot -> 1 at masthead peak
      const chord = (1 - h * 0.86) * 1.68
      const z = 0.07 + u * chord
      const y = 1.70 + h * 2.84
      const camber = Math.sin(u * PI) * Math.sin(Math.min(1, 0.12 + (1 - h) * 0.92) * PI)
      const ripple = 0.07 * Math.sin(t * 2.3 + h * 3.4 - u * 2.2)
      const x = (fill + ripple) * camber
      sailPos.setXYZ(i, x, y, z)
    }
    sailPos.needsUpdate = true
    sail.computeVertexNormals()
  }
  updateMainsail(0, 0.36)
  const cloth = new T.Mesh(sail, new T.MeshStandardMaterial({
    color: 0xffce84,
    emissive: 0x925021,
    roughness: 0.78,
    metalness: 0.03,
    side: T.DoubleSide
  }))
  boomRig.add(cloth)

  if (typeof document !== 'undefined') {
    const fabric = document.createElement('canvas')
    fabric.width = fabric.height = 512
    const ctx = fabric.getContext('2d')
    ctx.fillStyle = '#ffedbc'
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#92411313' : '#fffce62f'
      ctx.fillRect(rng() * 512, rng() * 512, 1 + rng() * 3, rng() * 82)
    }
    ctx.fillStyle = '#ae4024'
    ctx.fillRect(0, 469, 512, 11)
    ctx.fillRect(0, 488, 512, 5)
    ctx.fillStyle = '#bd552f'
    ctx.font = '170px Georgia'
    ctx.fillText('✦', 218, 377)
    cloth.material.map = new T.CanvasTexture(fabric)
    cloth.material.emissive.setHex(0x512608)
  }

  // --- 6. Sculpted Triangular Jib / Staysail along the Forestay ---
  const jibGeo = new T.PlaneGeometry(1, 1, 12, 12)
  const jibPos = jibGeo.attributes.position
  const jibUv = jibGeo.attributes.uv
  function updateJib(t, fill, sheetSide) {
    // A high-cut cruising jib keeps the sea and horizon visible under its foot.
    const clewX = sheetSide * 0.34
    const clewY = 2.17
    const clewZ = -0.34
    for (let i = 0; i < jibPos.count; i++) {
      const u = jibUv.getX(i) // 0 at forestay luff -> 1 toward clew
      const h = jibUv.getY(i) // 0 at foot -> 1 at head
      // Point along forestay luff
      const luffY = 1.42 + h * (4.44 - 1.42)
      const luffZ = -2.49 + h * (-0.05 - -2.49)
      const span = 1 - h
      const xBase = clewX * u * span
      const y = luffY + (clewY - 1.42) * u * span
      const z = luffZ + (clewZ + 2.49) * u * span
      const belly = Math.sin(u * PI) * Math.sin(Math.min(1, 0.1 + span * 0.9) * PI)
      const ripple = 0.045 * Math.sin(t * 2.7 + h * 3.8)
      jibPos.setXYZ(i, xBase + sheetSide * (fill * 0.72 + ripple) * belly, y, z)
    }
    jibPos.needsUpdate = true
    jibGeo.computeVertexNormals()
  }
  updateJib(0, 0.36, 1)
  const jib = new T.Mesh(jibGeo, new T.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: 0x4a2409,
    roughness: 0.78,
    metalness: 0.03,
    side: T.DoubleSide
  }))
  g.add(jib)

  // --- 7. Multi-Segment Undulating Cloth Masthead Pennant ---
  const penSegs = 14
  const penGeo = new T.PlaneGeometry(1.0, 0.24, penSegs, 1)
  const penPos = penGeo.attributes.position
  const penUv = penGeo.attributes.uv
  function updatePennant(t, speed) {
    const amp = 0.08 + Math.min(0.14, speed * 0.012)
    const freq = 5.4 + Math.min(4.0, speed * 0.32)
    for (let i = 0; i < penPos.count; i++) {
      const u = penUv.getX(i) // 0 at masthead -> 1 at trailing tip
      const v = penUv.getY(i) - 0.5
      const halfH = 0.13 * (1 - u * 0.88)
      const z = u * 0.98
      const x = Math.sin(t * freq - u * 5.2) * amp * u * u
      const y = 4.70 + v * 2 * halfH - 0.04 * u + Math.cos(t * freq * 0.5 - u * 3.1) * 0.02 * u
      penPos.setXYZ(i, x, y, z)
    }
    penPos.needsUpdate = true
    penGeo.computeVertexNormals()
  }
  updatePennant(0, 0)
  const pennant = new T.Mesh(penGeo, new T.MeshBasicMaterial({ color: 0xff4933, side: T.DoubleSide }))
  g.add(pennant)

  let smoothBoom = 0.67
  g.userData.boomRig = boomRig
  g.userData.jib = jib
  g.userData.pennant = pennant

  g.userData.billow = (t, turn = 0, speed = 0) => {
    const spd = Math.max(0, speed)
    const targetBoom = T.MathUtils.clamp(0.67 - turn * 0.34, 0.12, 0.98) + Math.sin(t * 1.1) * 0.045
    smoothBoom += (targetBoom - smoothBoom) * 0.14
    boomRig.rotation.y = smoothBoom
    const fill = 0.28 + Math.min(1, spd / 10) * 0.28
    updateMainsail(t, fill)
    updateJib(t, fill, T.MathUtils.clamp(smoothBoom * 4.5, -1, 1))
    updatePennant(t, spd)
    pennant.rotation.y = smoothBoom * 1.2
  }

  const lamp = new T.PointLight(0xff9b31, 10, 5)
  lamp.position.set(0, 1.63, 1.44)
  g.add(lamp)
  return g
}

function floatingKelp(parent) {
  const rng = seeded('drift-rafts')
  const geom = new T.BufferGeometry()
  const vertices = [], colors = [], triangles = []
  for (let i=0; i<145; i++) {
    const x = (i%2 ? -1 : 1)*(3.8+rng()*36)
    const z = rng()*156-61
    for(let j=0;j<12;j++){
      const first=vertices.length/3
      const a=rng()*tau,length=1.6+rng()*3.2
      const hue=new T.Color().setHSL(.14+rng()*.15,.68,.17+rng()*.14)
      const dx=Math.cos(a),dz=Math.sin(a)
      for(let k=0;k<=14;k++){
        const u=k/14
        const width=.165*Math.sin(PI*u)**.65*(1+.22*Math.sin(u*38))
        const offset=.21*Math.sin(u*6+a)
        for(let m=-1;m<=1;m++){
          const lateral=offset+width*m
          const y=.04+.14*Math.sin(u*5+a)+.035*(1-Math.abs(m))
          vertices.push(x+dx*u*length-dz*lateral,y,z+dz*u*length+dx*lateral)
          const gain=(.47+u*.75)*(m===0?1.25:.8)
          colors.push(hue.r*gain,hue.g*gain,hue.b*gain)
        }
        if(k<14) for(let col=0;col<2;col++){
          const n=first+k*3+col
          triangles.push(n,n+3,n+1,n+1,n+3,n+4)
        }
      }
    }
  }
  geom.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geom.setIndex(triangles)
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  const time={value:0}
  mat.customProgramCacheKey=()=>'floating-kelp-wave-v1'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.kelpTime=time
    shader.vertexShader='uniform float kelpTime;\n'+surfaceWaveGLSL+'\n'+shader.vertexShader.replace('#include <begin_vertex>', `
     #include <begin_vertex>
     transformed.y+=surfaceHeight(position.xz,kelpTime,${biomes[1].swell});
    `)
  }
  parent.add(new T.Mesh(geom,mat))
  return t=>{time.value=t}
}

// Pillar 1: Batched floating fallen mangrove leaves & drifting propagules riding Ch.III tidal ripples.
function floatingMangroveLeaves(parent) {
  const rng = seeded('mangrove-drift-leaves-v1')
  const positions = []
  const colors = []
  const indices = []
  const palette = [0xd89634, 0xa84d26, 0x7a8a32, 0xb7aa3b, 0xc7772c]
  const col = new T.Color()

  // 340 curved fallen ovate mangrove leaves + 60 slender floating propagule pods (= 400 pieces in 1 mesh)
  const totalCount = 400
  for (let i = 0; i < totalCount; i++) {
    const isPod = i >= 340
    const side = i % 2 ? 1 : -1
    // Concentrated along mangrove banks (|x| in [6, 24]) with natural drifts into tidal eddies
    const x = i < 290 ? side * (6.2 + rng() * 17.5) : (rng() - 0.5) * 32
    const z = i % 3 ? -49 + rng() * 65 : 16 + rng() * 80
    const yaw = rng() * tau
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    const len = isPod ? (0.34 + rng() * 0.22) : (0.24 + rng() * 0.22)
    const wid = isPod ? 0.042 : (0.10 + rng() * 0.085)
    const baseY = 0.036 + rng() * 0.024
    col.setHex(isPod ? (i % 2 ? 0x627c34 : 0x7c5a2c) : palette[i % palette.length])
    const bright = 0.85 + rng() * 0.30

    // 6-vertex curved arched diamond/ovate leaf strip (4 triangles)
    const base = positions.length / 3
    const pts = [
      [0, baseY + 0.014, -len * 0.5, 0.82],
      [-wid, baseY + 0.022, -len * 0.08, 0.96],
      [0, baseY + 0.006, 0, 1.08],
      [wid, baseY + 0.022, -len * 0.08, 0.96],
      [0, baseY + 0.018, len * 0.5, 1.14]
    ]
    for (let k = 0; k < pts.length; k++) {
      const [lx, ly, lz, shade] = pts[k]
      const wx = x + lx * cy + lz * sy
      const wz = z - lx * sy + lz * cy
      positions.push(wx, ly, wz)
      colors.push(
        Math.min(1, col.r * bright * shade),
        Math.min(1, col.g * bright * shade),
        Math.min(1, col.b * bright * shade)
      )
    }
    indices.push(
      base, base + 1, base + 2,
      base, base + 2, base + 3,
      base + 1, base + 4, base + 2,
      base + 2, base + 4, base + 3
    )
  }

  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geom.setIndex(indices)
  geom.computeVertexNormals()

  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const leafTime = { value: 0 }
  mat.customProgramCacheKey = () => 'mangrove-leaves-wave-v1'
  mat.onBeforeCompile = shader => {
    shader.uniforms.leafTime = leafTime
    shader.vertexShader = 'uniform float leafTime;\n' + surfaceWaveGLSL + '\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed.y += surfaceHeight(position.xz, leafTime, ${biomes[2].swell});
      `)
  }
  const meshObj = new T.Mesh(geom, mat)
  meshObj.userData.landmarkKind = 'floatingMangroveLeaves'
  parent.add(meshObj)
  return t => { leafTime.value = t }
}

// Overlapping Gaussian cross sections, sampled more closely near the lens.
// Billboard each slice independently so even an end-on sweep has no hard rim.
function lighthouseBeam(time, dir) {
  const count = 72
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 offset;
      varying float along;
      varying float sideView;
      void main(){
        along = instanceMatrix[3].x / 36.0;
        vec4 center = modelViewMatrix * instanceMatrix[3];
        vec3 axis = normalize(modelViewMatrix[0].xyz);
        sideView = length(cross(axis, normalize(center.xyz)));
        offset = position.xy;
        center.xy += offset * instanceMatrix[0].x;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float along;
      varying float sideView;
      uniform float time;
      void main(){
        float r2 = dot(offset, offset);
        float s = along;
        float haze = exp(-5.5*r2);
        float core = exp(-22.0*r2);
        float mist = 0.93 + 0.07*sin(26.0*s-time*0.8)*sin(9.0*s+time*0.51);
        float fade = exp(-2.05*s) * (1.0-smoothstep(0.52,1.0,s));
        float intensity = (0.078*haze+0.105*core) * mix(0.14,1.0,sideView);
        vec3 tint = mix(vec3(1.0,0.97,0.80),vec3(1.0,0.66,0.27),smoothstep(0.0,0.52,s));
        gl_FragColor = vec4(tint, intensity * mist * fade * (1.0-smoothstep(0.65,1.0,r2)));
      }`
  })
  const beam = new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count)
  const transform = new T.Matrix4()
  for (let i = 0; i < count; i++) {
    const x = 36 * (Math.pow(10, i / (count - 1)) - 1) / 9
    const radius = 0.86 + x * 0.215
    beam.setMatrixAt(i, transform.makeScale(radius, radius, radius).setPosition(x, 0, 0))
  }
  beam.name = 'Lighthouse mist'
  beam.position.x = dir * 0.5
  beam.rotation.z = dir > 0 ? -0.10 : PI + 0.10
  return beam
}

export function landscape(scene) {
  let lighthouseRig = null
  const beamTime = { value: 0 }
  const animatedBuoys = []
  let kelp = null
  let mangroveLeaves = null

  const shores = biomes.map((zone, stage) => {
    const shore = group(scene)
    const cliffs = group(shore)
    const windows = group(shore)
    const layout = getSurfaceLandmarkLayout(stage)
    registerShoreObstacles(stage)

    if (layout.kind === 'harbour') {
      const hRng = seeded('harbour-m3-v1')
      // --- 1. Sculpted Coastal Headland & Skerry Rocks ---
      for (let rIdx = 0; rIdx < layout.rocks.length; rIdx++) {
        const r = layout.rocks[rIdx]
        addCoastalRock(cliffs, r.x, -1, r.z, r.rx, r.ry, r.rz, rIdx * 1.9)
      }

      // --- 2. Timber Pier with Weathered Planked Boardwalk, Stringers, X-Braced Pilings, Bollards & Dock Lanterns ---
      const plankTones = [0x8e5635, 0x7c4a2e, 0x6e432c, 0x995e3a]
      // Individual transverse weathered deck planks (x = 17.5..46.0)
      for (let p = 0; p < 58; p++) {
        const px = 17.55 + p * 0.495
        const tone = plankTones[(p + (p % 3)) % plankTones.length]
        addPart(cliffs, new T.BoxGeometry(0.45, 0.16, 3.62), tone, px, 1.22 + (p % 2) * 0.008, -33, 'wood')
      }
      // Longitudinal stringer beams & outer curb rub-rails
      for (const sz of [-34.52, -33.0, -31.48]) {
        addPart(cliffs, new T.BoxGeometry(28.8, 0.22, 0.20), 0x5c3a29, 31.8, 1.02, sz, 'wood')
      }
      for (const rz of [-34.72, -31.28]) {
        addPart(cliffs, new T.BoxGeometry(28.8, 0.16, 0.16), 0x6a432d, 31.8, 1.36, rz, 'wood')
      }
      // Timber piling bents + diagonal X-bracing + cast-iron mooring bollards
      for (let j = 0; j < 11; j++) {
        const bx = 18.2 + j * 2.72
        for (const pz of [-34.5, -31.5]) {
          addPart(cliffs, new T.CylinderGeometry(0.15, 0.20, 3.85, 10), 0x4b3328, bx, 0.02, pz, 'wood')
        }
        // Transverse crossbeam cap
        addPart(cliffs, new T.BoxGeometry(0.24, 0.22, 3.55), 0x563829, bx, 1.04, -33, 'wood')
        // Diagonal X-bracing between port & starboard pilings
        strut(cliffs, 0x523628, [bx, -0.55, -34.45], [bx, 0.96, -31.55], 0.068, 1, 'wood', 6)
        strut(cliffs, 0x523628, [bx, -0.55, -31.55], [bx, 0.96, -34.45], 0.068, 1, 'wood', 6)
        // Cast-iron mooring bollards on alternating bents
        if (j % 2 === 0 && j < 10) {
          for (const bz of [-34.62, -31.38]) {
            addPart(cliffs, new T.CylinderGeometry(0.12, 0.16, 0.34, 10), 0x2c3640, bx, 1.48, bz, 'metal')
            addPart(cliffs, new T.CylinderGeometry(0.16, 0.13, 0.08, 10), 0x3a4652, bx, 1.66, bz, 'metal')
          }
        }
      }
      // 3 warm iron dockside bollard-lanterns along the seaward pier edge
      for (const lx of [19.4, 27.6, 33.4]) {
        const lz = -34.58
        addPart(cliffs, new T.CylinderGeometry(0.06, 0.09, 1.35, 8), 0x2b3642, lx, 1.98, lz, 'metal')
        addPart(cliffs, new T.CylinderGeometry(0.18, 0.16, 0.06, 8), 0x384552, lx, 2.64, lz, 'metal')
        addPart(cliffs, new T.ConeGeometry(0.22, 0.22, 8), 0x2f3b48, lx, 3.04, lz, 'metal')
        addUnlit(windows, new T.SphereGeometry(0.11, 10, 8), 0xffe490, lx, 2.80, lz)
        glow(shore, lx, 2.80, lz, 3.8, 0xffb246)
      }

      // --- 3. Sculpted Coastal Lighthouse with Fresnel Glass Lantern Room & Rotating Brass Lens Drum ---
      const x = layout.lighthouse.x, z = layout.lighthouse.z
      // Stepped octagonal masonry foundation plinth
      addPart(cliffs, new T.CylinderGeometry(2.32, 2.62, 2.2, 8), 0x3b4d63, x, 0.3, z, 'stone')
      addPart(cliffs, new T.CylinderGeometry(2.08, 2.34, 1.5, 8), 0x4b5e73, x, 2.15, z, 'stone')
      // Arched keeper's door + stone architrave + 3 stone entry steps facing the pier
      addPart(cliffs, new T.BoxGeometry(0.55, 1.75, 1.05), 0x5c6e80, x - 1.92, 3.65, z, 'stone')
      addPart(cliffs, new T.BoxGeometry(0.18, 1.48, 0.72), 0x5b3624, x - 2.16, 3.56, z, 'wood')
      const arch = addPart(cliffs, new T.CylinderGeometry(0.46, 0.46, 0.56, 12), 0x5c6e80, x - 1.92, 4.52, z, 'stone')
      arch.rotation.z = PI * 0.5
      for (let st = 0; st < 3; st++) {
        addPart(cliffs, new T.BoxGeometry(0.45, 0.26, 1.25 + st * 0.18), 0x475a6f, x - 2.25 - st * 0.32, 2.72 - st * 0.24, z, 'stone')
      }
      addUnlit(windows, new T.SphereGeometry(0.09, 8, 6), 0xffdf82, x - 2.26, 4.46, z + 0.45)

      // Smooth 32-segment tapered whitewashed masonry tower (y = 2.6..13.5)
      addPart(cliffs, new T.CylinderGeometry(1.04, 1.94, 11.0, 32), 0xf6dfc2, x, 8.1, z, 'enamel')
      // Two crisp vermilion daymark bands (32-seg smooth)
      for (const by of [5.7, 10.1]) {
        const frac = (by - 2.6) / 11.0
        const rMid = 1.94 + (1.04 - 1.94) * frac
        addPart(cliffs, new T.CylinderGeometry(rMid + 0.01, rMid + 0.07, 1.12, 32), 0xc43929, x, by, z, 'enamel')
      }
      // Two recessed stairwell slit windows
      for (const wy of [7.5, 11.6]) {
        const frac = (wy - 2.6) / 11.0
        const wr = 1.94 + (1.04 - 1.94) * frac + 0.03
        addPart(cliffs, new T.BoxGeometry(0.42, 0.72, 0.14), 0x3b4856, x, wy, z + wr, 'metal')
        addUnlit(windows, new T.BoxGeometry(0.28, 0.56, 0.08), 0xffd570, x, wy, z + wr + 0.05)
      }

      // Cantilevered iron gallery deck + stone corbel + circular handrail + 16 slender balusters
      const corbel = latheY([[0, 1.02], [0.28, 1.28], [0.55, 1.66], [0.76, 1.68], [0.76, 1.02]], 28)
      addPart(cliffs, corbel, 0x455668, x, 13.05, z, 'stone')
      addPart(cliffs, new T.CylinderGeometry(1.70, 1.70, 0.16, 28), 0x2e3b48, x, 13.84, z, 'metal')
      const handRail = addPart(cliffs, new T.TorusGeometry(1.62, 0.045, 8, 32), 0x2e3b48, x, 14.56, z, 'metal')
      handRail.rotation.x = PI * 0.5
      const midRail = addPart(cliffs, new T.TorusGeometry(1.62, 0.025, 6, 32), 0x374554, x, 14.22, z, 'metal')
      midRail.rotation.x = PI * 0.5
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * tau
        addPart(cliffs, new T.CylinderGeometry(0.028, 0.032, 0.72, 6), 0x313e4b, x + Math.cos(a) * 1.62, 14.20, z + Math.sin(a) * 1.62, 'metal')
      }

      // Lantern room parapet + 8 iron astragal mullions + Copper Dome Cupola & Finial Spire
      addPart(cliffs, new T.CylinderGeometry(1.12, 1.16, 0.42, 24), 0x3b4958, x, 14.02, z, 'metal')
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * tau
        addPart(cliffs, new T.CylinderGeometry(0.038, 0.038, 1.48, 6), 0x2c3642, x + Math.cos(a) * 1.07, 14.92, z + Math.sin(a) * 1.07, 'metal')
      }
      // Copper dome cupola (oxidized warm copper-verdigris LatheGeometry) + ball finial & lightning spire
      const cupolaGeo = latheY([
        [0, 1.24],
        [0.14, 1.26],
        [0.34, 1.14],
        [0.68, 0.92],
        [1.02, 0.56],
        [1.24, 0.22],
        [1.34, 0.08]
      ], 24)
      addPart(cliffs, cupolaGeo, 0x3e7a6d, x, 15.62, z, 'metal')
      addPart(cliffs, new T.SphereGeometry(0.18, 12, 8), 0xd8a248, x, 17.04, z, 'metal')
      addPart(cliffs, new T.ConeGeometry(0.045, 0.65, 8), 0xd8a248, x, 17.46, z, 'metal')

      // Fresnel glass lantern room enclosure (crisp transparent glass cylinder)
      const lighthouseGlass = new T.Mesh(
        new T.CylinderGeometry(1.05, 1.05, 1.46, 28, 1, true),
        createFresnelGlassMaterial({
          tint: 0xffdf92,
          rim: 0xfff8de,
          opacity: 0.20,
          rimOpacity: 0.74,
          power: 2.1,
          side: T.DoubleSide
        })
      )
      lighthouseGlass.position.set(x, 14.92, z)
      shore.add(lighthouseGlass)
      glow(shore, x, 14.92, z + 1.1, 11.5, 0xffc14c)

      // Rotating Fresnel brass lens drum + volumetric golden lighthouse beam rig
      lighthouseRig = group(shore, x, 14.92, z)
      const lensBrass = group(lighthouseRig)
      addPart(lensBrass, new T.CylinderGeometry(0.54, 0.54, 0.08, 16), 0xd9a446, 0, -0.46, 0, 'metal')
      addPart(lensBrass, new T.CylinderGeometry(0.54, 0.54, 0.08, 16), 0xd9a446, 0, 0.46, 0, 'metal')
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * tau
        addPart(lensBrass, new T.CylinderGeometry(0.032, 0.032, 0.92, 6), 0xd9a446, Math.cos(a) * 0.50, 0, Math.sin(a) * 0.50, 'metal')
      }
      for (const dir of [-1, 1]) {
        const bullseye = addPart(lensBrass, new T.TorusGeometry(0.32, 0.042, 8, 18), 0xe6b456, dir * 0.50, 0, 0, 'metal')
        bullseye.rotation.y = PI * 0.5
      }
      bakeTiered(lensBrass, 'metal')
      addUnlit(lighthouseRig, new T.CylinderGeometry(0.42, 0.42, 0.84, 16), 0xfff2ad, 0, 0, 0)

      for (const dir of [-1, 1]) {
        lighthouseRig.add(lighthouseBeam(beamTime, dir))
        const bloom = glow(lighthouseRig, dir * 0.58, 0, 0, 4.6, 0xffdf91)
        bloom.material.opacity = 0.55
      }

      // --- 4. Gabled Coastal Village Cottages (rectangular stucco walls, pitched gable roofs, chimneys & batched windows) ---
      for (let cIdx = 0; cIdx < layout.cottages.length; cIdx++) {
        const c = layout.cottages[cIdx]
        // Terraced stone cliff foundation
        addCoastalRock(cliffs, c.x, 0, c.z, 5.0, 2.9, 5.0, 30 + cIdx * 2.3)

        const cw = 2.55 + (cIdx % 3) * 0.28
        const cd = 2.25 + (cIdx % 2) * 0.30
        const ch = c.h
        const yaw = (hRng() - 0.5) * 0.28
        const cosY = Math.cos(yaw), sinY = Math.sin(yaw)
        const baseY = 2.35

        // Stone foundation plinth under cottage
        const plinth = addPart(cliffs, new T.BoxGeometry(cw + 0.22, 0.45, cd + 0.22), 0x3b4858, c.x, baseY + 0.15, c.z, 'stone')
        plinth.rotation.y = yaw

        // Rectangular stucco cottage walls
        const wall = addPart(cliffs, new T.BoxGeometry(cw, ch, cd), c.wall, c.x, baseY + 0.35 + ch * 0.5, c.z, 'stone')
        wall.rotation.y = yaw

        // Pitched overhanging gable roof (ExtrudeGeometry) + terracotta ridge cap
        const ridgeH = 1.18 + (cIdx % 3) * 0.16
        const roofY = baseY + 0.34 + ch
        const roof = addPart(cliffs, gableRoofGeo(cw + 0.46, cd + 0.42, ridgeH), c.roof, c.x, roofY, c.z, 'stone')
        roof.rotation.y = yaw
        const ridgeCap = addPart(cliffs, new T.BoxGeometry(0.22, 0.18, cd + 0.50), 0x8e4230, c.x, roofY + ridgeH + 0.04, c.z, 'stone')
        ridgeCap.rotation.y = yaw

        // Brick chimney rising from one roof slope
        const chimSide = cIdx % 2 ? 1 : -1
        const chLx = chimSide * cw * 0.26
        const chLz = -cd * 0.14
        const chim = addPart(
          cliffs,
          new T.BoxGeometry(0.40, 0.92, 0.40),
          0x6f3c33,
          c.x + chLx * cosY + chLz * sinY,
          roofY + ridgeH * 0.72,
          c.z - chLx * sinY + chLz * cosY,
          'stone'
        )
        chim.rotation.y = yaw

        // Warm-glowing cottage windows batched into `windows` (1 single draw call for all 60 windows!)
        const winY = baseY + 0.35 + ch * 0.56
        for (const wxLocal of [-cw * 0.24, cw * 0.24]) {
          const wzLocal = cd * 0.5 + 0.04
          const win = addUnlit(
            windows,
            new T.BoxGeometry(0.46, 0.58, 0.08),
            cIdx % 4 === 0 ? 0xffe084 : 0xffca57,
            c.x + wxLocal * cosY + wzLocal * sinY,
            winY,
            c.z - wxLocal * sinY + wzLocal * cosY
          )
          win.rotation.y = yaw
        }
      }

      // --- 5. Sculpted Riveted Iron Storm Buoys with Braced Tripod Cage & Fresnel Lantern Lens ---
      for (const b of layout.buoys) {
        const buoy = group(shore, b.x, 0.2, b.z)
        const buoyStatic = group(buoy)

        // Flared riveted iron float hull (LatheGeometry)
        const hullProfile = [
          [0.0, 0.64],
          [0.35, 0.90],
          [0.72, 1.02],
          [0.86, 1.08], // riveted chime flange
          [0.98, 0.92],
          [1.24, 0.76]
        ]
        addPart(buoyStatic, latheY(hullProfile, 18), 0x993a2b, 0, -0.15, 0, 'metal')
        const chimeRing = addPart(buoyStatic, new T.TorusGeometry(1.04, 0.045, 6, 20), 0x3b4b5a, 0, 0.70, 0, 'metal')
        chimeRing.rotation.x = PI * 0.5
        addPart(buoyStatic, new T.CylinderGeometry(0.76, 0.86, 0.22, 16), 0x3b4d5e, 0, 1.15, 0, 'metal')

        // Braced tripod steel cage + mid cross-ring + top lantern gallery
        const midRing = addPart(buoyStatic, new T.TorusGeometry(0.49, 0.032, 6, 16), 0x303f4f, 0, 2.02, 0, 'metal')
        midRing.rotation.x = PI * 0.5
        for (let leg = 0; leg < 3; leg++) {
          const ang = (leg / 3) * tau
          const angNext = ((leg + 1) / 3) * tau
          strut(buoyStatic, 0x303f4f,
            [Math.cos(ang) * 0.68, 1.22, Math.sin(ang) * 0.68],
            [Math.cos(ang) * 0.30, 2.86, Math.sin(ang) * 0.30],
            0.052, 0.85, 'metal', 8)
          // Diagonal cage cross-brace
          strut(buoyStatic, 0x3c4d5e,
            [Math.cos(ang) * 0.60, 1.44, Math.sin(ang) * 0.60],
            [Math.cos(angNext) * 0.46, 2.10, Math.sin(angNext) * 0.46],
            0.026, 1, 'metal', 5)
        }
        // Top gallery deck + diamond top daymark frame
        addPart(buoyStatic, new T.CylinderGeometry(0.40, 0.42, 0.14, 12), 0x2a3644, 0, 2.88, 0, 'metal')
        addPart(buoyStatic, new T.ConeGeometry(0.28, 0.22, 10), 0x9e3b2c, 0, 3.44, 0, 'metal')
        bakeTiered(buoyStatic, 'metal')

        // Glowing amber lamp core + Fresnel lantern lens + blinking halo
        const lampMesh = mesh(buoy, new T.SphereGeometry(0.20, 10, 8), 0xffd26b, 0, 3.14, 0, false)
        const buoyLens = new T.Mesh(
          new T.CylinderGeometry(0.24, 0.24, 0.36, 14, 1, true),
          createFresnelGlassMaterial({ tint: 0xffd478, rim: 0xfff5cc, opacity: 0.24, rimOpacity: 0.72, power: 2.0, side: T.DoubleSide })
        )
        buoyLens.position.set(0, 3.14, 0)
        buoy.add(buoyLens)
        const halo = glow(buoy, 0, 3.14, 0, 5.5, 0xffaa33)
        animatedBuoys.push({ buoy, lampMesh, halo, phase: b.phase })
      }

      shore.userData.harbourRig = {
        cliffs,
        windows,
        lighthouseRig,
        lighthouseGlass,
        animatedBuoys,
        cottageCount: layout.cottages.length
      }
    } else if (layout.kind === 'kelp') {
      kelp = floatingKelp(shore)
    } else if (layout.kind === 'roots') {
      mangroveLeaves = floatingMangroveLeaves(shore)
    }

    bakeTiered(cliffs, 'stone')
    bakeUnlit(windows)
    return shore
  })

  return (stage, t = 0) => {
    for (let i = 0; i < shores.length; i++) {
      shores[i].visible = i === stage
    }
    if (stage === 0 && lighthouseRig) {
      lighthouseRig.rotation.y = t * 0.55
      beamTime.value = t

      for (let i = 0; i < animatedBuoys.length; i++) {
        const b = animatedBuoys[i]
        b.buoy.position.y = wave(b.buoy.position.x, b.buoy.position.z, t, biomes[0].swell)
        b.buoy.rotation.z = Math.sin(t * 1.65 + b.phase) * 0.16
        b.buoy.rotation.x = Math.cos(t * 1.45 + b.phase) * 0.12
        const blink = Math.sin(t * 3.2 + b.phase) > 0.15 ? 1 : 0.25
        b.halo.material.opacity = blink
        b.lampMesh.scale.setScalar(0.85 + 0.3 * blink)
      }
    } else if (stage === 1 && kelp) {
      kelp(t)
    } else if (stage === 2 && mangroveLeaves) {
      mangroveLeaves(t)
    }
  }
}

// Helper: ashlar stone vertex shading on chamfered masonry plinths & obelisks.
function paintAshlarStone(geo, baseHex, darkHex, mossHex = 0x2c4b44) {
  const p = geo.attributes.position
  const cols = new Float32Array(p.count * 3)
  const cBase = new T.Color(baseHex)
  const cDark = new T.Color(darkHex)
  const cMoss = new T.Color(mossHex)
  const col = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const ang = Math.atan2(z, x)
    const course = Math.abs(Math.sin(y * 9.5)) < 0.12 ? 0.26 : 0
    const joint = Math.abs(Math.sin(ang * 8 + Math.floor(y * 3) * 0.7)) < 0.10 ? 0.22 : 0
    const seam = Math.min(1, course + joint)
    const moss = (1 - T.MathUtils.smoothstep(y, 0.05, 0.75)) * (0.35 + 0.35 * Math.sin(ang * 5 + x))
    col.copy(cBase).lerp(cDark, seam * 0.85).lerp(cMoss, Math.max(0, moss) * 0.45)
    cols[i * 3] = col.r
    cols[i * 3 + 1] = col.g
    cols[i * 3 + 2] = col.b
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  return geo
}

export function reef(scene) {
  const rng = seeded('reef-dust-v2')
  const bed = group(scene, 0, -15, 0)
  const updateLandscape = seabed(bed)
  const updateOffshore = offshore(bed)
  const life = marineLife(bed)

  // ==========================================================================
  // Pillar 4: Monumental Sculpted Ancient Star-Astrolabe Relic Sanctuary
  // ==========================================================================
  const ruin = group(bed, 0, 0, -37)
  const sanctuaryStatic = group(ruin)

  // 1. 3-tier chamfered stone plinth / dais with ashlar block-joint vertex shading
  const daisGeo = latheY([
    [0.00, 4.90],
    [0.36, 4.75],
    [0.48, 4.52],
    [0.50, 3.82],
    [0.78, 3.68],
    [0.88, 3.44],
    [0.90, 2.38],
    [1.14, 2.24],
    [1.24, 2.02],
    [1.24, 0.02]
  ], 16)
  paintAshlarStone(daisGeo, 0x4c6c7a, 0x263c48)
  addPart(sanctuaryStatic, daisGeo, 0xffffff, 0, 0, 0, 'stone')

  // 2. 4 Cardinal Stone Stairways with beveled cheek-walls leading up onto the dais
  for (let d = 0; d < 4; d++) {
    const ang = d * (PI * 0.5)
    const ca = Math.cos(ang), sa = Math.sin(ang)
    for (let st = 0; st < 4; st++) {
      const rDist = 4.92 - st * 0.44
      const sy = 0.14 + st * 0.23
      const step = addPart(sanctuaryStatic, new T.BoxGeometry(1.52, 0.24, 0.50), 0x4b6a78, sa * rDist, sy, ca * rDist, 'stone')
      step.rotation.y = ang
    }
    // Flanking stone cheek-walls
    for (const side of [-1, 1]) {
      const rx = sa * 4.25 + ca * side * 0.86
      const rz = ca * 4.25 - sa * side * 0.86
      const cheek = addPart(sanctuaryStatic, new T.BoxGeometry(0.22, 0.72, 1.95), 0x36505e, rx, 0.44, rz, 'stone')
      cheek.rotation.y = ang
    }
  }

  // 3. Recessed Gilded Celestial Bas-Relief Inlay Rings + 8 Cardinal Pointer Rays on Dais Deck
  for (const [rInlay, yInlay, tubeR] of [[3.22, 0.89, 0.045], [1.96, 1.245, 0.042], [1.28, 1.245, 0.032]]) {
    const inlay = addPart(sanctuaryStatic, new T.TorusGeometry(rInlay, tubeR, 8, 36), 0xdcb056, 0, yInlay, 0, 'metal')
    inlay.rotation.x = PI * 0.5
  }
  for (let r = 0; r < 8; r++) {
    const ang = (r / 8) * tau
    const ray = addPart(sanctuaryStatic, new T.BoxGeometry(0.08, 0.04, 1.15), 0xdcb056, Math.sin(ang) * 1.42, 1.245, Math.cos(ang) * 1.42, 'metal')
    ray.rotation.y = ang
  }

  // 4. Sculpted Central Pedestal Chalice beneath the levitating Star Crystal
  const chaliceGeo = latheY([
    [1.22, 0.78],
    [1.36, 0.62],
    [1.56, 0.34],
    [1.82, 0.40],
    [2.02, 0.64],
    [2.10, 0.58],
    [1.92, 0.30],
    [1.88, 0.02]
  ], 16)
  paintAshlarStone(chaliceGeo, 0x567784, 0x2d4654)
  addPart(sanctuaryStatic, chaliceGeo, 0xffffff, 0, 0, 0, 'stone')
  const chaliceRim = addPart(sanctuaryStatic, new T.TorusGeometry(0.62, 0.048, 8, 24), 0xe6bc62, 0, 2.06, 0, 'metal')
  chaliceRim.rotation.x = PI * 0.5

  // 5. 6 Carved Rune Obelisks (stepped plinth + tapered beveled shaft + cornice capital baked;
  //    recessed glowing rune-channel inlays + floating faceted crystal crowns animated!)
  const runeCaps = []
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * tau
    const rx = Math.cos(ang) * 3.45
    const rz = Math.sin(ang) * 3.45
    const obYaw = -ang

    // Stepped square plinth base
    const baseA = addPart(sanctuaryStatic, new T.BoxGeometry(1.02, 0.34, 1.02), 0x35505e, rx, 0.96, rz, 'stone')
    baseA.rotation.y = obYaw
    const baseB = addPart(sanctuaryStatic, new T.BoxGeometry(0.84, 0.24, 0.84), 0x456372, rx, 1.22, rz, 'stone')
    baseB.rotation.y = obYaw

    // Tapered 4-sided beveled stone obelisk shaft
    const shaftGeo = new T.CylinderGeometry(0.28, 0.44, 2.38, 4)
    shaftGeo.rotateY(PI * 0.25)
    paintAshlarStone(shaftGeo, 0x345163, 0x1e3340)
    const shaft = addPart(sanctuaryStatic, shaftGeo, 0xffffff, rx, 2.52, rz, 'stone')
    shaft.rotation.y = obYaw

    // Carved overhanging cornice capital & gilded bronze collar
    const collar = addPart(sanctuaryStatic, new T.BoxGeometry(0.62, 0.12, 0.62), 0xd8ad52, rx, 3.68, rz, 'metal')
    collar.rotation.y = obYaw
    const cornice = addPart(sanctuaryStatic, new T.CylinderGeometry(0.50, 0.34, 0.24, 4), 0x4b6c7a, rx, 3.84, rz, 'stone')
    cornice.rotation.y = obYaw + PI * 0.25

    // Recessed glowing rune-channel inlays along the 4 faces of each obelisk (1 merged mesh per pillar)
    const inlayParts = []
    for (let f = 0; f < 4; f++) {
      const fAng = obYaw + f * (PI * 0.5)
      const strip = new T.BoxGeometry(0.065, 1.85, 0.04)
      strip.rotateX(-0.0475)
      strip.translate(0, 2.50, 0.262)
      strip.rotateY(fAng)
      strip.translate(rx, 0, rz)
      inlayParts.push(strip.toNonIndexed())
      strip.dispose()
    }
    const inlayGeo = mergeGeometries(inlayParts, false)
    for (const g of inlayParts) g.dispose()
    const runeInlay = new T.Mesh(inlayGeo, new T.MeshBasicMaterial({ color: 0x3b6673 }))
    ruin.add(runeInlay)

    // Floating faceted crystal crown above each cornice
    const capGeo = new T.OctahedronGeometry(0.32, 0)
    capGeo.scale(0.84, 1.24, 0.84)
    const cap = new T.Mesh(capGeo, new T.MeshBasicMaterial({ color: 0x89d6cc }))
    cap.position.set(rx, 4.32, rz)
    ruin.add(cap)
    const capHalo = glow(ruin, rx, 4.32, rz, 2.2, 0x88f0df)
    runeCaps.push({ cap, capHalo, runeInlay, ang })
  }
  bakeTiered(sanctuaryStatic, 'stone')

  // 6. Engraved Counter-Rotating Astrolabe Gimbal Rings (degree ticks, zodiac bosses & pivot pins, baked 'metal')
  const outerRing = group(ruin, 0, 3.15, 0)
  addPart(outerRing, new T.TorusGeometry(2.15, 0.088, 10, 44), 0xf4c762, 0, 0, 0, 'metal')
  addPart(outerRing, new T.TorusGeometry(2.00, 0.032, 8, 44), 0xd8a344, 0, 0, 0, 'metal')
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * tau
    const isZodiac = k % 6 === 0
    const tick = addPart(
      outerRing,
      isZodiac ? new T.OctahedronGeometry(0.145, 0) : new T.BoxGeometry(0.055, 0.14, 0.10),
      isZodiac ? 0xffe89e : 0xd9a84c,
      Math.cos(a) * 2.15, Math.sin(a) * 2.15, 0,
      'metal'
    )
    tick.rotation.z = a + PI * 0.5
  }
  // Axial pivot pins
  for (const s of [-1, 1]) {
    addPart(outerRing, new T.CylinderGeometry(0.048, 0.048, 0.42, 8), 0xffe494, 0, s * 2.26, 0, 'metal')
  }
  bakeTiered(outerRing, 'metal')
  if (outerRing.children[0]?.material) {
    outerRing.children[0].material.emissive.setHex(0x6b4512)
    outerRing.children[0].material.emissiveIntensity = 0.85
  }

  const innerRing = group(ruin, 0, 3.15, 0)
  addPart(innerRing, new T.TorusGeometry(1.58, 0.070, 10, 38), 0xffe494, 0, 0, 0, 'metal')
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * tau
    const isBoss = k % 4 === 0
    const tick = addPart(
      innerRing,
      isBoss ? new T.OctahedronGeometry(0.115, 0) : new T.BoxGeometry(0.045, 0.12, 0.085),
      isBoss ? 0xfff3c4 : 0xe4b85e,
      Math.cos(a) * 1.58, Math.sin(a) * 1.58, 0,
      'metal'
    )
    tick.rotation.z = a + PI * 0.5
  }
  for (const s of [-1, 1]) {
    const pin = addPart(innerRing, new T.CylinderGeometry(0.042, 0.042, 0.34, 8), 0xffe494, s * 1.66, 0, 0, 'metal')
    pin.rotation.z = PI * 0.5
  }
  bakeTiered(innerRing, 'metal')
  if (innerRing.children[0]?.material) {
    innerRing.children[0].material.emissive.setHex(0x7e5418)
    innerRing.children[0].material.emissiveIntensity = 0.85
  }

  // 7. Faceted Star Crystal Core + Sculpted 3D Gilded Armillary Filigree Cage (ZERO wireframe: true!)
  const coreGroup = group(ruin, 0, 3.15, 0)
  const coreGeo = new T.OctahedronGeometry(0.95, 0)
  coreGeo.scale(0.84, 1.16, 0.84)
  const core = mesh(coreGroup, coreGeo, 0xfff0aa, 0, 0, 0, false)

  const coreShell = group(coreGroup)
  // 3 intersecting sculpted gilded-bronze meridian hoops
  for (let m = 0; m < 3; m++) {
    const hoop = addPart(coreShell, new T.TorusGeometry(1.24, 0.036, 8, 36), 0xffd56e, 0, 0, 0, 'metal')
    hoop.rotation.y = (m / 3) * PI
  }
  // Equatorial armillary band
  const eqBand = addPart(coreShell, new T.TorusGeometry(1.24, 0.044, 8, 36), 0xffe494, 0, 0, 0, 'metal')
  eqBand.rotation.x = PI * 0.5
  // Polar star-spires & collars
  for (const s of [-1, 1]) {
    const spire = addPart(coreShell, new T.ConeGeometry(0.11, 0.44, 6), 0xffe494, 0, s * 1.44, 0, 'metal')
    if (s < 0) spire.rotation.x = PI
    const capRing = addPart(coreShell, new T.TorusGeometry(0.16, 0.028, 6, 16), 0xe6b554, 0, s * 1.24, 0, 'metal')
    capRing.rotation.x = PI * 0.5
  }
  bakeTiered(coreShell, 'metal')
  const coreShellMesh = coreShell.children[0]
  if (coreShellMesh?.material) {
    coreShellMesh.material.emissive.setHex(0xffd56e)
    coreShellMesh.material.emissiveIntensity = 0.45
  }
  const coreHalo = glow(coreGroup, 0, 0, 0, 9.5, 0xffcb47)

  ruin.userData.sanctuaryRig = {
    sanctuaryStatic,
    outerRing,
    innerRing,
    coreGroup,
    core,
    coreShell,
    coreShellMesh,
    runeCaps
  }

  const sanctuaryTints = [0xffdc78, 0x7ef2c2, 0xffbf6b, 0x8ad8ff, 0xc79bff]
  const relicCoords = new Array(biomes.length).fill(null)
  let currentStage = -1
  let awakenBlend = 0
  let lastT = null

  const moveSchool = school(bed)
  const animals = wildlife(bed)
  const visitors = additionalSpecies(bed, discover)

  // Soft radial underwater dust particles (no harsh square pixels!).
  const points = new T.BufferGeometry()
  const dustPos = new Float32Array(9000)
  for (let i = 0; i < dustPos.length; i++) dustPos[i] = rng() * 86 - 43
  points.setAttribute('position', new T.Float32BufferAttribute(dustPos, 3))
  const dust = new T.Points(points, new T.PointsMaterial({
    color: 0x96ffe5,
    map: getGlowMap(),
    size: 0.22,
    transparent: true,
    opacity: 0.64,
    alphaTest: 0.01,
    depthWrite: false,
    blending: T.AdditiveBlending
  }))
  bed.add(dust)

  return (t, stage, active, player, progress = 0, awakened = false, swimmer, observer = player, density = 1) => {
    bed.visible = active
    if (!active) {
      lastT = null
      return
    }
    const zone = biomes[stage]
    updateLandscape(t, zone, observer)
    updateOffshore(t, stage, observer)
    bed.position.y = -zone.depth - 3

    if (stage !== currentStage) {
      currentStage = stage
      awakenBlend = 0
      lastT = t
      if (!relicCoords[stage]) relicCoords[stage] = getRelicPosition(stage)
      const rp = relicCoords[stage]
      ruin.position.set(rp.x, ground(rp.x, rp.z) - 0.1, rp.z)
      const hex = sanctuaryTints[stage] ?? 0xffdc78
      if (coreShellMesh?.material) coreShellMesh.material.emissive.setHex(hex)
      coreHalo.material.color.setHex(hex)
    }

    const dt = lastT === null ? 0.016 : T.MathUtils.clamp(t - lastT, 0.001, 0.08)
    lastT = t

    // Frame-rate independent progressive energization (0..1) and dramatic awakening flare!
    const targetAwaken = awakened ? 1 : 0
    awakenBlend += (targetAwaken - awakenBlend) * (1 - Math.exp(-dt * 4.8))
    const energy = Math.min(1, progress)
    const spinRate = 0.45 + energy * 1.15 + awakenBlend * 2.4

    outerRing.rotation.x = 0.55 + Math.sin(t * 0.65) * 0.25
    outerRing.rotation.y += dt * spinRate
    outerRing.rotation.z = Math.cos(t * 0.48) * 0.3
    innerRing.rotation.x = -0.65 + Math.cos(t * 0.8) * 0.28
    innerRing.rotation.y -= dt * 1.38 * spinRate

    const lift = 3.15 + Math.sin(t * 1.9) * 0.22 + energy * 0.35 + awakenBlend * 1.55
    coreGroup.position.y = lift
    core.rotation.y = t * (1.1 + awakenBlend * 2.2)
    core.rotation.x = Math.sin(t * 0.8) * 0.25
    coreShell.rotation.y = -t * (0.7 + awakenBlend * 1.6)
    coreShell.scale.setScalar(1 + 0.06 * Math.sin(t * 3.5) + awakenBlend * 0.26)
    coreHalo.scale.setScalar(8.5 + energy * 3.2 + awakenBlend * 7.5 + Math.sin(t * 4) * 0.6)

    // Light up the 6 sanctuary rune pillars & carved rune channels progressively as pearls are gathered
    for (let i = 0; i < runeCaps.length; i++) {
      const rc = runeCaps[i]
      const lit = awakened || (energy * 6 >= i + 0.5)
      const runeHex = awakened ? 0xfff6c2 : lit ? sanctuaryTints[stage] : 0x3b6673
      rc.cap.rotation.y = t * (lit ? 1.8 : 0.4) + rc.ang
      rc.cap.position.y = 4.32 + (lit ? Math.sin(t * 2.6 + i) * 0.16 + awakenBlend * 0.35 : 0)
      rc.cap.material.color.setHex(runeHex)
      rc.runeInlay.material.color.setHex(runeHex)
      rc.capHalo.position.y = rc.cap.position.y
      rc.capHalo.material.opacity = awakened ? 0.95 : lit ? 0.72 : 0.16
      rc.capHalo.scale.setScalar(awakened ? 3.8 : lit ? 2.6 : 1.1)
    }

    trackDiver(swimmer, bed, dt)
    life(t, zone, player, observer, density)
    const whale = animals(t, zone, player, observer, density)
    visitors(t, stage, player, observer, density)
    moveSchool(t, zone, player, observer, density)
    dust.position.y = Math.sin(t * 0.35) * 1.6
    return whale
  }
}
