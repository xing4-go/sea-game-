import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const PBR_TIERS = {
  metal:    { roughness: 0.24, metalness: 0.86 },
  enamel:   { roughness: 0.30, metalness: 0.16 },
  neoprene: { roughness: 0.50, metalness: 0.06 },
  wood:     { roughness: 0.65, metalness: 0.05 },
  cloth:    { roughness: 0.78, metalness: 0.03 },
  skin:     { roughness: 0.42, metalness: 0.06 },
  keratin:  { roughness: 0.34, metalness: 0.08 },
  scales:   { roughness: 0.26, metalness: 0.22 },
  bark:     { roughness: 0.84, metalness: 0.02 },
  foliage:  { roughness: 0.60, metalness: 0.02 },
  stone:    { roughness: 0.82, metalness: 0.04 },
  coral:    { roughness: 0.48, metalness: 0.04 },
  crystal:  { roughness: 0.18, metalness: 0.14 }
}

const UP = new T.Vector3(0, 1, 0)
const tmpStart = new T.Vector3()
const tmpEnd = new T.Vector3()
const tmpDir = new T.Vector3()

export function setTier(obj, tier) {
  obj.userData.pbrTier = tier
  return obj
}

export function addPart(parent, geo, color, x = 0, y = 0, z = 0, tier = 'enamel') {
  const mat = new T.MeshStandardMaterial({ color, flatShading: false })
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.userData.pbrTier = tier
  parent.add(m)
  return m
}

export function addUnlit(parent, geo, color, x = 0, y = 0, z = 0, noBake = false) {
  const mat = new T.MeshBasicMaterial({ color })
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  if (noBake) m.userData.noBake = true
  parent.add(m)
  return m
}

export function oval(parent, color, x, y, z, rx, ry, rz, tier = 'enamel', wSegs = 20, hSegs = 14) {
  const part = addPart(parent, new T.SphereGeometry(1, wSegs, hSegs), color, x, y, z, tier)
  part.scale.set(rx, ry, rz)
  return part
}

export function strut(parent, color, a, b, radius, taper = 1, tier = 'metal', segs = 14) {
  tmpStart.set(a[0], a[1], a[2])
  tmpEnd.set(b[0], b[1], b[2])
  const len = Math.max(1e-4, tmpStart.distanceTo(tmpEnd))
  const piece = addPart(parent, new T.CylinderGeometry(radius * taper, radius, len, segs), color, 0, 0, 0, tier)
  piece.position.lerpVectors(tmpStart, tmpEnd, 0.5)
  tmpDir.subVectors(tmpEnd, tmpStart).normalize()
  if (Math.abs(tmpDir.y) > 0.9999) {
    piece.quaternion.setFromAxisAngle(new T.Vector3(1, 0, 0), tmpDir.y < 0 ? Math.PI : 0)
  } else {
    piece.quaternion.setFromUnitVectors(UP, tmpDir)
  }
  return piece
}

// Build a smooth LatheGeometry oriented along the Z axis from [z, radius] pairs.
// Ascending z produces outward-facing normals; descending z produces inward bore normals.
export function latheZ(profile, segments = 28) {
  const pts = profile.map(([z, r]) => new T.Vector2(Math.max(0, r), z))
  const geo = new T.LatheGeometry(pts, segments)
  geo.rotateX(Math.PI / 2)
  geo.computeVertexNormals()
  return geo
}

// Build a smooth LatheGeometry oriented along the Y axis from [y, radius] pairs.
export function latheY(profile, segments = 24) {
  const pts = profile.map(([y, r]) => new T.Vector2(Math.max(0, r), y))
  const geo = new T.LatheGeometry(pts, segments)
  geo.computeVertexNormals()
  return geo
}

// Build a sculpted NACA-like symmetrical hydrofoil fin extruded along +Y (or rotated by caller).
export function airfoilGeo(chord, thickness, span, sweep = 0, tipScale = 0.62, depthSteps = 2) {
  const shape = new T.Shape()
  const halfT = thickness * 0.5
  shape.moveTo(0, 0)
  shape.bezierCurveTo(chord * 0.16, halfT * 1.18, chord * 0.58, halfT * 0.85, chord, 0)
  shape.bezierCurveTo(chord * 0.58, -halfT * 0.85, chord * 0.16, -halfT * 1.18, 0, 0)
  const geo = new T.ExtrudeGeometry(shape, {
    depth: span,
    steps: depthSteps,
    bevelEnabled: true,
    bevelThickness: Math.min(thickness * 0.18, 0.012),
    bevelSize: Math.min(thickness * 0.16, 0.010),
    bevelSegments: 2
  })
  // Taper and sweep along extrusion axis (z in ExtrudeGeometry: 0..span)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    const frac = T.MathUtils.clamp(z / Math.max(1e-4, span), 0, 1)
    const sc = 1 + (tipScale - 1) * frac
    const x = pos.getX(i) * sc + sweep * frac
    const y = pos.getY(i) * (0.45 + 0.55 * sc)
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Reusable crisp Fresnel glass ShaderMaterial (skipped by impasto.js, sightline.js, abyss.js).
export function createFresnelGlassMaterial({
  tint = 0x7ef2ff,
  rim = 0xe4ffff,
  opacity = 0.12,
  rimOpacity = 0.78,
  power = 2.5,
  side = T.FrontSide
} = {}) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side,
    uniforms: {
      uTint: { value: new T.Color(tint) },
      uRim: { value: new T.Color(rim) },
      uOpacity: { value: opacity },
      uRimOpacity: { value: rimOpacity },
      uPower: { value: power }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 vn = normalMatrix * normal;
        vNormal = length(vn) > 1e-5 ? normalize(vn) : vec3(0.0, 0.0, 1.0);
        vec3 vd = -mvPos.xyz;
        vViewDir = length(vd) > 1e-5 ? normalize(vd) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTint;
      uniform vec3 uRim;
      uniform float uOpacity;
      uniform float uRimOpacity;
      uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = length(vNormal) > 1e-5 ? normalize(vNormal) : vec3(0.0, 0.0, 1.0);
        N = gl_FrontFacing ? N : -N;
        vec3 V = length(vViewDir) > 1e-5 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(max(1.0 - ndotv, 1e-4), uPower);
        vec3 L1 = normalize(vec3(0.42, 0.78, 0.46));
        vec3 h1 = L1 + V;
        vec3 H1 = length(h1) > 1e-5 ? normalize(h1) : N;
        float spec1 = pow(max(dot(N, H1), 1e-4), 76.0) * 0.95;
        vec3 L2 = normalize(vec3(-0.55, 0.34, 0.76));
        vec3 h2 = L2 + V;
        vec3 H2 = length(h2) > 1e-5 ? normalize(h2) : N;
        float spec2 = pow(max(dot(N, H2), 1e-4), 26.0) * 0.34;
        vec3 color = mix(uTint, uRim, clamp(fresnel * 1.15, 0.0, 1.0))
                   + vec3(1.0, 0.98, 0.95) * spec1
                   + uRim * spec2;
        float alpha = clamp(uOpacity + fresnel * uRimOpacity + spec1 * 0.85 + spec2 * 0.28, 0.0, 0.95);
        gl_FragColor = vec4(color, alpha);
      }
    `
  })
  mat.userData.isFresnelGlass = true
  return mat
}

// Multi-tier PBR baking: merges static opaque MeshStandardMaterial direct children
// grouped by PBR tier while preserving existing vertex colors when present.
export function bakeTiered(frame, defaultTier = 'enamel') {
  const buckets = new Map()
  for (const part of [...frame.children]) {
    if (
      !part.isMesh ||
      !part.material?.isMeshStandardMaterial ||
      part.userData.noBake ||
      part.material.transparent ||
      part.material.map
    ) {
      continue
    }
    const tier = part.userData.pbrTier || defaultTier
    part.updateMatrix()
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    geometry.applyMatrix4(part.matrix)
    geometry.deleteAttribute('uv')
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    const count = geometry.attributes.position.count
    const existingColor = geometry.attributes.color
    const rgb = new Float32Array(count * 3)
    const c = part.material.color
    if (existingColor) {
      for (let i = 0; i < count; i++) {
        rgb[i * 3] = existingColor.getX(i) * c.r
        rgb[i * 3 + 1] = existingColor.getY(i) * c.g
        rgb[i * 3 + 2] = existingColor.getZ(i) * c.b
      }
    } else {
      for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    }
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    if (!buckets.has(tier)) buckets.set(tier, [])
    buckets.get(tier).push(geometry)
    frame.remove(part)
    part.geometry.dispose()
    part.material.dispose()
  }

  for (const [tier, pieces] of buckets) {
    if (!pieces.length) continue
    const spec = PBR_TIERS[tier] || PBR_TIERS.enamel
    const merged = mergeGeometries(pieces, false)
    for (const g of pieces) g.dispose()
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: spec.roughness,
      metalness: spec.metalness,
      flatShading: false
    })
    const m = new T.Mesh(merged, material)
    m.userData.pbrTier = tier
    frame.add(m)
  }
  return frame
}

// Merge static unlit MeshBasicMaterial direct children into a single vertex-colored MeshBasicMaterial.
export function bakeUnlit(frame) {
  const pieces = []
  for (const part of [...frame.children]) {
    if (
      !part.isMesh ||
      !part.material?.isMeshBasicMaterial ||
      part.userData.noBake ||
      part.material.transparent ||
      part.material.map
    ) {
      continue
    }
    part.updateMatrix()
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    geometry.applyMatrix4(part.matrix)
    geometry.deleteAttribute('uv')
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    const count = geometry.attributes.position.count
    const rgb = new Float32Array(count * 3)
    const c = part.material.color
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    pieces.push(geometry)
    frame.remove(part)
    part.geometry.dispose()
    part.material.dispose()
  }
  if (!pieces.length) return null
  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  const m = new T.Mesh(merged, new T.MeshBasicMaterial({ vertexColors: true }))
  frame.add(m)
  return m
}
