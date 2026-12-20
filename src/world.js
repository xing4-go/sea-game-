import { wave,surfaceWaveGLSL } from './paint.js'
import { trackDiver } from './encounters.js'
import { seabed } from './seabed.js'
import { wildlife, school } from './animals.js'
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
  addPart,
  addUnlit,
  strut,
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

function rock(g, x, y, z, a, b, c, color) {
  const m = mesh(g, new T.IcosahedronGeometry(1, 1), color, x, y, z)
  m.scale.set(a, b, c)
  return m
}

function pillar(g, x, y, z, a, b, h, color, segs = 10) {
  return mesh(g, new T.CylinderGeometry(a, b, h, segs), color, x, y, z)
}

function combine(g) {
  if (!g.children.length) return
  const parts = g.children.map(m => {
    m.updateMatrix()
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
    geo.applyMatrix4(m.matrix)
    geo.deleteAttribute('uv')
    const cols = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < cols.length; i += 3) m.material.color.toArray(cols, i)
    geo.setAttribute('color', new T.BufferAttribute(cols, 3))
    return geo
  })
  g.clear()
  g.add(new T.Mesh(mergeGeometries(parts), new T.MeshStandardMaterial({ vertexColors: true, flatShading: true })))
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
      pushVert(ox, oy + 0.015, oz, cRail)  // 0: outer rail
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
  // Recessed planked cockpit sole at y = 0.52 (z = -0.78..+1.52)
  for (let j = -4; j <= 4; j++) {
    const x = j * 0.145
    const len = 2.26 * Math.sqrt(Math.max(0.18, 1 - (j * j) / 24))
    addPart(hullGroup, new T.BoxGeometry(0.136, 0.036, len), j % 2 ? 0xbc7038 : 0x9b552b, x, 0.52, 0.36, 'wood')
  }
  // Foredeck (z = -2.12..-0.72) following hull taper
  const foreSteps = 9
  for (let i = 0; i < foreSteps; i++) {
    const u = 0.04 + (i / foreSteps) * 0.31
    const z = zOf(u)
    const w = Math.max(0.12, halfBeam(u) * 1.88)
    const y = sheerY(u) - 0.045
    addPart(hullGroup, new T.BoxGeometry(w, 0.046, 0.185), i % 2 ? 0xa35a2f : 0x8f4c26, 0, y, z, 'wood')
  }
  // Stern afterdeck (z = +1.50..+1.98)
  for (let i = 0; i < 3; i++) {
    const u = 0.88 + i * 0.04
    const z = zOf(u)
    const w = halfBeam(u) * 1.86
    const y = sheerY(u) - 0.045
    addPart(hullGroup, new T.BoxGeometry(w, 0.046, 0.19), i % 2 ? 0xa35a2f : 0x8f4c26, 0, y, z, 'wood')
  }
  // Raised cockpit coaming lip framing the cockpit well
  addPart(hullGroup, new T.BoxGeometry(1.36, 0.095, 0.065), 0x6c351e, 0, 0.78, -0.74, 'wood')
  addPart(hullGroup, new T.BoxGeometry(1.22, 0.095, 0.065), 0x6c351e, 0, 0.76, 1.49, 'wood')
  for (const side of [-1, 1]) {
    strut(hullGroup, 0x6c351e, [side * 0.68, 0.77, -0.74], [side * 0.74, 0.74, 0.36], 0.036, 1, 'wood', 8)
    strut(hullGroup, 0x6c351e, [side * 0.74, 0.74, 0.36], [side * 0.61, 0.76, 1.49], 0.036, 1, 'wood', 8)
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
  addPart(hullGroup, new T.BoxGeometry(0.46, 0.068, 0.42), 0x68331c, 0, 0.825, -1.24, 'wood')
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
    const coil = addPart(hullGroup, new T.TorusGeometry(0.065 + c * 0.028, 0.015, 6, 18), 0xc8a46e, 0.25, 0.835 + c * 0.008, -1.04, 'wood')
    coil.rotation.x = Math.PI / 2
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
    strut(hullGroup, 0x784a2d, [0, 4.38, 0], [side * 0.90, 0.74, 0.34], 0.014, 1, 'wood', 6)
    strut(hullGroup, 0x784a2d, [0, 3.20, 0], [side * 0.91, 0.73, 0.06], 0.011, 1, 'wood', 6)
    addPart(hullGroup, new T.BoxGeometry(0.030, 0.14, 0.065), 0xf2b246, side * 0.93, 0.72, 0.34, 'metal')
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
    // Triangular sail: tack at bowsprit tip (0, 1.09, -2.74), head at masthead (0, 4.44, -0.05), clew aft-outboard
    const clewX = sheetSide * 0.34
    const clewY = 1.32
    const clewZ = -0.34
    for (let i = 0; i < jibPos.count; i++) {
      const u = jibUv.getX(i) // 0 at forestay luff -> 1 toward clew
      const h = jibUv.getY(i) // 0 at foot -> 1 at head
      // Point along forestay luff
      const luffY = 1.09 + h * (4.44 - 1.09)
      const luffZ = -2.74 + h * (-0.05 - -2.74)
      const span = 1 - h
      const xBase = clewX * u * span
      const y = luffY + (clewY - 1.09) * u * span
      const z = luffZ + (clewZ - luffZ) * u * span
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

  let smoothBoom = 0.24
  g.userData.boomRig = boomRig
  g.userData.jib = jib
  g.userData.pennant = pennant

  g.userData.billow = (t, turn = 0, speed = 0) => {
    const spd = Math.max(0, speed)
    const targetBoom = T.MathUtils.clamp(0.24 - turn * 0.24, -0.36, 0.42) + Math.sin(t * 1.1) * 0.02
    smoothBoom += (targetBoom - smoothBoom) * 0.14
    boomRig.rotation.y = smoothBoom
    const fill = 0.28 + Math.min(1, spd / 10) * 0.28
    updateMainsail(t, fill)
    updateJib(t, fill, T.MathUtils.clamp(smoothBoom * 4.5, -1, 1))
    updatePennant(t, spd)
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
  for (let i=0; i<66; i++) {
    const x = (i%2 ? -1 : 1)*(3.8+rng()*36)
    const z = rng()*67-46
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

export function landscape(scene) {
  let lighthouseRig = null
  const animatedBuoys = []
  let kelp = null

  const shores = biomes.map((zone, stage) => {
    const shore = group(scene)
    const cliffs = group(shore)
    const layout = getSurfaceLandmarkLayout(stage)
    registerShoreObstacles(stage)

    if (layout.kind === 'harbour') {
      for (const r of layout.rocks) {
        rock(cliffs, r.x, -1, r.z, r.rx, r.ry, r.rz, 0x203959)
      }
      for (let j = 0; j < 21; j++) {
        mesh(cliffs, new T.BoxGeometry(1.35, 0.18, 3.6), 0x8d502f, 18 + j * 1.37, 1.2, -33)
        for (const pz of [-34.5, -31.5]) pillar(cliffs, 18 + j * 1.37, 0, pz, 0.14, 0.19, 3.7, 0x51352b)
      }
      const x = layout.lighthouse.x, z = layout.lighthouse.z
      pillar(cliffs, x, 8, z, 1, 1.9, 11, 0xffd29a)
      pillar(cliffs, x, 13.6, z, 1.6, 1.6, 0.55, 0x603b3b)
      pillar(cliffs, x, 16, z, 0, 1.6, 1.6, 0xc94731)
      mesh(shore, new T.CylinderGeometry(0.95, 0.95, 1.4), 0xffea8b, x, 14.6, z, false)
      glow(shore, x, 14.6, z + 1.2, 11, 0xffc14c)
      for (const y of [5.7, 10.1]) pillar(cliffs, x, y, z, 1.94 - 0.078 * (y - 2), 2 - 0.078 * (y - 2), 1.08, 0xbf3727)
      for (let i = 0; i < 8; i++) pillar(cliffs, x + Math.sin(i * PI / 4), 14.6, z + Math.cos(i * PI / 4), 0.054, 0.054, 1.7, 0x51332f)

      // Rotating volumetric golden lighthouse beam sweeping across the starry bay.
      lighthouseRig = group(shore, x, 14.6, z)
      const beamMat = new T.MeshBasicMaterial({
        color: 0xffdf7a,
        transparent: true,
        opacity: 0.15,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide
      })
      for (const dir of [-1, 1]) {
        const cone = new T.Mesh(new T.ConeGeometry(4.6, 36, 20, 1, true), beamMat)
        cone.rotation.z = dir * (PI * 0.5)
        cone.position.set(dir * 18.5, -1.8, 0)
        lighthouseRig.add(cone)
      }

      // Naturally spaced northern village cottages along the ridge.
      for (const c of layout.cottages) {
        rock(cliffs, c.x, 0, c.z, 5, 3, 5, 0x192945)
        pillar(cliffs, c.x, 2.5 + c.h * 0.25, c.z, 1.6, 1.65, c.h, c.wall, 8)
        pillar(cliffs, c.x, 2.5 + c.h * 0.75 + 0.85, c.z, 0, 2.1, 1.9, c.roof, 8)
        mesh(shore, new T.BoxGeometry(0.55, 0.7, 0.24), 0xffca57, c.x, 2.9 + c.h * 0.2, c.z + 1.58, false)
      }
      // 4 bobbing iron storm-buoys with blinking amber lanterns
      for (const b of layout.buoys) {
        const buoy = group(shore, b.x, 0.2, b.z)
        pillar(buoy, 0, 0.3, 0, 0.92, 0.72, 1.1, 0x8e3b2e, 10)
        pillar(buoy, 0, 1.0, 0, 0.78, 0.92, 0.4, 0x3b4d5e, 10)
        for (let leg = 0; leg < 3; leg++) {
          const ang = (leg / 3) * tau
          const strut = pillar(buoy, Math.cos(ang) * 0.32, 1.95, Math.sin(ang) * 0.32, 0.05, 0.06, 1.9, 0x303f4f, 6)
          strut.rotation.z = Math.cos(ang) * 0.24
          strut.rotation.x = -Math.sin(ang) * 0.24
        }
        pillar(buoy, 0, 2.85, 0, 0.38, 0.38, 0.16, 0x2a3644, 8)
        const lampMesh = mesh(buoy, new T.SphereGeometry(0.24, 10, 8), 0xffd26b, 0, 3.12, 0, false)
        const halo = glow(buoy, 0, 3.12, 0, 5.5, 0xffaa33)
        animatedBuoys.push({ buoy, lampMesh, halo, phase: b.phase })
      }
    } else if (layout.kind === 'kelp') {
      kelp = floatingKelp(shore)
    }

    combine(cliffs)
    return shore
  })

  return (stage, t = 0) => {
    for (let i = 0; i < shores.length; i++) {
      shores[i].visible = i === stage
    }
    if (stage === 0 && lighthouseRig) {
      lighthouseRig.rotation.y = t * 0.55

      for (let i = 0; i < animatedBuoys.length; i++) {
        const b = animatedBuoys[i]
        b.buoy.position.y = wave(b.buoy.position.x, b.buoy.position.z, t, biomes[0].swell)
        b.buoy.rotation.z = Math.sin(t * 1.65 + b.phase) * 0.16
        b.buoy.rotation.x = Math.cos(t * 1.45 + b.phase) * 0.12
        const blink = Math.sin(t * 3.2 + b.phase) > 0.15 ? 1 : 0.25
        b.halo.material.opacity = blink
        b.lampMesh.scale.setScalar(0.85 + 0.3 * blink)
      }
    } else if (stage === 1) {
      kelp(t)
    }
  }
}

export function reef(scene) {
  const rng = seeded('reef-dust-v2')
  const bed = group(scene, 0, -15, 0)
  const updateLandscape = seabed(bed)
  const life = marineLife(bed)

  // Monumental Sculpted Ancient Star-Astrolabe Relic Sanctuary.
  const ruin = group(bed, 0, 0, -37)
  // 3-tier stepped circular stone plinth / dais
  pillar(ruin, 0, 0.22, 0, 4.3, 4.7, 0.48, 0x35505e, 14)
  pillar(ruin, 0, 0.58, 0, 3.2, 3.6, 0.36, 0x456674, 14)
  pillar(ruin, 0, 0.92, 0, 1.85, 2.25, 0.38, 0x5c7f89, 12)

  // 6 carved rune obelisk pillars arranged around the sanctuary ring
  const runeCaps = []
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * tau
    const rx = Math.cos(ang) * 3.45
    const rz = Math.sin(ang) * 3.45
    const ob = pillar(ruin, rx, 2.15, rz, 0.24, 0.44, 3.4, 0x2c4557, 6)
    ob.rotation.y = -ang
    const cap = mesh(ruin, new T.OctahedronGeometry(0.32, 0), 0x89d6cc, rx, 4.08, rz, false)
    const capHalo = glow(ruin, rx, 4.08, rz, 2.2, 0x88f0df)
    runeCaps.push({ cap, capHalo, ang })
  }

  // Two counter-rotating tilted golden astrolabe gimbal rings
  const ringMatOuter = new T.MeshStandardMaterial({ color: 0xf4c762, emissive: 0x6b4512, roughness: 0.32, metalness: 0.5 })
  const ringMatInner = new T.MeshStandardMaterial({ color: 0xffe494, emissive: 0x7e5418, roughness: 0.25, metalness: 0.55 })
  const outerRing = new T.Mesh(new T.TorusGeometry(2.15, 0.085, 10, 42), ringMatOuter)
  outerRing.position.set(0, 3.05, 0)
  ruin.add(outerRing)
  const innerRing = new T.Mesh(new T.TorusGeometry(1.58, 0.068, 10, 36), ringMatInner)
  innerRing.position.set(0, 3.05, 0)
  ruin.add(innerRing)

  // Biome-tinted faceted Star Crystal core + outer crystal shell
  const coreGroup = group(ruin, 0, 3.05, 0)
  const core = mesh(coreGroup, new T.OctahedronGeometry(0.95, 0), 0xfff0aa, 0, 0, 0, false)
  const shellGeo = new T.OctahedronGeometry(1.32, 0)
  const shellMat = new T.MeshBasicMaterial({ color: 0xffd56e, transparent: true, opacity: 0.34, wireframe: true })
  const coreShell = new T.Mesh(shellGeo, shellMat)
  coreGroup.add(coreShell)
  const coreHalo = glow(coreGroup, 0, 0, 0, 9.5, 0xffcb47)

  const sanctuaryTints = [0xffdc78, 0x7ef2c2, 0xffbf6b, 0x8ad8ff, 0xc79bff]
  const relicCoords = new Array(biomes.length).fill(null)
  let currentStage = -1
  let awakenBlend = 0
  let lastT = null

  const moveSchool = school(bed)
  const animals = wildlife(bed)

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

  return (t, stage, active, player, progress = 0, awakened = false, swimmer) => {
    bed.visible = active
    if (!active) {
      lastT = null
      return
    }
    const zone = biomes[stage]
    updateLandscape(t, zone)
    bed.position.y = -zone.depth - 3

    if (stage !== currentStage) {
      currentStage = stage
      awakenBlend = 0
      lastT = t
      if (!relicCoords[stage]) relicCoords[stage] = getRelicPosition(stage)
      const rp = relicCoords[stage]
      ruin.position.set(rp.x, ground(rp.x, rp.z) - 0.1, rp.z)
      const hex = sanctuaryTints[stage] ?? 0xffdc78
      coreShell.material.color.setHex(hex)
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

    const lift = 3.05 + Math.sin(t * 1.9) * 0.22 + energy * 0.35 + awakenBlend * 1.55
    coreGroup.position.y = lift
    core.rotation.y = t * (1.1 + awakenBlend * 2.2)
    core.rotation.x = Math.sin(t * 0.8) * 0.25
    coreShell.rotation.y = -t * (0.7 + awakenBlend * 1.6)
    coreShell.scale.setScalar(1 + 0.08 * Math.sin(t * 3.5) + awakenBlend * 0.28)
    coreHalo.scale.setScalar(8.5 + energy * 3.2 + awakenBlend * 7.5 + Math.sin(t * 4) * 0.6)

    // Light up the 6 sanctuary rune pillars progressively as pearls are gathered
    for (let i = 0; i < runeCaps.length; i++) {
      const rc = runeCaps[i]
      const lit = awakened || (energy * 6 >= i + 0.5)
      rc.cap.rotation.y = t * (lit ? 1.8 : 0.4) + rc.ang
      rc.cap.position.y = 4.08 + (lit ? Math.sin(t * 2.6 + i) * 0.16 + awakenBlend * 0.35 : 0)
      rc.cap.material.color.setHex(awakened ? 0xfff6c2 : lit ? sanctuaryTints[stage] : 0x3b6673)
      rc.capHalo.position.y = rc.cap.position.y
      rc.capHalo.material.opacity = awakened ? 0.95 : lit ? 0.72 : 0.16
      rc.capHalo.scale.setScalar(awakened ? 3.8 : lit ? 2.6 : 1.1)
    }

    trackDiver(swimmer, bed, dt)
    life(t, zone, player)
    animals(t, zone, player)
    moveSchool(t, zone, player)
    dust.position.y = Math.sin(t * 0.35) * 1.6
  }
}
