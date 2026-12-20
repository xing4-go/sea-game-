import { bankDistance, buildBanks } from './estuary.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mesh, group, glow } from './world.js'
import { biomes } from './biomes.js'
import { seeded } from './rng.js'
import { PBR_TIERS, addPart, strut, bakeTiered } from './craft.js'
import {
  PEARL_COUNT,
  getMangroveLayout,
  getWreckLayout,
  getUnderwaterRoute,
  registerTrailObstacles
} from './routes.js'

const V = T.Vector3
const { sin, cos, PI, abs, max, min, exp } = Math
const tau = PI * 2
const clamp = T.MathUtils.clamp
const smoothstep = T.MathUtils.smoothstep

// Scratch objects reused during geometry construction (never inside per-frame loops).
const tmpPt = new V()
const tmpTan = new V()
const tmpNorm = new V()
const tmpCol = new T.Color()
const tmpObj = new T.Object3D()
const UP = new V(0, 1, 0)

// ============================================================================
// Pillar 1: Mangrove Forest Realism
// ============================================================================

const C_SUB_DEEP = new T.Color(0x242a1f)
const C_SUB_SHALLOW = new T.Color(0x343a28)
const C_TIDE_A = new T.Color(0x909483)
const C_TIDE_B = new T.Color(0xa7a592)
const C_BARK_DARK = new T.Color(0x5c3a26)
const C_BARK_WARM = new T.Color(0x7c4f34)
const C_MOSS = new T.Color(0x3e6231)

// Build a furrowed mangrove branch/trunk/root tube directly in mangrove world space,
// with 3-zone tidal waterline vertex colors and smooth outward normals.
function buildFurrowedBranchGeo(points, radius, ox, oy, oz, opts = {}) {
  const {
    tubularSegs = 16,
    radialSegs = 8,
    taper = 0.71,
    phase = 0,
    buttress = false,
    anchors = null
  } = opts
  const curve = new T.CatmullRomCurve3(points)
  const tube = new T.TubeGeometry(curve, tubularSegs, 1, radialSegs, false)
  const pos = tube.attributes.position
  const stride = radialSegs + 1

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs
    curve.getPointAt(u, tmpPt)
    const wyCenter = tmpPt.y + oy
    const baseR = radius * (1 - taper * u) * (opts.trunk ? 1-.76*smoothstep(wyCenter,1.3,3.7) : 1)
    const buttressEnv = buttress ? exp(-((wyCenter - 0.15) * (wyCenter - 0.15)) * 0.36) : 0

    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * stride + j
      const theta = (j / radialSegs) * tau
      const furrow =
        1 +
        0.082 * cos(theta * 5 + u * 2.6 + phase) +
        0.048 * sin(theta * 9 - u * 4.2 + phase * 1.7) +
        0.026 * cos(theta * 14 + u * 7.5) +
        buttressEnv * 0.16 * max(0, cos(theta * 4 + phase))
      const r = max(0.012, baseR * furrow)
      tmpNorm.fromBufferAttribute(pos, idx).sub(tmpPt)
      const px = tmpPt.x + tmpNorm.x * r + ox
      const py = tmpPt.y + tmpNorm.y * r + oy
      const pz = tmpPt.z + tmpNorm.z * r + oz
      pos.setXYZ(idx, px, py, pz)
    }

    if (anchors && wyCenter >= -0.20 && wyCenter <= 0.44 && baseR >= 0.16) {
      curve.getTangentAt(u, tmpTan)
      anchors.push({
        x: tmpPt.x + ox,
        y: wyCenter,
        z: tmpPt.z + oz,
        r: baseR,
        tx: tmpTan.x,
        ty: tmpTan.y,
        tz: tmpTan.z
      })
    }
  }

  tube.computeVertexNormals()
  const norm = tube.attributes.normal
  const cols = new Float32Array(pos.count * 3)

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i)
    const wy = pos.getY(i)
    const wz = pos.getZ(i)
    const ny = norm.getY(i)
    const grain = .5 + .27*sin(wx*3.1+wy*2.4+wz*2.7+phase)
      + .15*sin(wx*21+wz*13+2.6*sin(wy*1.7+phase)) + .08*cos(wz*36-wx*15+wy*4)

    // Zone 1: Submerged dark wet algal/silt wood (y < -0.25)
    const subCol = tmpCol.copy(C_SUB_SHALLOW).lerp(C_SUB_DEEP, clamp((-0.25 - wy) / 5.5, 0, 1))
    let r = subCol.r, g = subCol.g, b = subCol.b

    // Zone 2: Intertidal calcareous barnacle/oyster crust (-0.25 <= y <= 0.55)
    const tideIn = smoothstep(wy, -0.34, -0.16)
    const tideOut = 1 - smoothstep(wy, 0.46, 0.64)
    const tideBand = tideIn * tideOut
    if (tideBand > 0.001) {
      const tr = C_TIDE_A.r + (C_TIDE_B.r - C_TIDE_A.r) * grain
      const tg = C_TIDE_A.g + (C_TIDE_B.g - C_TIDE_A.g) * grain
      const tb = C_TIDE_A.b + (C_TIDE_B.b - C_TIDE_A.b) * grain
      r = r + (tr - r) * tideBand
      g = g + (tg - g) * tideBand
      b = b + (tb - b) * tideBand
    }

    // Zone 3: Supratidal fissured mangrove bark + upward-facing olive-emerald moss (y > 0.55)
    const supra = smoothstep(wy, 0.48, 0.66)
    if (supra > 0.001) {
      let br = C_BARK_DARK.r + (C_BARK_WARM.r - C_BARK_DARK.r) * grain
      let bg = C_BARK_DARK.g + (C_BARK_WARM.g - C_BARK_DARK.g) * grain
      let bb = C_BARK_DARK.b + (C_BARK_WARM.b - C_BARK_DARK.b) * grain
      const mossMask =
        smoothstep(ny, 0.30, 0.78) *
        smoothstep(wy, 0.52, 0.84) *
        (1 - smoothstep(wy, 1.85, 2.65))
      if (mossMask > 0.001) {
        const mw = mossMask * 0.72
        br = br + (C_MOSS.r - br) * mw
        bg = bg + (C_MOSS.g - bg) * mw
        bb = bb + (C_MOSS.b - bb) * mw
      }
      r = r + (br - r) * supra
      g = g + (bg - g) * supra
      b = b + (bb - b) * supra
    }

    cols[i * 3] = r
    cols[i * 3 + 1] = g
    cols[i * 3 + 2] = b
  }

  tube.deleteAttribute('uv')
  tube.setAttribute('color', new T.BufferAttribute(cols, 3))
  const out = tube.toNonIndexed()
  tube.dispose()
  return out
}

// Sculpted hanging mangrove propagule seed pod (cigar-shaped hanging pod, ascending Y for outward normals).
function buildPropaguleGeo(x, y, z, len, yaw, tilt) {
  const pts = [
    new T.Vector2(0.002, -len),
    new T.Vector2(0.022, -len * 0.94),
    new T.Vector2(0.036, -len * 0.78),
    new T.Vector2(0.028, -len * 0.52),
    new T.Vector2(0.016, -len * 0.14),
    new T.Vector2(0.004, 0)
  ]
  const geo = new T.LatheGeometry(pts, 7)
  geo.rotateZ(tilt)
  geo.rotateY(yaw)
  geo.translate(x, y, z)
  geo.computeVertexNormals()
  const pos = geo.attributes.position
  const cols = new Float32Array(pos.count * 3)
  const cTop = new T.Color(0x567432)
  const cBot = new T.Color(0x7c592d)
  for (let i = 0; i < pos.count; i++) {
    const f = clamp((y - pos.getY(i)) / max(0.05, len), 0, 1)
    tmpCol.copy(cTop).lerp(cBot, f)
    cols[i * 3] = tmpCol.r
    cols[i * 3 + 1] = tmpCol.g
    cols[i * 3 + 2] = tmpCol.b
  }
  geo.deleteAttribute('uv')
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  const out = geo.toNonIndexed()
  geo.dispose()
  return out
}

// Sculpted multi-cone calcareous barnacle & oyster shell cluster for intertidal roots.
function createBarnacleClusterGeo() {
  const pieces = []
  const cShellA = new T.Color(0xb8baa8)
  const cShellB = new T.Color(0xd6d4c4)
  const cAperture = new T.Color(0x323a35)

  const cones = [
    [0, 0, 0.088, 0.095, 0],
    [0.095, 0.035, 0.068, 0.074, 0.2],
    [-0.085, 0.052, 0.072, 0.078, -0.18],
    [0.032, -0.092, 0.062, 0.066, 0.14],
    [-0.064, -0.074, 0.054, 0.058, -0.15],
    [0.125, -0.048, 0.046, 0.052, 0.24]
  ]

  for (let c = 0; c < cones.length; c++) {
    const [cx, cz, rBase, h, lean] = cones[c]
    const profile = [
      new T.Vector2(rBase, 0),
      new T.Vector2(rBase * 0.86, h * 0.45),
      new T.Vector2(rBase * 0.56, h * 0.94),
      new T.Vector2(rBase * 0.48, h),
      new T.Vector2(rBase * 0.34, h * 0.62),
      new T.Vector2(0.005, h * 0.54)
    ]
    const shell = new T.LatheGeometry(profile, 8)
    const p = shell.attributes.position
    const cols = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const ang = Math.atan2(z, x)
      const rib = 1 + 0.09 * cos(ang * 6 + c)
      p.setXYZ(i, x * rib, y, z * rib)
      const rad = Math.hypot(x, z)
      const isInner = rad < rBase * 0.42 && y > h * 0.48
      if (isInner) {
        tmpCol.copy(cAperture)
      } else {
        tmpCol.copy(cShellA).lerp(cShellB, clamp(y / h, 0, 1) * 0.85)
      }
      cols[i * 3] = tmpCol.r
      cols[i * 3 + 1] = tmpCol.g
      cols[i * 3 + 2] = tmpCol.b
    }
    shell.rotateZ(lean)
    shell.translate(cx, 0, cz)
    shell.computeVertexNormals()
    shell.deleteAttribute('uv')
    shell.setAttribute('color', new T.BufferAttribute(cols, 3))
    pieces.push(shell.toNonIndexed())
    shell.dispose()
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// Sculpted tapered knobby pneumatophore breathing root rising from mudbanks.
function createPneumatophoreGeo() {
  const profile = [
    new T.Vector2(0.072, 0),
    new T.Vector2(0.062, 0.22),
    new T.Vector2(0.052, 0.48),
    new T.Vector2(0.040, 0.74),
    new T.Vector2(0.028, 0.93),
    new T.Vector2(0.014, 0.99),
    new T.Vector2(0.002, 1.0)
  ]
  const geo = new T.LatheGeometry(profile, 8)
  const pos = geo.attributes.position
  const cols = new Float32Array(pos.count * 3)
  const cBase = new T.Color(0x342f22)
  const cMid = new T.Color(0x70725f)
  const cTip = new T.Color(0x6d4b31)

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const a = Math.atan2(z, x)
    const knob = 1 + 0.14 * sin(y * 28 + a * 3) * sin(y * PI)
    const bendX = 0.045 * sin(y * PI * 1.15)
    const bendZ = 0.028 * cos(y * PI * 0.9) - 0.028
    pos.setXYZ(i, x * knob + bendX, y, z * knob + bendZ)

    if (y < 0.45) tmpCol.copy(cBase).lerp(cMid, y / 0.45)
    else tmpCol.copy(cMid).lerp(cTip, (y - 0.45) / 0.55)
    cols[i * 3] = tmpCol.r
    cols[i * 3 + 1] = tmpCol.g
    cols[i * 3 + 2] = tmpCol.b
  }
  geo.computeVertexNormals()
  geo.deleteAttribute('uv')
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  return geo
}

// Sculpted multi-leaf botanical mangrove spray (9 curved ovate glossy leaves in a 2-tier rosette).
function createMangroveLeafSprayGeo() {
  const pieces = []
  const cShadow = new T.Color(0x1c4424)
  const cJade = new T.Color(0x2e6e35)
  const cTip = new T.Color(0x6fa13c)
  const cTwig = new T.Color(0x4c3623)

  // Short central woody twig stem
  const twig = new T.CylinderGeometry(0.020, 0.032, 0.36, 5)
  twig.translate(0, 0.14, 0)
  const tp = twig.attributes.position
  const tCols = new Float32Array(tp.count * 3)
  for (let i = 0; i < tp.count; i++) {
    tCols[i * 3] = cTwig.r
    tCols[i * 3 + 1] = cTwig.g
    tCols[i * 3 + 2] = cTwig.b
  }
  twig.deleteAttribute('uv')
  twig.setAttribute('color', new T.BufferAttribute(tCols, 3))
  pieces.push(twig)

  function addOvateLeaf(yaw, pitch, roll, len, maxW, yOff, tierLift) {
    const Nu = 6
    const Nv = 2
    const stride = Nv + 1
    const positions = []
    const colors = []
    const indices = []

    const cy = cos(yaw), sy = sin(yaw)
    const cp = cos(pitch), sp = sin(pitch)
    const cr = cos(roll), sr = sin(roll)

    for (let iu = 0; iu <= Nu; iu++) {
      const u = iu / Nu // 0 petiole -> 1 tip
      // Glossy mangrove elliptical-ovate lamina profile
      const halfW = maxW * Math.pow(sin(u * PI), 0.72) * (0.84 + 0.24 * sin(u * PI * 0.85))
      const archY = len * (0.14 * sin(u * PI * 0.92) - 0.16 * u * u)
      const lz = u * len

      for (let iv = 0; iv <= Nv; iv++) {
        const v = (iv / Nv) * 2 - 1 // -1..+1 across blade
        const lx = v * halfW*.79 + .051*len*sin(PI*u+yaw)*u
        // Gentle V-cup along central midrib
        const ly = archY + (.071*abs(v)+.085*v*cos(u*PI+yaw))*sin(u*PI)

        // Roll -> Pitch -> Yaw
        const rx1 = lx * cr - ly * sr
        const ry1 = lx * sr + ly * cr
        const rz1 = lz

        const ry2 = ry1 * cp - rz1 * sp
        const rz2 = ry1 * sp + rz1 * cp

        const wx = rx1 * cy + rz2 * sy
        const wz = -rx1 * sy + rz2 * cy
        const wy = ry2 + yOff

        positions.push(wx, wy, wz)

        // Deep shadow base -> jade mid-leaf -> sunlit chartreuse tip
        tmpCol.copy(cShadow).lerp(cJade, smoothstep(u, 0.08, 0.58))
        tmpCol.lerp(cTip, smoothstep(u, 0.52, 1.0) * (0.65 + 0.35 * tierLift))
        // Slight sunlit sheen along center midrib vs shaded margin
        const edgeShade = 0.90 + 0.14 * (1 - abs(v))
        colors.push(tmpCol.r * edgeShade, tmpCol.g * edgeShade, tmpCol.b * edgeShade)
      }
    }

    for (let iu = 0; iu < Nu; iu++) {
      for (let iv = 0; iv < Nv; iv++) {
        const a = iu * stride + iv
        const b = a + 1
        const c = a + stride + 1
        const d = a + stride
        indices.push(a, d, c, a, c, b)
      }
    }

    const leaf = new T.BufferGeometry()
    leaf.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    leaf.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    leaf.setIndex(indices)
    leaf.computeVertexNormals()
    pieces.push(leaf)
  }

  // Lower tier: 5 broad outward-arching glossy leaves
  for (let k = 0; k < 5; k++) {
    const yaw = (k / 5) * tau + 0.18
    addOvateLeaf(yaw, -0.16 + (k % 2) * 0.08, ((k % 3) - 1) * 0.14, 0.96 + (k % 2) * 0.14, 0.34, 0.08, 0.35)
  }
  // Upper tier: 4 sunlit upturned crown leaves
  for (let k = 0; k < 4; k++) {
    const yaw = (k / 4) * tau + 0.54
    addOvateLeaf(yaw, -0.44 + (k % 2) * 0.09, ((k % 2) ? 0.12 : -0.12), 0.80 + (k % 2) * 0.10, 0.29, 0.26, 1.0)
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

function buildMangrove(root, mangroveTime, shrubs) {
  const rng = seeded('mangrove-m3-v1')
  const mangroveGroup = group(root)
  const trees = getMangroveLayout()

  const barkPieces = []
  const barnacleAnchors = []
  const canopyCenters = []

  for (let tIdx = 0; tIdx < trees.length; tIdx++) {
    const t = trees[tIdx]
    // 1. Central trunk & prop roots (preserving exact getMangroveLayout curves!)
    for (let bIdx = 0; bIdx < t.branches.length; bIdx++) {
      const br = t.branches[bIdx]
      const pts = br.points.map(([x, y, z]) => new V(x, y, z))
      const isTrunk = bIdx === 0
      const isPrimary = br.radius > 0.25
      if (!isTrunk && isPrimary) {
        const fork = pts[1]
        const pad = pts[2]
        const twist = sin(1.87*bIdx+tIdx*3.52)>.1 ? .41 : -.47
        const foot = new V(.93*pad.x-pad.z*twist,-1.42,.93*pad.z+pad.x*twist)
        const arch = fork.clone().lerp(foot,.61)
        arch.y = fork.y*(.59+.18*sin(bIdx+tIdx))
        barkPieces.push(buildFurrowedBranchGeo([fork,arch,foot],.116,t.x,0,t.z,
          {tubularSegs:10,radialSegs:7,taper:.57,phase:tIdx+bIdx}))
      }
      barkPieces.push(
        buildFurrowedBranchGeo(pts, br.radius, t.x, t.y, t.z, {
          trunk: isTrunk,
          tubularSegs: isTrunk ? 26 : isPrimary ? 22 : 10,
          radialSegs: isTrunk ? 24 : isPrimary ? 13 : 6,
          taper: 0.71,
          phase: tIdx * 1.9 + bIdx * 1.13,
          buttress: isTrunk || isPrimary,
          anchors: isTrunk || isPrimary ? barnacleAnchors : null
        })
      )
    }

    // 2. Upper canopy boughs, hanging aerial drop-roots (气生根), and propagule pods
    for (let j = 0; j < t.canopies.length; j++) {
      const c = t.canopies[j]
      const phase = t.x * 5 + t.z + j * 2.7
      const height = Math.max(3.8, c.y + 1.12 + .97 * sin(phase) + .65 * cos(phase * 3))
      const elbow = new V(c.x*.56-c.z*.23,2.86+.41*sin(phase),c.z*.56+c.x*.23)
      const joint = new V(c.x, height-.67, c.z)
      // Each fork ends at an actual cluster of leaves, including the outer rim.
      for (let k=0;k<3;k++) {
        const angle = Math.atan2(c.z,c.x)+(k-1)*1.38+.31*sin(phase)
        const reach = .83+.53*rng()+(k===1?.55:0)
        const tip = new V(c.x+reach*cos(angle),height+.69*rng()-.44,c.z+reach*sin(angle))
        const bend = joint.clone().lerp(tip,.57)
        bend.y += .21
        bend.x += .18*cos(phase+k)
        barkPieces.push(buildFurrowedBranchGeo([joint,bend,tip],.105,t.x,0,t.z,
          {tubularSegs:5,radialSegs:5,taper:.84,phase:phase+k}))
        canopyCenters.push({x:t.x+tip.x,y:tip.y,z:t.z+tip.z,phase:angle})
      }

      barkPieces.push(
        buildFurrowedBranchGeo(
          [new V(0, 1.72+.35*sin(phase), 0), elbow, joint],
          0.215,
          t.x,
          t.y,
          t.z,
          { tubularSegs: 12, radialSegs: 10, taper: 0.55, phase: phase * 0.7 }
        )
      )

      // Slender hanging aerial drop-roots descending toward the tidal surface
      if ((tIdx + j) % 2 === 0) {
        const ax = joint.x
        const az = joint.z
        const topY = joint.y
        const botY = -0.35 + rng() * 0.75
        const midY = (topY + botY) * 0.5
        barkPieces.push(
          buildFurrowedBranchGeo(
            [
              new V(ax, topY, az),
              new V(ax + (rng() - 0.5) * 0.38, midY, az + (rng() - 0.5) * 0.38),
              new V(ax + (rng() - 0.5) * 0.26, botY, az + (rng() - 0.5) * 0.26)
            ],
            0.05,
            t.x,
            t.y,
            t.z,
            { tubularSegs: 8, radialSegs: 5, taper: 0.60, phase: tIdx + j * 2.1 }
          )
        )
      }

      // Dangling mangrove propagule seed pods beneath upper canopy limbs
      if ((tIdx + j) % 2 === 1) {
        const px = t.x + joint.x
        const pz = t.z + joint.z
        const py = joint.y
        barkPieces.push(buildPropaguleGeo(px, py, pz, 0.36 + rng() * 0.18, rng() * tau, (rng() - 0.5) * 0.16))
      }
    }
  }

  // Draw Call 1: All 20 mangrove trees' trunks, prop roots, boughs, aerial roots & propagules merged into 1 mesh
  const mergedBark = mergeGeometries(barkPieces, false)
  for (const g of barkPieces) g.dispose()
  const barkMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: PBR_TIERS.bark.roughness,
    metalness: PBR_TIERS.bark.metalness,
    flatShading: false
  })
  const barkMesh = new T.Mesh(mergedBark, barkMat)
  barkMesh.userData.pbrTier = 'bark'
  barkMesh.userData.mangrovePart = 'bark'
  mangroveGroup.add(barkMesh)

  // Draw Call 2: Instanced intertidal calcareous barnacle & oyster shell clusters (~240 instances)
  const barnacleGeo = createBarnacleClusterGeo()
  const barnacleMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: PBR_TIERS.stone.roughness,
    metalness: PBR_TIERS.stone.metalness,
    flatShading: false
  })
  const barnacleCount = 240
  const barnacles = new T.InstancedMesh(barnacleGeo, barnacleMat, barnacleCount)
  barnacles.userData.pbrTier = 'stone'
  barnacles.userData.mangrovePart = 'barnacles'
  const bCol = new T.Color()
  const radialDir = new V()
  const tangentDir = new V()
  const perpA = new V()
  const perpB = new V()
  for (let i = 0; i < barnacleCount; i++) {
    const a = barnacleAnchors[i % barnacleAnchors.length]
    tangentDir.set(a.tx, a.ty, a.tz)
    if (tangentDir.lengthSq() < 1e-6) tangentDir.set(0, 1, 0)
    else tangentDir.normalize()
    if (abs(tangentDir.y) < 0.92) perpA.crossVectors(tangentDir, UP).normalize()
    else perpA.set(1, 0, 0)
    perpB.crossVectors(tangentDir, perpA).normalize()
    const ang = rng() * tau
    radialDir.copy(perpA).multiplyScalar(cos(ang)).addScaledVector(perpB, sin(ang)).normalize()

    const py = clamp(a.y + (rng() - 0.5) * 0.14, -0.22, 0.48)
    tmpObj.position.set(a.x + radialDir.x * (a.r * 0.92), py, a.z + radialDir.z * (a.r * 0.92))
    tmpObj.quaternion.setFromUnitVectors(UP, radialDir)
    tmpObj.rotateY(rng() * tau)
    const sc = 0.72 + rng() * 0.85
    tmpObj.scale.set(sc, sc * (0.75 + rng() * 0.55), sc)
    tmpObj.updateMatrix()
    barnacles.setMatrixAt(i, tmpObj.matrix)
    bCol.setHex(i % 3 === 0 ? 0xd9d8c9 : i % 3 === 1 ? 0xc2c3b2 : 0xe4e0cf)
    barnacles.setColorAt(i, bCol)
  }
  barnacles.instanceMatrix.needsUpdate = true
  if (barnacles.instanceColor) barnacles.instanceColor.needsUpdate = true
  mangroveGroup.add(barnacles)

  // Draw Call 3: Instanced mudbank pneumatophore breathing roots (~180 instances)
  const pneumGeo = createPneumatophoreGeo()
  const pneumMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: PBR_TIERS.bark.roughness,
    metalness: PBR_TIERS.bark.metalness,
    flatShading: false
  })
  const pneumCount = 180
  const pneumatophores = new T.InstancedMesh(pneumGeo, pneumMat, pneumCount)
  pneumatophores.userData.pbrTier = 'bark'
  pneumatophores.userData.mangrovePart = 'pneumatophores'
  for (let i = 0; i < pneumCount; i++) {
    const t = trees[i % trees.length]
    let px=t.x, pz=t.z
    // Walk out of the mud toward the nearest waterline, even for inland trees.
    const angle = rng()*tau
    const ebb = rng()*.64-.34
    outer: for (let step=1;step<=26;step++) {
      for (let j=0;j<16;j++) {
        const a=angle+j*tau/16
        const x=t.x+cos(a)*step*.36, z=t.z+sin(a)*step*.36
        if (bankDistance(x,z)>=ebb) {
          px=x; pz=z
          break outer
        }
      }
    }
    const h = 0.95 + rng() * 0.95
    const rSc = 0.82 + rng() * 0.52
    tmpObj.position.set(px, -0.68, pz)
    tmpObj.rotation.set((rng() - 0.5) * 0.14, rng() * tau, (rng() - 0.5) * 0.14)
    tmpObj.scale.set(rSc, h, rSc)
    tmpObj.updateMatrix()
    pneumatophores.setMatrixAt(i, tmpObj.matrix)
    bCol.setHex(i % 2 ? 0xc9c2b2 : 0xb3ab99)
    pneumatophores.setColorAt(i, bCol)
  }
  pneumatophores.instanceMatrix.needsUpdate = true
  if (pneumatophores.instanceColor) pneumatophores.instanceColor.needsUpdate = true
  mangroveGroup.add(pneumatophores)

  // Draw Call 4: Instanced layered botanical foliage sprays (480 instances, gentle breeze sway)
  const leafSprayGeo = createMangroveLeafSprayGeo()
  const foliageMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: PBR_TIERS.foliage.roughness,
    metalness: PBR_TIERS.foliage.metalness,
    side: T.DoubleSide,
    flatShading: false
  })
  foliageMat.customProgramCacheKey = () => 'mangrove-foliage-sway-v1'
  foliageMat.onBeforeCompile = shader => {
    shader.uniforms.mangroveTime = mangroveTime
    shader.vertexShader = 'uniform float mangroveTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float mPhase = instanceMatrix[3].x * 0.41 + instanceMatrix[3].z * 0.37;
      float leafDist = length(position.xz);
      transformed.x += leafDist * 0.085 * sin(mangroveTime * 1.45 + mPhase + position.y * 2.1);
      transformed.y += leafDist * 0.045 * cos(mangroveTime * 1.85 + mPhase * 1.3 + position.x * 2.4);
      transformed.z += leafDist * 0.070 * cos(mangroveTime * 1.20 + mPhase * 0.85);
    `)
  }

  const spraysPerCluster = 3
  const foliageCount = canopyCenters.length * spraysPerCluster + shrubs.length*2
  const foliage = new T.InstancedMesh(leafSprayGeo, foliageMat, foliageCount)
  foliage.userData.pbrTier = 'foliage'
  foliage.userData.mangrovePart = 'foliage'
  let fIdx = 0
  for (let cIdx = 0; cIdx < canopyCenters.length; cIdx++) {
    const c = canopyCenters[cIdx]
    for (let s = 0; s < spraysPerCluster; s++) {
      const ang = (s / spraysPerCluster) * tau + c.phase * 0.5 + (rng() - 0.5) * 0.45
      const rad = s === 0 ? 0 : .35 + rng() * .42
      const yOff = s === 0 ? -.06 : -.27 + rng()*.65
      tmpObj.position.set(c.x + cos(ang) * rad, c.y + yOff, c.z + sin(ang) * rad)
      tmpObj.rotation.set((rng() - 0.5) * 0.48, rng() * tau, (rng() - 0.5) * 0.48)
      const sc = .78 + rng() * .57
      tmpObj.scale.set(sc, sc * (0.85 + rng() * 0.32), sc)
      tmpObj.updateMatrix()
      foliage.setMatrixAt(fIdx, tmpObj.matrix)
      // Subtle warm sunlit variation across sprays
      const shade = 0.84 + clamp((c.y + yOff - 3.5) * 0.06, 0, 0.28) + (rng() - 0.5) * 0.12
      bCol.setRGB(shade, shade * 1.02, shade * 0.95)
      foliage.setColorAt(fIdx, bCol)
      fIdx++
    }
  }
  for (const {x,y,z} of shrubs) {
    for (let tier=0;tier<2;tier++) {
      const size = .74+rng()*.82
      tmpObj.position.set(x,y-.08+tier*.41,z)
      tmpObj.rotation.set(rng()*.42,tau*rng(),rng()*.42)
      tmpObj.scale.set(size,size*1.35,size)
      tmpObj.updateMatrix()
      foliage.setMatrixAt(fIdx,tmpObj.matrix)
      foliage.setColorAt(fIdx++,bCol.setRGB(.82+tier*.25,.76+tier*.25,.44))
    }
  }
  foliage.instanceMatrix.needsUpdate = true
  if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true
  mangroveGroup.add(foliage)

  mangroveGroup.userData.mangroveRig = {
    barkMesh,
    barnacles,
    pneumatophores,
    foliage
  }
  return mangroveGroup
}

// ============================================================================
// Pillar 2: Sunken Galleon Wreck Realism
// ============================================================================

const C_WRECK_SILT = new T.Color(0x2b231d)
const C_WRECK_ALGAE = new T.Color(0x414934)
const C_WRECK_OAK = new T.Color(0x644533)
const C_WRECK_DRIFT = new T.Color(0x7c5a43)

// Apply waterlogged vertical silt-rot / algae / driftwood oak vertex gradient to a geometry.
function paintTimberGeo(geo, yOrigin = 0, toneMul = 1.0, phase = 0) {
  const pos = geo.attributes.position
  const cols = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i) + yOrigin
    const z = pos.getZ(i)
    const grain = 0.5 + 0.5 * sin(z * 2.8 + y * 5.2 + x * 3.1 + phase)
    const silt = 1 - smoothstep(y, 0.25, 1.55)
    const algae = smoothstep(y, 0.7, 1.8) * (1 - smoothstep(y, 2.9, 4.3)) * (0.42 + 0.58 * grain)
    const drift = smoothstep(y, 2.8, 5.8)

    tmpCol.copy(C_WRECK_OAK)
    tmpCol.lerp(C_WRECK_DRIFT, drift * (0.5 + 0.5 * grain))
    tmpCol.lerp(C_WRECK_ALGAE, algae * 0.52)
    tmpCol.lerp(C_WRECK_SILT, silt * 0.78)
    const m = toneMul * (0.90 + 0.18 * grain)
    cols[i * 3] = clamp(tmpCol.r * m, 0, 1)
    cols[i * 3 + 1] = clamp(tmpCol.g * m, 0, 1)
    cols[i * 3 + 2] = clamp(tmpCol.b * m, 0, 1)
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  return geo
}

function addWreckTimber(parent, geo, x = 0, y = 0, z = 0, toneMul = 1.0, phase = 0) {
  paintTimberGeo(geo, y, toneMul, phase)
  return addPart(parent, geo, 0xffffff, x, y, z, 'wood')
}

function addCurvedTube(parent, points, rStart, rEnd, tubularSegs, radialSegs, tier = 'wood', color = 0xffffff, toneMul = 1.0) {
  const curve = new T.CatmullRomCurve3(points)
  const tube = new T.TubeGeometry(curve, tubularSegs, 1, radialSegs, false)
  const pos = tube.attributes.position
  const stride = radialSegs + 1
  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs
    curve.getPointAt(u, tmpPt)
    const r = rStart + (rEnd - rStart) * u
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * stride + j
      tmpNorm.fromBufferAttribute(pos, idx).sub(tmpPt).multiplyScalar(r).add(tmpPt)
      pos.setXYZ(idx, tmpNorm.x, tmpNorm.y, tmpNorm.z)
    }
  }
  tube.computeVertexNormals()
  if (tier === 'wood') paintTimberGeo(tube, 0, toneMul, points[0].z)
  return addPart(parent, tube, color, 0, 0, 0, tier)
}

// Hull cross-section X & Y matching layout.boxes width(z) = 3.4 - 0.032 * z^2.
function wreckHullPoint(z, v, side) {
  const width = max(0.38, 3.4 - 0.032 * z * z)
  // Smooth curved galleon bilge-to-bulwark tumblehome curve
  const xFrac = Math.pow(sin(v * PI * 0.56), 0.72)
  const x = side * width * xFrac
  const quarterLift = smoothstep(z, 3.3, 4.2) * 0.78
  const y = 0.28 + v * (3.76 + quarterLift * v)
  return [x, y, z]
}

// Build a curved hull planking strip segment spanning [z0..z1] and strake height [v0..v1].
function buildPlankSegmentGeo(side, z0, z1, v0, v1, thickness = 0.14) {
  const Nz = 3
  const positions = []
  const indices = []
  const rings = Nz + 1

  for (let i = 0; i <= Nz; i++) {
    const z = z0 + (z1 - z0) * (i / Nz)
    const [ox0, oy0] = wreckHullPoint(z, v0, side)
    const [ox1, oy1] = wreckHullPoint(z, v1, side)
    const ix0 = ox0 - side * thickness
    const ix1 = ox1 - side * thickness
    // 0: outer bottom, 1: outer top, 2: inner top, 3: inner bottom
    positions.push(ox0, oy0, z, ox1, oy1, z, ix1, oy1, z, ix0, oy0, z)
  }

  for (let i = 0; i < Nz; i++) {
    const a = i * 4
    const b = (i + 1) * 4
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4
      if (side > 0) indices.push(a + k, a + k2, b + k2, a + k, b + k2, b + k)
      else indices.push(a + k, b + k2, a + k2, a + k, b + k, b + k2)
    }
  }
  // End caps (outward normals: -Z at z0, +Z at z1)
  const last = (rings - 1) * 4
  if (side > 0) {
    indices.push(0, 2, 1, 0, 3, 2)
    indices.push(last, last + 1, last + 2, last, last + 2, last + 3)
  } else {
    indices.push(0, 1, 2, 0, 2, 3)
    indices.push(last, last + 2, last + 1, last, last + 3, last + 2)
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Build draped tattered cloth sails hanging from both yardarms + bowsprit remnant.
function buildTatteredSailsGeo() {
  const pieces = []
  const cCream = new T.Color(0xb8b094)
  const cAlgae = new T.Color(0x637d66)
  const cTatter = new T.Color(0x4b5141)

  function addSailPanel(xMin, xMax, topY, zPos, maxDrop, seed) {
    const Nx = 22
    const Ny = 10
    const stride = Nx + 1
    const positions = []
    const colors = []
    const hangs = []
    const indices = []

    for (let iy = 0; iy <= Ny; iy++) {
      const v = iy / Ny // 0 yardarm top -> 1 ragged bottom hem
      for (let ix = 0; ix <= Nx; ix++) {
        const u = ix / Nx
        const x = xMin + (xMax - xMin) * u
        // Dramatic ragged scalloped hem & deep tears
        const tear =
          0.54 +
          0.26 * sin(u * PI * 3.1 + seed) +
          0.16 * cos(u * PI * 7.4 - seed * 1.4) +
          0.12 * sin(u * PI * 13.0 + seed * 2.1)
        const drop = maxDrop * clamp(tear, 0.24, 1.04) * v
        const y = topY - drop
        // Billowing underwater drape folds
        const billow =
          (0.62 * sin(v * PI * 0.85) + 0.18 * v) * (0.45 + 0.55 * sin(u * PI)) +
          0.14 * sin(u * 15 + seed) * v
        const z = zPos + billow

        positions.push(x, y, z)
        hangs.push(v)

        const stain = 0.5 + 0.5 * sin(u * 9.5 + v * 6.2 + seed)
        tmpCol.copy(cCream).lerp(cAlgae, (0.28 + 0.48 * v) * stain)
        tmpCol.lerp(cTatter, smoothstep(v, 0.62, 1.0) * 0.65)
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b)
      }
    }

    for (let iy = 0; iy < Ny; iy++) {
      for (let ix = 0; ix < Nx; ix++) {
        // Leave two torn slits in the lower half of each main sail
        const u = (ix + 0.5) / Nx
        const v = (iy + 0.5) / Ny
        const tornGap =
          (v > 0.58 && abs(u - 0.34) < 0.045) ||
          (v > 0.66 && abs(u - 0.72) < 0.042)
        if (tornGap) continue
        const a = iy * stride + ix
        const b = a + 1
        const c = a + stride + 1
        const d = a + stride
        indices.push(a, d, c, a, c, b)
      }
    }

    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute('aHang', new T.Float32BufferAttribute(hangs, 1))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const out = geo.toNonIndexed()
    geo.dispose()
    pieces.push(out)
  }

  // Foremast tattered topsail (z = -4) & Mainmast tattered topsail (z = +3)
  addSailPanel(-3.65, 3.65, 8.92, -4.02, 3.85, 1.3)
  addSailPanel(-3.55, 3.55, 8.92, 3.02, 3.55, 4.7)
  // Shredded spritsail remnant hanging under the bowsprit spar
  addSailPanel(-1.85, 1.85, 4.75, -11.4, 2.05, 8.2)

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

function buildWreck(g, wreckTime) {
  const rng = seeded('wreck-galleon-m3-v1')
  const layout = getWreckLayout()
  g.position.copy(layout.pos)
  g.rotation.z = layout.rotZ
  // Update world matrix AFTER setting tilt so world transforms match registered wreck obstacles.
  g.updateMatrixWorld(true)

  const wreckStatic = group(g)

  // --- 1. Curved Oak Keel, Swept Bow Stempost + Cutwater Knee, Raked Sternpost + Rudder ---
  addCurvedTube(
    wreckStatic,
    [
      new V(0, 3.85, -10.15),
      new V(0, 1.45, -9.35),
      new V(0, 0.14, -8.2),
      new V(0, -0.05, 0),
      new V(0, 0.12, 8.2),
      new V(0, 2.45, 8.85),
      new V(0, 4.35, 9.05)
    ],
    0.26, 0.24, 28, 8, 'wood', 0xffffff, 0.92
  )

  // Cutwater bow knee fin (ExtrudeGeometry in YZ plane)
  const bowKnee = new T.Shape()
  bowKnee.moveTo(-8.2, 0.1)
  bowKnee.quadraticCurveTo(-9.6, 0.85, -10.25, 3.75)
  bowKnee.lineTo(-9.1, 4.15)
  bowKnee.quadraticCurveTo(-8.6, 2.2, -7.8, 0.8)
  bowKnee.closePath()
  const bowKneeGeo = new T.ExtrudeGeometry(bowKnee, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  })
  bowKneeGeo.translate(0, 0, -0.14)
  bowKneeGeo.rotateY(-PI * 0.5)
  addWreckTimber(wreckStatic, bowKneeGeo, 0, 0, 0, 0.95, 1.2)

  // Hanging hinged rudder blade aft of sternpost + 4 iron pintle straps
  const rudderShape = new T.Shape()
  rudderShape.moveTo(8.55, 0.25)
  rudderShape.lineTo(9.42, 0.35)
  rudderShape.lineTo(9.28, 3.65)
  rudderShape.lineTo(8.68, 3.75)
  rudderShape.closePath()
  const rudderGeo = new T.ExtrudeGeometry(rudderShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1
  })
  rudderGeo.translate(0, 0, -0.09)
  rudderGeo.rotateY(-PI * 0.5)
  rudderGeo.translate(0, 0, -8.70)
  const rudderMesh = addWreckTimber(wreckStatic, rudderGeo, 0, 0, 8.70, 0.88, 3.4)
  rudderMesh.rotation.y = 0.14
  for (const py of [0.8, 1.65, 2.5, 3.35]) {
    addPart(wreckStatic, new T.BoxGeometry(0.28, 0.11, 0.56), 0x3b4846, 0, py, 8.88, 'metal')
  }

  // --- 2. Curved Arched Oak Rib Frames matching layout.boxes widths ---
  for (const bx of layout.boxes) {
    const { i, width } = bx
    for (const side of [-1, 1]) {
      const topExtra = smoothstep(i, 3.3, 4.2) * 0.72
      addCurvedTube(
        wreckStatic,
        [
          new V(0, 0.08, i),
          new V(side * width * 0.56, 0.62, i),
          new V(side * width * 0.95, 2.15, i),
          new V(side * width * 0.99, 4.05 + topExtra, i)
        ],
        0.165, 0.145, 10, 6, 'wood', 0xffffff, 0.96
      )
    }
  }

  // --- 3. Continuous Breached Hull Planking & Recessed Square Gunports ---
  const strakeCount = 7
  const zMin = -8.4
  const zMax = 8.4
  const segCount = 28
  const dz = (zMax - zMin) / segCount
  const gunportZs = [-5.4, -2.9, -0.4, 2.1, 4.6]

  for (const side of [-1, 1]) {
    for (let s = 0; s < strakeCount; s++) {
      const v0 = s / strakeCount
      const v1 = (s + 0.94) / strakeCount
      // Staggered breach edges per strake so reef tears look jaggedly splintered
      const portEdgeA = -2.4 + sin(s * 2.1) * 0.42
      const portEdgeB = 1.4 + cos(s * 1.7) * 0.42
      const stbdEdgeA = -6.2 + cos(s * 2.3) * 0.38
      const stbdEdgeB = -3.4 + sin(s * 1.9) * 0.38

      for (let k = 0; k < segCount; k++) {
        const za = zMin + k * dz
        const zb = za + dz
        const zMid = (za + zb) * 0.5

        // Dramatic splintered reef-breach holes (port midships & starboard bow)
        if (side === -1 && s >= 1 && s <= 4 && zMid > portEdgeA && zMid < portEdgeB) continue
        if (side === 1 && s >= 1 && s <= 4 && zMid > stbdEdgeA && zMid < stbdEdgeB) continue

        // Recessed square gunport openings along upper strake 5
        if (s === 5 && gunportZs.some(gz => abs(zMid - gz) < 0.36)) continue

        const segGeo = buildPlankSegmentGeo(side, za, zb, v0, v1, 0.14)
        addWreckTimber(wreckStatic, segGeo, 0, 0, 0, s % 2 ? 1.05 : 0.92, s * 1.3 + k * 0.4)
      }
    }

    // Splintered broken plank stubs jutting into the reef breach rims
    const breachEdges = side === -1 ? [-2.4, 1.4] : [-6.2, -3.4]
    for (let b = 0; b < breachEdges.length; b++) {
      const bz = breachEdges[b]
      const dir = b === 0 ? 1 : -1
      for (let s = 1; s <= 4; s++) {
        const [px, py] = wreckHullPoint(bz, (s + 0.45) / strakeCount, side)
        const stub = addWreckTimber(
          wreckStatic,
          new T.BoxGeometry(0.11, 0.24, 0.72),
          px, py, bz + dir * 0.28, 0.85, s * 2.7
        )
        stub.rotation.y = side * (0.18 + (s % 2) * 0.14) * dir
        stub.rotation.x = (s % 2 ? 0.12 : -0.14)
      }
    }

    // Gunport sill/lintel frames + weathered bronze cannon muzzles on intact ports
    for (let gIdx = 0; gIdx < gunportZs.length; gIdx++) {
      const gz = gunportZs[gIdx]
      const [gx, gy] = wreckHullPoint(gz, 5.45 / strakeCount, side)
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.24, 0.10, 0.86), gx - side * 0.05, gy - 0.30, gz, 0.78, gIdx)
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.24, 0.10, 0.86), gx - side * 0.05, gy + 0.30, gz, 0.78, gIdx + 3)
      // Oxidized bronze cannon muzzle peeking out of alternating intact ports
      if ((gIdx + (side > 0 ? 1 : 0)) % 2 === 0 && !(side === -1 && gz > -2.5 && gz < 1.5)) {
        const barrel = addPart(
          wreckStatic,
          new T.CylinderGeometry(0.11, 0.15, 0.95, 10),
          0x3f5e53,
          gx + side * 0.12, gy - 0.04, gz,
          'metal'
        )
        barrel.rotation.z = -side * (PI * 0.5 + 0.06)
        const ring = addPart(
          wreckStatic,
          new T.TorusGeometry(0.125, 0.025, 6, 12),
          0x4c7062,
          gx + side * 0.52, gy - 0.07, gz,
          'metal'
        )
        ring.rotation.y = PI * 0.5
      }
    }

    // Continuous heavy sheer rub-rail & caprail along top bulwark
    const railPts = []
    for (let z = -8.4; z <= 8.4; z += 1.4) {
      const [rx, ry] = wreckHullPoint(z, 1.0, side)
      railPts.push(new V(rx, ry + 0.05, z))
    }
    addCurvedTube(wreckStatic, railPts, 0.14, 0.14, 18, 6, 'wood', 0xffffff, 1.08)
  }

  // --- 4. Cambered Planked Main Deck & Breached Central Cargo Hold ---
  for (let px = -2.85; px <= 2.86; px += 0.38) {
    const camber = 0.14 * (1 - clamp((px / 3.2) * (px / 3.2), 0, 1))
    const halfLen = 7.9 - 0.28 * px * px
    const zStart = max(-7.9, -halfLen)
    const zEnd = min(4.0, halfLen)
    const inHoldX = abs(px) < 1.28

    if (inHoldX) {
      // Forward of cargo hold
      const fwdLen = max(0.2, -2.2 - zStart)
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.34, 0.16, fwdLen), px, 2.70 + camber, zStart + fwdLen * 0.5, 1.02, px * 3)
      // Aft of cargo hold
      const aftLen = max(0.2, zEnd - 0.8)
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.34, 0.16, aftLen), px, 2.70 + camber, 0.8 + aftLen * 0.5, 0.96, px * 5)
    } else if (zEnd > zStart + 0.4) {
      const len = zEnd - zStart
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.34, 0.16, len), px, 2.70 + camber, (zStart + zEnd) * 0.5, 1.0, px * 2.1)
    }
  }
  // Cargo hold hatch coaming + fallen broken grate timbers
  addWreckTimber(wreckStatic, new T.BoxGeometry(2.72, 0.28, 0.22), 0, 2.90, -2.25, 0.84, 1)
  addWreckTimber(wreckStatic, new T.BoxGeometry(2.72, 0.28, 0.22), 0, 2.90, 0.85, 0.84, 2)
  for (const s of [-1, 1]) {
    addWreckTimber(wreckStatic, new T.BoxGeometry(0.22, 0.28, 3.22), s * 1.32, 2.90, -0.7, 0.84, 3 + s)
  }
  const fallenBeam = addWreckTimber(wreckStatic, new T.BoxGeometry(0.24, 0.14, 2.5), -0.35, 2.22, -0.55, 0.8, 9)
  fallenBeam.rotation.set(0.38, 0.24, -0.32)

  // --- 5. Raised Quarterdeck, Companionway Ladder, Balustrade, Stern Transom Gallery & Ship's Wheel ---
  // Quarterdeck planking (z = +3.6..+8.5, y = 3.85)
  for (let px = -2.28; px <= 2.29; px += 0.38) {
    const camber = 0.11 * (1 - clamp((px / 2.6) * (px / 2.6), 0, 1))
    const maxZ = min(8.45, 8.65 - 0.16 * px * px)
    if (maxZ > 3.8) {
      const len = maxZ - 3.6
      addWreckTimber(wreckStatic, new T.BoxGeometry(0.34, 0.16, len), px, 3.85 + camber, 3.6 + len * 0.5, 1.06, px * 4)
    }
  }
  // Quarterdeck forward fascia bulkhead & archway
  addWreckTimber(wreckStatic, new T.BoxGeometry(5.3, 0.24, 0.26), 0, 3.72, 3.62, 0.9, 11)
  for (const sx of [-2.1, -1.1, 1.1, 2.1]) {
    addWreckTimber(wreckStatic, new T.BoxGeometry(0.22, 1.12, 0.22), sx, 3.24, 3.65, 0.86, sx)
  }
  // Stepped companionway ladder connecting main deck (y=2.72) to quarterdeck (y=3.85)
  for (const lx of [-0.95, -0.25]) {
    strut(wreckStatic, 0x674734, [lx, 2.74, 2.65], [lx, 3.92, 3.62], 0.065, 1, 'wood', 6)
  }
  for (let st = 0; st < 5; st++) {
    const f = (st + 0.5) / 5
    addWreckTimber(wreckStatic, new T.BoxGeometry(0.74, 0.08, 0.22), -0.60, 2.78 + f * 1.06, 2.68 + f * 0.92, 1.05, st)
  }
  // Turned wooden quarterdeck balustrade handrail (z = +3.65, leaving ladder opening at x = -0.95..-0.25)
  addWreckTimber(wreckStatic, new T.BoxGeometry(1.55, 0.10, 0.12), -1.85, 4.62, 3.65, 1.08, 12)
  addWreckTimber(wreckStatic, new T.BoxGeometry(2.75, 0.10, 0.12), 1.25, 4.62, 3.65, 1.08, 13)
  for (const bx of [-2.55, -2.15, -1.75, -1.35, -1.08, -0.06, 0.35, 0.78, 1.22, 1.66, 2.10, 2.52]) {
    addWreckTimber(wreckStatic, new T.CylinderGeometry(0.042, 0.056, 0.74, 7), bx, 4.24, 3.65, 1.02, bx * 3)
  }

  // Ornate Stern Transom Gallery (z = +8.45..+8.95)
  addWreckTimber(wreckStatic, new T.BoxGeometry(3.2, 2.5, 0.24), 0, 3.2, 8.48, 0.90, 20)
  // Curved taffrail crown arch
  addCurvedTube(
    wreckStatic,
    [new V(-1.72, 4.55, 8.58), new V(-0.92, 5.12, 8.68), new V(0, 5.32, 8.72), new V(0.92, 5.12, 8.68), new V(1.72, 4.55, 8.58)],
    0.13, 0.13, 14, 7, 'wood', 0xffffff, 1.12
  )
  // 5 mullioned stern cabin windows with verdigris brass frames
  for (let w = -2; w <= 2; w++) {
    const wx = w * 0.56
    const wy = 4.35 + (2 - abs(w)) * 0.10
    // Dark recessed pane
    addPart(wreckStatic, new T.BoxGeometry(0.42, 0.62, 0.08), 0x16242b, wx, wy, 8.62, 'metal')
    // Verdigris brass frame & cross mullions
    addPart(wreckStatic, new T.BoxGeometry(0.48, 0.06, 0.14), 0x527a68, wx, wy + 0.32, 8.64, 'metal')
    addPart(wreckStatic, new T.BoxGeometry(0.48, 0.06, 0.14), 0x527a68, wx, wy - 0.32, 8.64, 'metal')
    addPart(wreckStatic, new T.BoxGeometry(0.05, 0.68, 0.14), 0x527a68, wx, wy, 8.66, 'metal')
    addPart(wreckStatic, new T.BoxGeometry(0.44, 0.045, 0.14), 0x527a68, wx, wy, 8.66, 'metal')
  }
  // Ornate wrought-iron/brass stern lantern perched at center taffrail
  addPart(wreckStatic, new T.CylinderGeometry(0.20, 0.14, 0.46, 8), 0x4b6e5e, 0, 5.66, 8.76, 'metal')
  addPart(wreckStatic, new T.ConeGeometry(0.24, 0.28, 8), 0x4b6e5e, 0, 6.02, 8.76, 'metal')

  // 8-Spoke Ship's Wheel on Helm Pedestal (z = +5.3, y = 4.75) + Brass Binnacle
  const wheelZ = 5.3
  const wheelY = 4.75
  addWreckTimber(wreckStatic, new T.BoxGeometry(0.32, 0.92, 0.42), 0, 4.30, wheelZ + 0.24, 1.05, 31)
  const ropeDrum = addWreckTimber(wreckStatic, new T.CylinderGeometry(0.17, 0.17, 0.46, 12), 0, wheelY, wheelZ + 0.22, 0.98, 32)
  ropeDrum.rotation.x = PI * 0.5
  // Heavy wooden ship's wheel rim
  addWreckTimber(wreckStatic, new T.TorusGeometry(0.54, 0.052, 8, 24), 0, wheelY, wheelZ, 1.12, 33)
  // Brass wheel hub
  const hub = addPart(wreckStatic, new T.CylinderGeometry(0.11, 0.11, 0.16, 12), 0x6f8468, 0, wheelY, wheelZ, 'metal')
  hub.rotation.x = PI * 0.5
  // 8 radial turned spokes with projecting belaying handles
  for (let sp = 0; sp < 8; sp++) {
    const a = (sp / 8) * tau + 0.18
    const ex = cos(a) * 0.74
    const ey = sin(a) * 0.74
    strut(wreckStatic, 0x7c5b42, [0, wheelY, wheelZ], [ex, wheelY + ey, wheelZ], 0.028, 0.85, 'wood', 6)
  }
  // Brass binnacle compass stand forward of the helm
  addWreckTimber(wreckStatic, new T.CylinderGeometry(0.13, 0.18, 0.74, 10), 0, 4.24, wheelZ - 0.68, 1.02, 34)
  addPart(wreckStatic, new T.SphereGeometry(0.16, 12, 8, 0, tau, 0, PI * 0.6), 0x5f826f, 0, 4.64, wheelZ - 0.68, 'metal')

  // --- 6. Raked Bowsprit, Crow's Nests, Masts, Yardarms & Sagging Shroud Ratlines ---
  // Raked Bowsprit (z = -7.8..-13.2, y = 3.2..5.3) + spritsail spar + broken bobstay
  strut(wreckStatic, 0x684835, [0, 3.2, -7.8], [0, 5.3, -13.2], 0.20, 0.54, 'wood', 10)
  // Iron gammoning bands around bowsprit
  for (const f of [0.18, 0.42, 0.72]) {
    const band = addPart(
      wreckStatic,
      new T.TorusGeometry(0.19 - f * 0.06, 0.028, 6, 12),
      0x3a4947,
      0, 3.2 + f * 2.1, -7.8 - f * 5.4,
      'metal'
    )
    band.rotation.x = 0.36
  }
  // Spritsail yardarm slung under bowsprit
  strut(wreckStatic, 0x694a36, [-2.15, 4.72, -11.4], [2.15, 4.84, -11.4], 0.085, 0.78, 'wood', 8)
  // Broken bobstay sagging from bowsprit tip toward bow cutwater
  addCurvedTube(
    wreckStatic,
    [new V(0, 5.18, -12.85), new V(0.14, 3.35, -11.3), new V(-0.08, 2.05, -10.05)],
    0.036, 0.030, 8, 5, 'wood', 0xffffff, 0.65
  )

  // Masts (z = -4, +3), Crow's Nest Fighting Tops (y = 8.2), Yardarms (y = 9), Stays & Shroud Ratlines
  for (const mz of [-4, 3]) {
    // Tapered mast matching layout.rods (y = 2..12)
    strut(wreckStatic, 0x654533, [0, 2, mz], [0, 12, mz], 0.21, 0.62, 'wood', 12)
    // Iron mast bands & yardarm sling collar
    for (const my of [4.6, 6.8, 8.95, 10.6]) {
      const band = addPart(wreckStatic, new T.TorusGeometry(0.185, 0.028, 6, 14), 0x3b4947, 0, my, mz, 'metal')
      band.rotation.x = PI * 0.5
    }
    // Timber Crow's Nest Fighting Top at y = 8.2
    addWreckTimber(wreckStatic, new T.CylinderGeometry(0.92, 0.76, 0.16, 10), 0, 8.20, mz, 1.06, mz)
    const rim = addWreckTimber(wreckStatic, new T.TorusGeometry(0.90, 0.055, 6, 16), 0, 8.72, mz, 1.08, mz + 1)
    rim.rotation.x = PI * 0.5
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * tau
      const cx = cos(a) * 0.88
      const cz = sin(a) * 0.88
      strut(wreckStatic, 0x624331, [cx, 8.24, mz + cz], [cx, 8.72, mz + cz], 0.032, 1, 'wood', 5)
      if (k % 2 === 0) {
        strut(wreckStatic, 0x55392a, [cx * 0.85, 8.14, mz + cz * 0.85], [cx * 0.22, 7.35, mz + cz * 0.22], 0.036, 1, 'wood', 5)
      }
    }

    // Tapered horizontal yardarm matching layout.rods (x = -4..+4, y = 9)
    strut(wreckStatic, 0x6a4936, [-4, 9, mz], [0, 9, mz], 0.085, 1.48, 'wood', 8)
    strut(wreckStatic, 0x6a4936, [4, 9, mz], [0, 9, mz], 0.085, 1.48, 'wood', 8)
    addPart(wreckStatic, new T.BoxGeometry(0.32, 0.26, 0.30), 0x3a4846, 0, 9.0, mz, 'metal')

    // Standing stays & sagging shroud ratlines
    for (const s of [-1, 1]) {
      // Exact layout stay line
      strut(wreckStatic, 0x3a322d, [0, 11, mz], [s * 3, 3, mz + 2], 0.035, 1, 'wood', 5)
      // Twin shroud lines from crow's nest to gunwale channel + 8 sagging ratline rungs
      const wChan = 3.4 - 0.032 * mz * mz
      const topA = [s * 0.25, 8.15, mz - 0.16]
      const topB = [s * 0.25, 8.15, mz + 0.42]
      const botA = [s * (wChan - 0.08), 3.75, mz - 0.55]
      const botB = [s * (wChan - 0.08), 3.75, mz + 0.72]
      strut(wreckStatic, 0x3e352f, topA, botA, 0.030, 1, 'wood', 5)
      strut(wreckStatic, 0x3e352f, topB, botB, 0.030, 1, 'wood', 5)
      for (let r = 1; r <= 7; r++) {
        const f = r / 8
        const ax = topA[0] + (botA[0] - topA[0]) * f
        const ay = topA[1] + (botA[1] - topA[1]) * f
        const az = topA[2] + (botA[2] - topA[2]) * f
        const bx = topB[0] + (botB[0] - topB[0]) * f
        const by = topB[1] + (botB[1] - topB[1]) * f
        const bz = topB[2] + (botB[2] - topB[2]) * f
        strut(wreckStatic, 0x453b33, [ax, ay, az], [bx, by - 0.04, bz], 0.016, 1, 'wood', 4)
      }
    }
  }

  // --- 7. Marine Encrustation (barnacles, small brain corals & tube sponges -> 'coral' tier) ---
  const encrustPalette = [0xb9b8a5, 0x6ea88f, 0xd88c66, 0x9b7ca8, 0xd8a852]
  for (let e = 0; e < 38; e++) {
    const kind = e % 3
    const side = e % 2 ? 1 : -1
    const ez = -7.2 + rng() * 14.8
    let ex, ey
    if (e < 26) {
      const [hx, hy] = wreckHullPoint(ez, 0.55 + rng() * 0.44, side)
      ex = hx + side * 0.06
      ey = hy
    } else if (e < 32) {
      // Deck rails & breach rims
      ex = side * (1.2 + rng() * 1.4)
      ey = 2.86 + (ez > 3.6 ? 1.05 : 0)
    } else {
      // Yardarms
      ex = (rng() - 0.5) * 6.4
      ey = 9.08
    }
    const col = encrustPalette[e % encrustPalette.length]
    if (kind === 0) {
      // Small grooved brain coral dome
      const dome = new T.SphereGeometry(0.18 + rng() * 0.14, 10, 7, 0, tau, 0, PI * 0.6)
      const p = dome.attributes.position
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i)
        const r = 1 + 0.09 * sin(vx * 24 + vz * 19) * cos(vy * 22)
        p.setXYZ(i, vx * r, vy * 0.78 * r, vz * r)
      }
      dome.computeVertexNormals()
      const m = addPart(wreckStatic, dome, col, ex, ey, e >= 32 ? (e % 2 ? -4 : 3) : ez, 'coral')
      m.rotation.z = -side * (e < 26 ? 0.9 : 0.1)
    } else if (kind === 1) {
      // Small tube sponge cluster
      const sz = e >= 32 ? (e % 2 ? -4 : 3) : ez
      for (let t = 0; t < 3; t++) {
        const tube = addPart(
          wreckStatic,
          new T.CylinderGeometry(0.055, 0.038, 0.26 + t * 0.08, 7),
          col,
          ex + (t - 1) * 0.07, ey + 0.10, sz + (t % 2) * 0.06,
          'coral'
        )
        tube.rotation.z = (t - 1) * 0.22
      }
    } else {
      // Calcareous barnacle cluster
      const bGeo = createBarnacleClusterGeo()
      const bm = addPart(wreckStatic, bGeo, 0xffffff, ex, ey, e >= 32 ? (e % 2 ? -4 : 3) : ez, 'coral')
      bm.scale.setScalar(1.35 + rng() * 0.75)
      bm.rotation.z = -side * (e < 26 ? 1.15 : 0.15)
    }
  }

  // Bake ALL static wreck parts into <= 3 multi-tier PBR draw calls (wood, metal, coral)
  bakeTiered(wreckStatic, 'wood')

  // --- 8. Swaying Tattered Cloth Sails (1 animated draw call, total wreck <= 4 draw calls!) ---
  const sailsGeo = buildTatteredSailsGeo()
  const sailsMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: PBR_TIERS.cloth.roughness,
    metalness: PBR_TIERS.cloth.metalness,
    side: T.DoubleSide,
    flatShading: false
  })
  sailsMat.customProgramCacheKey = () => 'wreck-tattered-sail-v1'
  sailsMat.onBeforeCompile = shader => {
    shader.uniforms.wreckTime = wreckTime
    shader.vertexShader = 'attribute float aHang;\nuniform float wreckTime;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float sailSwing = aHang * aHang;
        transformed.z += sailSwing * (0.48 * sin(wreckTime * 1.15 + position.x * 0.72 + position.z * 0.45) + 0.16 * cos(wreckTime * 2.10 - position.y * 1.30));
        transformed.x += aHang * 0.14 * cos(wreckTime * 0.90 + position.y * 1.10 + position.z * 0.50);
      `)
  }
  const sailsMesh = new T.Mesh(sailsGeo, sailsMat)
  sailsMesh.userData.pbrTier = 'cloth'
  sailsMesh.userData.wreckPart = 'tatteredSails'
  g.add(sailsMesh)

  g.userData.wreckRig = {
    staticGroup: wreckStatic,
    sailsMesh,
    hasQuarterdeck: true,
    hasShipsWheel: true,
    hasBowsprit: true
  }
  return g
}

export function trail(scene) {
  const mangroveTime = { value: 0 }
  const wreckTime = { value: 0 }

  const routes = biomes.map((zone, stage) => {
    const root = group(scene)

    // Register trail obstacles (mangrove roots, sunken wreck) using shared deterministic descriptors.
    registerTrailObstacles(stage)

    if (zone.terrain === 'wreck') {
      buildWreck(group(root), wreckTime)
    }

    if (zone.terrain === 'mangrove') {
      const shrubs = buildBanks(root)
      buildMangrove(root, mangroveTime, shrubs)
    }

    const { pearls: pearlPositions, finish } = getUnderwaterRoute(stage)
    const pearls = pearlPositions.map(position => {
      const pearl = mesh(root, new T.SphereGeometry(0.19, 28, 18), 0xffed91, position.x, position.y, position.z, false)
      const spark = glow(pearl, 0, 0, 0, 1.72, 0xffad26)
      return { pearl, spark }
    })

    // Pre-allocated output array per stage (zero per-frame slice/map allocations!).
    const outPoints = []
    return { root, pearls, finish, outPoints }
  })

  return (stage, step, active, t, scenic = false) => {
    mangroveTime.value = t
    wreckTime.value = t
    for (let i = 0; i < routes.length; i++) {
      routes[i].root.visible = i === stage && (active || scenic || biomes[i].terrain === 'mangrove')
    }
    const { pearls, finish, outPoints } = routes[stage]
    outPoints.length = 0
    for (let i = 0; i < pearls.length; i++) {
      const { pearl, spark } = pearls[i]
      const vis = !scenic && active && i >= step
      pearl.visible = vis
      if (i >= step) outPoints.push(pearl.position)
      const next = i === step
      pearl.scale.setScalar(next ? 1.38 + 0.08 * sin(t * 3.4) : 0.88)
      pearl.material.color.setHex(next ? 0xfff8d4 : 0xffc954)
      spark.material.opacity = next ? 1 : 0.56
    }
    outPoints.push(finish)
    return outPoints
  }
}

export const pearlCount = PEARL_COUNT
