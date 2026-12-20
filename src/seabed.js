import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from './rng.js'
import { ground, getSeabedLayout, registerSeabedObstacles } from './routes.js'
import { PBR_TIERS } from './craft.js'

export { ground }

const { sin, cos, PI, abs, max, min, pow, exp, tanh } = Math
const tau = PI * 2
const clamp = T.MathUtils.clamp
const smoothstep = T.MathUtils.smoothstep

const tmpPt = new T.Vector3()
const tmpNorm = new T.Vector3()
const tmpCol = new T.Color()

function field(g, geometry, count, place, matOpts = {}) {
  const mat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.87,
    metalness: 0.02,
    vertexColors: !!geometry.attributes.color,
    flatShading: false,
    ...matOpts
  })
  const set = new T.InstancedMesh(geometry, mat, count)
  g.add(set)
  const obj = new T.Object3D()
  const col = new T.Color()
  for (let i = 0; i < count; i++) {
    obj.position.set(0, 0, 0)
    obj.rotation.set(0, 0, 0)
    obj.scale.set(1, 1, 1)
    const color = place(obj, i)
    obj.updateMatrix()
    set.setMatrixAt(i, obj.matrix)
    col.setHex(color)
    set.setColorAt(i, col)
  }
  set.instanceMatrix.needsUpdate = true
  if (set.instanceColor) set.instanceColor.needsUpdate = true
  return set
}

function sculpt(geometry, fn) {
  const p = geometry.attributes.position
  const colors = []
  for (let i = 0; i < p.count; i++) {
    const [x, y, z, shade] = fn(p.getX(i), p.getY(i), p.getZ(i))
    p.setXYZ(i, x, y, z)
    colors.push(shade, shade, shade)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function ledge(seed) {
  return sculpt(new T.SphereGeometry(1, 42, 30), (x, y, z) => {
    const layer = 0.12 * sin(y * 18 + 1.7 * x + seed) + 0.08 * cos(z * 11 - 3 * x) + 0.044 * sin(x * 27 + y * 8 + z * 19)
    const bulge = 1 + layer + 0.13 * cos(seed + z * 4 + x * 7) + 0.14 * y
    return [x * bulge, y + 0.09 * sin(6 * x + z * 2) + 0.034 * sin(18 * z + 5 * x), z * bulge, 0.71 + 0.29 * y + layer]
  })
}

function lettuce() {
  return sculpt(new T.PlaneGeometry(1, 1, 54, 12), (u, v) => {
    const a = (u + 0.5) * tau, r = v + 0.52
    const flutes = sin(a * 9) + 0.53 * sin(17 * a) + 0.28 * cos(32 * a)
    const width = r * (1 + 0.09 * flutes)
    return [width * sin(a), r * r * (0.36 + 0.157 * flutes) + 0.035 * sin(r * 37), width * cos(a), 0.32 + r * 0.8 + 0.14 * cos(r * 48)]
  })
}

function sponge() {
  const profile = [[0.1, 0], [0.14, 0.52], [0.19, 0.85], [0.2, 0.98], [0.195, 1], [0.154, 1], [0.14, 0.96], [0.11, 0.74], [0.01, 0.64]]
  return sculpt(new T.LatheGeometry(profile.map(p => new T.Vector2(...p)), 30), (x, y, z) => {
    const r = 1 + 0.043 * cos(Math.atan2(z, x) * 13) + 0.028 * sin(y * 48)
    return [x * r + 0.26 * y * y, y + 0.045 * sin(12 * z) * y, z * r, 0.33 + 0.73 * y]
  })
}

function blade() {
  return sculpt(new T.PlaneGeometry(1, 1, 5, 38), (u, v) => {
    const y = v + 0.5, edge = sin(PI * y) ** 0.59
    return [0.076 * sin(y * 9) + u * edge * (0.112 + 0.025 * cos(y * 47)), y, 0.054 * cos(13 * y) + u * 0.04 * sin(y * 22), 0.25 + 0.7 * y + 0.25 * (1 - abs(u) * 2)]
  })
}

// ============================================================================
// Pillar 3A: Brain Coral Domes, Gorgonian Sea Fans & Swaying Sea Anemones
// ============================================================================

// Sculpted hemisphere with meandering labyrinthine gyri ridges & contrasting ridge/valley vertex colors.
function brainCoralGeo() {
  const geo = new T.SphereGeometry(1, 34, 20, 0, tau, 0, PI * 0.56)
  const p = geo.attributes.position
  const cols = new Float32Array(p.count * 3)
  const cValley = new T.Color(0x463d34)
  const cRidge = new T.Color(0xf6ecd8)

  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const wx = x * 6.4 + 1.18 * sin(z * 5.2 + y * 3.8)
    const wz = z * 6.4 + 1.18 * cos(x * 5.2 - y * 3.4)
    const gyri = sin(wx + sin(wz * 1.45)) * cos(wz - cos(wx * 1.35))
    const ridge = pow(0.5 + 0.5 * tanh(gyri * 2.5), 0.85)
    const disp = 1 + 0.088 * ridge + 0.028 * cos(x * 16 - z * 14)
    p.setXYZ(i, x * disp, y * 0.78 * disp, z * disp)

    const crown = 0.72 + 0.28 * clamp(y, 0, 1)
    tmpCol.copy(cValley).lerp(cRidge, ridge)
    cols[i * 3] = tmpCol.r * crown
    cols[i * 3 + 1] = tmpCol.g * crown
    cols[i * 3 + 2] = tmpCol.b * crown
  }
  geo.deleteAttribute('uv')
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  return geo
}

// Helper to append a tapered curved cylinder segment between 2 points with vertex colors.
function pushBranchSegment(pieces, a, b, r0, r1, colA, colB, segs = 5, extraAttr = null, g0 = 0, g1 = 0) {
  const dir = tmpNorm.subVectors(b, a)
  const len = max(1e-4, dir.length())
  dir.divideScalar(len)
  const cyl = new T.CylinderGeometry(r1, r0, len, segs, 1, false)
  const q = new T.Quaternion()
  if (abs(dir.y) > 0.999) q.setFromAxisAngle(new T.Vector3(1, 0, 0), dir.y < 0 ? PI : 0)
  else q.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
  cyl.applyQuaternion(q)
  cyl.translate((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5)
  const p = cyl.attributes.position
  const cols = new Float32Array(p.count * 3)
  const extras = extraAttr ? new Float32Array(p.count) : null
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i)
    const f = clamp(((px - a.x) * dir.x + (py - a.y) * dir.y + (pz - a.z) * dir.z) / len, 0, 1)
    tmpCol.copy(colA).lerp(colB, f)
    cols[i * 3] = tmpCol.r
    cols[i * 3 + 1] = tmpCol.g
    cols[i * 3 + 2] = tmpCol.b
    if (extras) extras[i] = g0 + (g1 - g0) * f
  }
  cyl.deleteAttribute('uv')
  cyl.setAttribute('color', new T.BufferAttribute(cols, 3))
  if (extras) cyl.setAttribute(extraAttr, new T.BufferAttribute(extras, 1))
  const nonIdx = cyl.toNonIndexed()
  cyl.dispose()
  pieces.push(nonIdx)
}

// Sculpted branching curved Gorgonian Sea Fan coral lattice.
function seaFanGeo() {
  const pieces = []
  const cBase = new T.Color(0x6b2839)
  const cMid = new T.Color(0xd2556b)
  const cTip = new T.Color(0xffb484)
  const fanCup = x => 0.16 * x * x

  // Holdfast & central stalk
  pushBranchSegment(pieces, new T.Vector3(0, 0, 0), new T.Vector3(0, 0.24, 0), 0.055, 0.036, cBase, cBase, 6)

  const tierNodes = [[new T.Vector3(0, 0.24, 0)]]
  const levels = 4
  const spreads = [0.36, 0.30, 0.24, 0.19]
  const rises = [0.28, 0.27, 0.24, 0.20]

  for (let lv = 0; lv < levels; lv++) {
    const parents = tierNodes[lv]
    const next = []
    const colA = tmpCol.copy(cBase).lerp(cMid, lv / levels).clone()
    const colB = tmpCol.copy(cMid).lerp(cTip, (lv + 1) / levels).clone()
    const r0 = 0.030 * pow(0.70, lv)
    const r1 = 0.022 * pow(0.70, lv)

    for (let pIdx = 0; pIdx < parents.length; pIdx++) {
      const p = parents[pIdx]
      const branches = lv === 0 ? [-1, 0, 1] : [-1, 1]
      for (let b = 0; b < branches.length; b++) {
        const s = branches[b]
        const drift = p.x * 0.18 + s * spreads[lv] * (0.86 + 0.14 * sin(pIdx * 2.1 + b))
        const nx = clamp(p.x + drift, -0.78, 0.78)
        const ny = p.y + rises[lv] * (0.88 + 0.16 * cos(nx * 3.1))
        const nz = fanCup(nx) + 0.03 * sin(ny * 7 + pIdx)
        const child = new T.Vector3(nx, ny, nz)
        pushBranchSegment(pieces, p, child, r0, r1, colA, colB, 5)
        next.push(child)
      }
    }

    // Fine anastomosing cross-vein lattice filaments linking neighboring nodes
    next.sort((u, v) => u.x - v.x)
    for (let k = 0; k < next.length - 1; k++) {
      if (next[k].distanceTo(next[k + 1]) < 0.34) {
        pushBranchSegment(pieces, next[k], next[k + 1], r1 * 0.58, r1 * 0.58, colB, colB, 4)
      }
    }
    tierNodes.push(next)
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// Sculpted bulbous fleshy Sea Anemone with pedal column + 26 curved radially fanning glowing-tip tentacles.
function anemoneGeo() {
  const pieces = []
  const cColBase = new T.Color(0x6e2a38)
  const cColTop = new T.Color(0xc95f66)
  const cTentBase = new T.Color(0xe68892)
  const cTentTip = new T.Color(0xffe8c6)

  // Bulbous fleshy pedal column
  const colProfile = [
    new T.Vector2(0.30, 0),
    new T.Vector2(0.34, 0.07),
    new T.Vector2(0.24, 0.22),
    new T.Vector2(0.28, 0.36),
    new T.Vector2(0.32, 0.44),
    new T.Vector2(0.22, 0.45),
    new T.Vector2(0.02, 0.40)
  ]
  const column = new T.LatheGeometry(colProfile, 16)
  const cp = column.attributes.position
  const cCols = new Float32Array(cp.count * 3)
  const cGlow = new Float32Array(cp.count)
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i)
    const a = Math.atan2(z, x)
    const rib = 1 + 0.05 * cos(a * 12) * sin(clamp(y / 0.45, 0, 1) * PI)
    cp.setXYZ(i, x * rib, y, z * rib)
    tmpCol.copy(cColBase).lerp(cColTop, clamp(y / 0.45, 0, 1))
    cCols[i * 3] = tmpCol.r
    cCols[i * 3 + 1] = tmpCol.g
    cCols[i * 3 + 2] = tmpCol.b
    cGlow[i] = 0
  }
  column.computeVertexNormals()
  column.deleteAttribute('uv')
  column.setAttribute('color', new T.BufferAttribute(cCols, 3))
  column.setAttribute('aGlow', new T.BufferAttribute(cGlow, 1))
  pieces.push(column.toNonIndexed())
  column.dispose()

  // 26 curved radially fanning tentacles (14 outer + 12 inner) with bulbous pastel glowing tips
  const rings = [
    { count: 14, baseR: 0.26, reach: 0.42, height: 0.56, yBase: 0.42, phase: 0 },
    { count: 12, baseR: 0.14, reach: 0.24, height: 0.68, yBase: 0.43, phase: 0.26 }
  ]

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx]
    for (let t = 0; t < ring.count; t++) {
      const ang = (t / ring.count) * tau + ring.phase
      const ca = cos(ang), sa = sin(ang)
      const hVar = 0.88 + 0.24 * sin(t * 3.7 + rIdx)
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(ca * ring.baseR, ring.yBase, sa * ring.baseR),
        new T.Vector3(ca * (ring.baseR + ring.reach * 0.45), ring.yBase + ring.height * 0.52 * hVar, sa * (ring.baseR + ring.reach * 0.45)),
        new T.Vector3(ca * (ring.baseR + ring.reach * 0.88), ring.yBase + ring.height * 0.86 * hVar, sa * (ring.baseR + ring.reach * 0.88)),
        new T.Vector3(ca * (ring.baseR + ring.reach * 1.02), ring.yBase + ring.height * 1.02 * hVar, sa * (ring.baseR + ring.reach * 1.02))
      ])
      const tube = new T.TubeGeometry(curve, 7, 1, 5, false)
      const tp = tube.attributes.position
      const tCols = new Float32Array(tp.count * 3)
      const tGlow = new Float32Array(tp.count)
      const stride = 6
      for (let i = 0; i <= 7; i++) {
        const u = i / 7
        curve.getPointAt(u, tmpPt)
        // Slight bulbous tip swell near u = 0.92, closed tip at u = 1.0
        const r = u === 1 ? 0.005 : (0.036 * (1 - 0.52 * u) + 0.018 * exp(-((u - 0.88) * (u - 0.88)) * 55))
        tmpCol.copy(cTentBase).lerp(cTentTip, smoothstep(u, 0.45, 1.0))
        for (let j = 0; j <= 5; j++) {
          const idx = i * stride + j
          tmpNorm.fromBufferAttribute(tp, idx).sub(tmpPt).multiplyScalar(r).add(tmpPt)
          tp.setXYZ(idx, tmpNorm.x, tmpNorm.y, tmpNorm.z)
          tCols[idx * 3] = tmpCol.r
          tCols[idx * 3 + 1] = tmpCol.g
          tCols[idx * 3 + 2] = tmpCol.b
          tGlow[idx] = u
        }
      }
      tube.computeVertexNormals()
      tube.deleteAttribute('uv')
      tube.setAttribute('color', new T.BufferAttribute(tCols, 3))
      tube.setAttribute('aGlow', new T.BufferAttribute(tGlow, 1))
      pieces.push(tube.toNonIndexed())
      tube.dispose()
    }
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// ============================================================================
// Pillar 3B: Giant Kelp with Holdfasts, Winding Stipes & Golden Gas Bladders
// ============================================================================

function giantKelpGeo() {
  const pieces = []
  const cHoldfast = new T.Color(0x28432b)
  const cStipe = new T.Color(0x3a6b3d)
  const cFrondBase = new T.Color(0x2e7544)
  const cFrondTip = new T.Color(0x74b84b)
  const cBladderA = new T.Color(0xdca432)
  const cBladderB = new T.Color(0xf8d45c)

  // 1. Rooted conical holdfast + 6 grasping haptera root tendrils (y = 0..0.07)
  const holdCone = new T.ConeGeometry(0.068, 0.065, 8)
  holdCone.translate(0, 0.032, 0)
  const hp = holdCone.attributes.position
  const hCols = new Float32Array(hp.count * 3)
  for (let i = 0; i < hp.count; i++) {
    hCols[i * 3] = cHoldfast.r
    hCols[i * 3 + 1] = cHoldfast.g
    hCols[i * 3 + 2] = cHoldfast.b
  }
  holdCone.deleteAttribute('uv')
  holdCone.setAttribute('color', new T.BufferAttribute(hCols, 3))
  pieces.push(holdCone.toNonIndexed())
  holdCone.dispose()

  for (let h = 0; h < 6; h++) {
    const a = (h / 6) * tau + 0.22
    pushBranchSegment(
      pieces,
      new T.Vector3(cos(a) * 0.025, 0.042, sin(a) * 0.025),
      new T.Vector3(cos(a) * 0.095, 0.002, sin(a) * 0.095),
      0.014, 0.006, cHoldfast, cHoldfast, 4
    )
  }

  // 2. Winding cylindrical stipe rising from holdfast (y = 0.02 -> 1.00)
  const stipePts = []
  for (let s = 0; s <= 10; s++) {
    const u = s / 10
    stipePts.push(new T.Vector3(0.032 * sin(u * PI * 2.4), 0.02 + u * 0.98, 0.026 * cos(u * PI * 2.1) - 0.026))
  }
  const stipeCurve = new T.CatmullRomCurve3(stipePts)
  const stipe = new T.TubeGeometry(stipeCurve, 22, 1, 6, false)
  const sp = stipe.attributes.position
  const sCols = new Float32Array(sp.count * 3)
  const sStride = 7
  for (let i = 0; i <= 22; i++) {
    const u = i / 22
    stipeCurve.getPointAt(u, tmpPt)
    const r = 0.017 * (1 - 0.48 * u)
    tmpCol.copy(cHoldfast).lerp(cStipe, smoothstep(u, 0.0, 0.25))
    for (let j = 0; j <= 6; j++) {
      const idx = i * sStride + j
      tmpNorm.fromBufferAttribute(sp, idx).sub(tmpPt).multiplyScalar(r).add(tmpPt)
      sp.setXYZ(idx, tmpNorm.x, tmpNorm.y, tmpNorm.z)
      sCols[idx * 3] = tmpCol.r
      sCols[idx * 3 + 1] = tmpCol.g
      sCols[idx * 3 + 2] = tmpCol.b
    }
  }
  stipe.computeVertexNormals()
  stipe.deleteAttribute('uv')
  stipe.setAttribute('color', new T.BufferAttribute(sCols, 3))
  pieces.push(stipe.toNonIndexed())
  stipe.dispose()

  // 3. 9 alternating ruffled lateral kelp fronds + buoyant golden-amber gas bladders (pneumatocysts)
  const frondCount = 9
  for (let f = 0; f < frondCount; f++) {
    const u = 0.14 + (f / (frondCount - 1)) * 0.80
    stipeCurve.getPointAt(u, tmpPt)
    const az = f * 2.399 // golden-angle phyllotaxis around stipe
    const ca = cos(az), sa = sin(az)

    // Buoyant golden-amber pneumatocyst gas bladder at every frond junction!
    const bRad = 0.0065 + 0.002 * sin(u * PI)
    const bulbOffset = 0.017 * (1 - 0.48 * u) + 0.85 * bRad
    const bladder = new T.SphereGeometry(bRad, 10, 7)
    bladder.scale(1.28, 0.53, 0.81)
    bladder.rotateY(-az)
    bladder.translate(tmpPt.x + ca * bulbOffset, tmpPt.y + 0.002, tmpPt.z + sa * bulbOffset)
    const bp = bladder.attributes.position
    const bCols = new Float32Array(bp.count * 3)
    for (let i = 0; i < bp.count; i++) {
      const shade = 0.5 + 0.5 * clamp((bp.getY(i) - tmpPt.y - 0.002) / (0.53 * bRad), -1, 1)
      tmpCol.copy(cBladderA).lerp(cBladderB, shade)
      bCols[i * 3] = tmpCol.r
      bCols[i * 3 + 1] = tmpCol.g
      bCols[i * 3 + 2] = tmpCol.b
    }
    bladder.deleteAttribute('uv')
    bladder.setAttribute('color', new T.BufferAttribute(bCols, 3))
    pieces.push(bladder.toNonIndexed())
    bladder.dispose()

    // Ruffled lateral kelp frond emerging from the gas bladder
    const Nu = 8, Nv = 2
    const fStride = Nv + 1
    const fLen = 0.22 + 0.12 * sin(u * PI)
    const fMaxW = 0.044 + 0.016 * sin(u * PI)
    const fPos = [], fCols = [], fIdx = []
    const ox = tmpPt.x + ca * (bulbOffset + bRad)
    const oy = tmpPt.y + 0.002
    const oz = tmpPt.z + sa * (bulbOffset + bRad)
    // Tangent perpendicular to radial direction
    const pxDir = -sa, pzDir = ca

    for (let iu = 0; iu <= Nu; iu++) {
      const t = iu / Nu
      const wEnv = pow(sin(t * PI), 0.65)
      const dist = t * fLen
      // Frond arches upward slightly with buoyancy, then trails gracefully
      const liftY = 0.048 * sin(t * PI * 0.85) - 0.025 * t * t
      for (let iv = 0; iv <= Nv; iv++) {
        const w = (iv / Nv) * 2 - 1 // -1..+1
        const ruffle = 0.014 * sin(t * 20 + f * 1.9 + w * 1.4) * abs(w)
        const lat = w * fMaxW * wEnv
        const vx = ox + ca * dist + pxDir * lat
        const vy = oy + liftY + ruffle
        const vz = oz + sa * dist + pzDir * lat
        fPos.push(vx, vy, vz)
        tmpCol.copy(cFrondBase).lerp(cFrondTip, smoothstep(t, 0.15, 0.95) * 0.85 + 0.15 * u)
        const midRib = 0.88 + 0.16 * (1 - abs(w))
        fCols.push(tmpCol.r * midRib, tmpCol.g * midRib, tmpCol.b * midRib)
      }
    }
    for (let iu = 0; iu < Nu; iu++) {
      for (let iv = 0; iv < Nv; iv++) {
        const a = iu * fStride + iv
        const b = a + 1
        const c = a + fStride + 1
        const d = a + fStride
        fIdx.push(a, d, c, a, c, b)
      }
    }
    const frond = new T.BufferGeometry()
    frond.setAttribute('position', new T.Float32BufferAttribute(fPos, 3))
    frond.setAttribute('color', new T.Float32BufferAttribute(fCols, 3))
    frond.setIndex(fIdx)
    frond.computeVertexNormals()
    pieces.push(frond.toNonIndexed())
    frond.dispose()
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// ============================================================================
// Pillar 3C: Abyssal Hydrothermal Chimneys & Bioluminescent Crystal Vents
// ============================================================================

// Craggy dark terraced basalt smoker cone with glowing mineral/thermal crater rim.
function hydrothermalVentGeo() {
  const profile = [
    new T.Vector2(1.05, 0.0),
    new T.Vector2(0.92, 0.18),
    new T.Vector2(0.76, 0.34),
    new T.Vector2(0.80, 0.42), // mineral terrace shelf
    new T.Vector2(0.62, 0.58),
    new T.Vector2(0.65, 0.66), // upper mineral flange
    new T.Vector2(0.46, 0.86),
    new T.Vector2(0.38, 1.00), // crater lip
    new T.Vector2(0.28, 1.01),
    new T.Vector2(0.22, 0.78), // recessed crater throat
    new T.Vector2(0.02, 0.72)
  ]
  const geo = new T.LatheGeometry(profile, 18)
  const p = geo.attributes.position
  const cols = new Float32Array(p.count * 3)
  const heat = new Float32Array(p.count)
  const cBasalt = new T.Color(0x1b1e2b)
  const cMineral = new T.Color(0x40363b)
  const cEmber = new T.Color(0xff8e36)

  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const a = Math.atan2(z, x)
    const r0 = Math.hypot(x, z)
    const flute = 1 + 0.12 * sin(a * 7 + y * 5.2) + 0.07 * cos(a * 13 - y * 9.5)
    p.setXYZ(i, x * flute, y + 0.03 * sin(a * 5 + y * 8) * (1 - smoothstep(y, 0.85, 1.0)), z * flute)

    const isCrater = (r0 < 0.36 && y > 0.70) ? 1 : 0
    const rimHeat = smoothstep(y, 0.82, 1.0) * (0.45 + 0.55 * isCrater)
    heat[i] = clamp(max(rimHeat, isCrater * 0.95), 0, 1)

    const shelf = 0.5 + 0.5 * sin(y * 19 + a * 3)
    tmpCol.copy(cBasalt).lerp(cMineral, shelf * 0.65)
    tmpCol.lerp(cEmber, heat[i] * 0.88)
    cols[i * 3] = tmpCol.r
    cols[i * 3 + 1] = tmpCol.g
    cols[i * 3 + 2] = tmpCol.b
  }
  geo.computeVertexNormals()
  geo.deleteAttribute('uv')
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  geo.setAttribute('aHeat', new T.BufferAttribute(heat, 1))
  return geo
}

// Radiating cluster of 6 hexagonal pointed bioluminescent quartz/amethyst spires.
function crystalClusterGeo() {
  const pieces = []
  const cBase = new T.Color(0x3a2a75)
  const cMid = new T.Color(0x7c6ae8)
  const cTip = new T.Color(0xd8f6ff)

  const spires = [
    { h: 1.05, r: 0.16, tiltX: 0.05, tiltZ: -0.04, ox: 0, oz: 0 },
    { h: 0.82, r: 0.13, tiltX: 0.36, tiltZ: 0.18, ox: 0.12, oz: 0.08 },
    { h: 0.74, r: 0.12, tiltX: -0.32, tiltZ: 0.28, ox: -0.11, oz: 0.09 },
    { h: 0.68, r: 0.11, tiltX: 0.16, tiltZ: -0.42, ox: 0.05, oz: -0.14 },
    { h: 0.62, r: 0.10, tiltX: -0.38, tiltZ: -0.26, ox: -0.13, oz: -0.08 },
    { h: 0.50, r: 0.09, tiltX: 0.48, tiltZ: -0.08, ox: 0.16, oz: -0.04 }
  ]

  for (let s = 0; s < spires.length; s++) {
    const sp = spires[s]
    const shaftH = sp.h * 0.76
    const profile = [
      new T.Vector2(sp.r * 1.05, 0),
      new T.Vector2(sp.r * 0.94, shaftH),
      new T.Vector2(0.004, sp.h)
    ]
    const spire = new T.LatheGeometry(profile, 6)
    spire.rotateY(s * 0.52)
    spire.rotateX(sp.tiltX)
    spire.rotateZ(sp.tiltZ)
    spire.translate(sp.ox, 0, sp.oz)
    spire.computeVertexNormals()
    const p = spire.attributes.position
    const cols = new Float32Array(p.count * 3)
    const glowAttr = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      const f = clamp(p.getY(i) / sp.h, 0, 1)
      tmpCol.copy(cBase).lerp(cMid, smoothstep(f, 0.05, 0.62))
      tmpCol.lerp(cTip, smoothstep(f, 0.55, 1.0))
      cols[i * 3] = tmpCol.r
      cols[i * 3 + 1] = tmpCol.g
      cols[i * 3 + 2] = tmpCol.b
      glowAttr[i] = f
    }
    spire.deleteAttribute('uv')
    spire.setAttribute('color', new T.BufferAttribute(cols, 3))
    spire.setAttribute('aCrystalGlow', new T.BufferAttribute(glowAttr, 1))
    pieces.push(spire.toNonIndexed())
    spire.dispose()
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// Shift on whole sample boundaries. Retain overlapping rows verbatim and
// evaluate only newly exposed strips so the dunes and caustics stay still.
export function sandPatch() {
  const segments = 384, side = segments + 1, pitch = 7 / 16
  const geometry = new T.PlaneGeometry(segments * pitch, segments * pitch, segments, segments)
  const p = geometry.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3)
  geometry.setAttribute('color', colors)
  let left = Infinity, top = Infinity
  function follow({ x, z }) {
    const x0 = 32 * Math.round(x / (32 * pitch)) - segments / 2
    const z0 = 32 * Math.round(z / (32 * pitch)) - segments / 2
    if (x0 === left && z0 === top) return
    const dx = x0 - left, dz = z0 - top
    const start = Math.max(0, -dx), end = Math.min(side, side - dx)
    for (let i = 0; i < side; i++) {
      // Read each source row before any destination overwrites it.
      const row = dz < 0 ? segments - i : i
      const keep = row + dz >= 0 && row + dz < side && end > start
      if (keep) {
        const dst = (row * side + start) * 3
        const src = dst + (dz * side + dx) * 3
        const limit = src + (end - start) * 3
        p.array.copyWithin(dst, src, limit)
        colors.array.copyWithin(dst, src, limit)
      }
      const wz = (z0 + row) * pitch
      for (let j = 0; j < side; j++) {
        if (keep && j >= start && j < end) continue
        const wx = (x0 + j) * pitch, k = row * side + j
        const ripple = sin(wx * 6 + 2 * sin(wz * 0.9) + 0.7 * sin(2 * wx + wz))
        const shade = 0.74 + 0.09 * ripple + 0.13 * sin(wz * 0.72 + wx * 0.26)
        p.setXYZ(k, wx, ground(wx, wz) + 0.046 * ripple, wz)
        colors.setXYZ(k, shade, shade, shade)
      }
    }
    left = x0
    top = z0
    p.needsUpdate = colors.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
  }
  follow({ x: 0, z: 0 })
  return { geometry, follow }
}

export function seabed(bed) {
  const rng = seeded('seabed-flora-v2')
  const { geometry: sand, follow } = sandPatch()
  const floor = new T.Mesh(sand, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))
  bed.add(floor)
  const flow = { value: 0 }
  floor.material.customProgramCacheKey = () => 'seabed-caustics-v1'
  floor.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'varying vec3 reefPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nreefPoint=position;')
    shader.fragmentShader = 'varying vec3 reefPoint;uniform float flow;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 q=reefPoint.xz;
      float bands=sin(q.x*2.1+sin(q.y*2.+flow))+sin(q.y*2.6+cos(q.x+flow*.71))+sin(q.x*1.3+q.y*1.2+flow);
      diffuseColor.rgb*=.76+.17*sin(q.x*.5+flow*.4)+.07*bands;
      diffuseColor.rgb+=vec3(.032,.102,.096)*pow(1.-min(abs(bands)*.73,1.),5.);
    `)
  }

  const garden = new T.Group(), canyon = new T.Group(), kelp = new T.Group(), grass = new T.Group()
  bed.add(garden, canyon, kelp, grass)

  // Use deterministic shared seabed rock & cliff layout and register exact matching obstacles.
  const layout = getSeabedLayout()
  registerSeabedObstacles()

  for (let variant = 0; variant < 3; variant++) {
    const stone = ledge(variant * 2.3)
    const variantRocks = layout.rocks.filter(r => r.variant === variant)
    field(bed, stone, variantRocks.length, (o, i) => {
      const r = variantRocks[i]
      o.position.set(r.x, r.y, r.z)
      o.rotation.y = r.rotY
      o.scale.set(r.sx, r.sy, r.sz)
      return [0x356369, 0x2a535b, 0x4c7a77][variant]
    }, { roughness: PBR_TIERS.stone.roughness, metalness: PBR_TIERS.stone.metalness })

    const variantCliffs = layout.cliffs.filter(c => c.variant === variant)
    field(canyon, stone, variantCliffs.length, (o, i) => {
      const c = variantCliffs[i]
      o.position.set(c.x, 0, c.z)
      o.scale.set(c.sx, c.sy, c.sz)
      return 0x46477d
    }, { roughness: PBR_TIERS.stone.roughness, metalness: PBR_TIERS.stone.metalness })
  }

  // --- Ch.I Coral Garden Flora: Plate Corals, Tube Sponges, Brain Corals, Sea Fans & Sea Anemones ---
  const coralMatOpts = { roughness: PBR_TIERS.coral.roughness, metalness: PBR_TIERS.coral.metalness }

  const plate = lettuce(), tube = sponge()
  field(garden, plate, 300, (o, i) => {
    const k = Math.floor(i / 6), a = i * 2.399
    const x = (k % 2 ? 1 : -1) * (3.4 + 5 * (1 + sin(k * 74))), z = -12 - k * 0.59
    o.position.set(x + 0.35 * cos(a), ground(x, z) + 0.12 + (i % 6) * 0.18, z + 0.35 * sin(a))
    o.rotation.set(0.23 * sin(a), a, 0.26 * cos(a))
    o.scale.setScalar(0.48 + rng() * 0.68)
    return [0xff8162, 0xffbb54, 0x88cdbb, 0xef86af][k % 4]
  }, coralMatOpts)

  field(garden, tube, 230, (o, i) => {
    const k = Math.floor(i / 7), x = sin(k * 4.6) * 10, z = -12 - k * 0.96
    o.position.set(x + rng() * 0.6, ground(x, z) - 0.13, z + rng() * 0.6)
    o.rotation.y = rng() * tau
    o.scale.setScalar(0.53 + rng() * 1.19)
    return k % 2 ? 0xffaf35 : 0xdb6493
  }, coralMatOpts)

  const m3Rng = seeded('seabed-m3-ecosystem-v1')

  // Brain Coral Domes (~80 instances seated on ground(x, z), clear of Ch.I Relic Sanctuary (6, -37))
  const brainGeo = brainCoralGeo()
  const brainCorals = field(garden, brainGeo, 80, (o, i) => {
    let x = (i % 2 ? 1 : -1) * (3.2 + m3Rng() * 15.5)
    let z = -11 - m3Rng() * 34
    if (Math.hypot(x - 6, z + 37) < 6.8) x = -abs(x) - 3.5
    o.position.set(x, ground(x, z) - 0.08, z)
    o.rotation.y = m3Rng() * tau
    const s = 0.52 + m3Rng() * 0.88
    o.scale.set(s * (0.9 + m3Rng() * 0.25), s * (0.78 + m3Rng() * 0.34), s)
    return [0xebb668, 0xdc8862, 0x7cbda0, 0xe39c7c][i % 4]
  }, coralMatOpts)
  brainCorals.userData.pbrTier = 'coral'
  brainCorals.userData.seabedKind = 'brainCoral'

  // Gorgonian Sea Fans (~65 instances with gentle current sway)
  const fanGeo = seaFanGeo()
  const seaFans = field(garden, fanGeo, 65, (o, i) => {
    let x = (i % 2 ? 1 : -1) * (3.5 + m3Rng() * 16.5)
    let z = -12 - m3Rng() * 33
    if (Math.hypot(x - 6, z + 37) < 6.8) x = -abs(x) - 3.0
    o.position.set(x, ground(x, z) - 0.06, z)
    o.rotation.y = m3Rng() * tau
    const s = 0.72 + m3Rng() * 0.95
    o.scale.setScalar(s)
    return [0xff6b7a, 0xff9a52, 0xe060a8, 0xf2b554][i % 4]
  }, coralMatOpts)
  seaFans.userData.pbrTier = 'coral'
  seaFans.userData.seabedKind = 'seaFan'
  seaFans.material.customProgramCacheKey = () => 'seafan-sway-v1'
  seaFans.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'uniform float flow;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float fanPhase = instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.38;
      transformed.z += 0.095 * position.y * position.y * sin(flow * 1.25 + position.x * 1.9 + fanPhase);
    `)
  }

  // Swaying Sea Anemones (~65 instances with bulbous column + 26 swaying pastel-glow tentacles)
  const anemGeo = anemoneGeo()
  const anemones = field(garden, anemGeo, 65, (o, i) => {
    let x = (i % 2 ? 1 : -1) * (2.8 + m3Rng() * 14.5)
    let z = -11 - m3Rng() * 32
    if (Math.hypot(x - 6, z + 37) < 6.8) x = -abs(x) - 2.5
    o.position.set(x, ground(x, z) - 0.05, z)
    o.rotation.y = m3Rng() * tau
    const s = 0.62 + m3Rng() * 0.76
    o.scale.setScalar(s)
    return [0xff84a8, 0xffb268, 0x8ef0d2, 0xd79cff][i % 4]
  }, { roughness: 0.44, metalness: 0.03 })
  anemones.userData.pbrTier = 'coral'
  anemones.userData.seabedKind = 'anemone'
  anemones.material.customProgramCacheKey = () => 'anemone-sway-v1'
  anemones.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'attribute float aGlow;\nuniform float flow;\nvarying float vAnemGlow;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vAnemGlow = aGlow;
        float anemPhase = instanceMatrix[3].x * 0.61 + instanceMatrix[3].z * 0.49;
        float swayAmp = aGlow * aGlow * 0.135;
        transformed.x += swayAmp * sin(flow * 2.1 + position.z * 3.8 + anemPhase);
        transformed.z += swayAmp * cos(flow * 1.85 + position.x * 3.8 + anemPhase * 1.2);
      `)
    shader.fragmentShader = 'varying float vAnemGlow;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float tipMask = smoothstep(0.50, 1.0, vAnemGlow);
        totalEmissiveRadiance += diffuseColor.rgb * (0.14 + 0.58 * tipMask);
      `)
  }

  // --- Ch.II Giant Kelp Forest (sculpted holdfasts, winding stipes, ruffled fronds & golden gas bladders) ---
  const kelpGeo = giantKelpGeo()
  const kelpSet = field(kelp, kelpGeo, 236, (o, i) => {
    let x = (i % 2 ? 1 : -1) * (5.6 + m3Rng() * 15.8)
    let z = m3Rng() * 48 - 47
    if (Math.hypot(x + 8, z + 38) < 6.8) x = abs(x) + 4.0
    o.position.set(x, ground(x, z) - 0.12, z)
    o.rotation.y = m3Rng() * tau
    const h = 5.5 + m3Rng() * 9.5
    o.scale.set(h * 0.58, h, h * 0.58)
    return [0x8ee2a8, 0xa8e07e, 0x7fd4be][i % 3]
  }, { roughness: PBR_TIERS.foliage.roughness, metalness: PBR_TIERS.foliage.metalness, side: T.DoubleSide })
  kelpSet.userData.pbrTier = 'foliage'
  kelpSet.userData.seabedKind = 'giantKelp'
  kelpSet.material.customProgramCacheKey = () => 'giant-kelp-sway-v1'
  kelpSet.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'uniform float flow;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float kh2 = position.y * position.y;
      float kPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.43;
      transformed.x += 0.11 * kh2 * sin(flow * 1.1 + position.y * 3.6 + kPhase);
      transformed.z += 0.08 * kh2 * cos(flow * 0.85 + position.y * 2.9 + kPhase * 1.25);
    `)
  }

  // --- Seagrass Meadow (shared across garden, kelp & mangrove) ---
  const leaf = blade()
  const grassSet = field(grass, leaf, 1250, (o, i) => {
    const x = (i % 2 ? 1 : -1) * (1.75 + rng() * 15), z = rng() * 49 - 48
    o.position.set(x, ground(x, z) - 0.1, z)
    o.rotation.y = rng() * tau
    const h = 0.37 + rng() * 1.12
    o.scale.set(h * 0.67, h, h * 0.7)
    return [0x1e9776, 0x79b854, 0x39998a][i % 3]
  })
  grassSet.material.customProgramCacheKey = () => 'seagrass-sway-v1'
  grassSet.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'uniform float flow;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      transformed.x+=.061*position.y*position.y*sin(flow+position.y*4.+instanceMatrix[3].z);
    `)
  }

  // --- Ch.V Abyssal Canyon Hydrothermal Chimneys & Bioluminescent Crystal Clusters ---
  // Safely placed flanking canyon walls (|x| in [9.5, 21.5], clear of Ch.V pearl routes & RELIC_DEFS[4] = (-2, -41)).
  const ventGeo = hydrothermalVentGeo()
  const vents = field(canyon, ventGeo, 24, (o, i) => {
    const side = i % 2 ? 1 : -1
    const x = side * (9.8 + m3Rng() * 10.8)
    const z = -11 - (i / 24) * 33 + (m3Rng() - 0.5) * 2.4
    o.position.set(x, ground(x, z) - 0.25, z)
    o.rotation.y = m3Rng() * tau
    const rSc = 1.15 + m3Rng() * 1.15
    const hSc = 2.6 + m3Rng() * 3.8
    o.scale.set(rSc, hSc, rSc)
    return 0xffffff
  }, { roughness: PBR_TIERS.stone.roughness, metalness: PBR_TIERS.stone.metalness })
  vents.userData.pbrTier = 'stone'
  vents.userData.seabedKind = 'hydrothermalVent'
  vents.material.customProgramCacheKey = () => 'abyssal-vent-v1'
  vents.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'attribute float aHeat;\nvarying float vVentHeat;\nvarying float vVentPhase;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vVentHeat = aHeat;
        vVentPhase = instanceMatrix[3].x * 0.53 + instanceMatrix[3].z * 0.41;
      `)
    shader.fragmentShader = 'uniform float flow;\nvarying float vVentHeat;\nvarying float vVentPhase;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float pulse = 0.72 + 0.28 * sin(flow * 3.4 + vVentPhase);
        totalEmissiveRadiance += vec3(1.18, 0.44, 0.12) * vVentHeat * pulse;
      `)
  }

  const crystalGeo = crystalClusterGeo()
  const crystals = field(canyon, crystalGeo, 48, (o, i) => {
    const side = i % 2 ? 1 : -1
    const x = side * (9.2 + m3Rng() * 12.2)
    const z = -10 - m3Rng() * 35
    o.position.set(x, ground(x, z) - 0.12, z)
    o.rotation.y = m3Rng() * tau
    const sc = 1.1 + m3Rng() * 1.9
    o.scale.set(sc, sc * (0.95 + m3Rng() * 0.65), sc)
    return [0xc8b2ff, 0x8ef2ff, 0xdba6ff, 0x9cd6ff][i % 4]
  }, { roughness: PBR_TIERS.crystal.roughness, metalness: PBR_TIERS.crystal.metalness })
  crystals.userData.pbrTier = 'crystal'
  crystals.userData.seabedKind = 'abyssalCrystal'
  crystals.material.customProgramCacheKey = () => 'abyssal-crystal-v1'
  crystals.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'attribute float aCrystalGlow;\nvarying float vCrystalGlow;\nvarying float vCrystalPhase;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vCrystalGlow = aCrystalGlow;
        vCrystalPhase = instanceMatrix[3].x * 0.47 + instanceMatrix[3].z * 0.63;
      `)
    shader.fragmentShader = 'uniform float flow;\nvarying float vCrystalGlow;\nvarying float vCrystalPhase;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float cPulse = 0.76 + 0.24 * sin(flow * 2.4 + vCrystalPhase);
        totalEmissiveRadiance += diffuseColor.rgb * (0.32 + 0.68 * smoothstep(0.20, 1.0, vCrystalGlow)) * cPulse;
      `)
  }

  bed.userData.seabedRig = {
    floor,
    garden,
    canyon,
    kelp,
    grass,
    brainCorals,
    seaFans,
    anemones,
    kelpSet,
    grassSet,
    vents,
    crystals
  }

  const sandColors = { garden: 0x8cbba2, kelp: 0x539784, mangrove: 0x938565, wreck: 0x537e98, canyon: 0x273960 }
  return (t, zone, observer) => {
    if (observer) follow(observer)
    flow.value = t * 0.39
    floor.material.color.setHex(sandColors[zone.terrain])
    kelp.visible = zone.terrain === 'kelp'
    canyon.visible = zone.terrain === 'canyon'
    garden.visible = zone.terrain === 'garden'
    grass.visible = garden.visible || kelp.visible || zone.terrain === 'mangrove'
  }
}
