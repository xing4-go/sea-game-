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

export function boat(scene) {
  const rng = seeded('boat-fabric-v2')
  const g = group(scene)
  for (let i = 0; i < 6; i++) {
    const board = pillar(g, 0, 0.04 + i * 0.11, 0, 0.66 + i * 0.074, 0.57 + i * 0.074, 0.13, [0x442034, 0x723628, 0x9e4930, 0x622e23, 0xb65d2a, 0xffb950][i])
    board.scale.z = 2.14
  }
  const deck = pillar(g, 0, 0.66, 0, 0.92, 0.93, 0.06, 0x7c3d28)
  deck.scale.z = 2.13
  pillar(g, 0, 2.67, 0, 0.045, 0.083, 4.2, 0x683420)
  for (const z of [-1.2, 1.25]) mesh(g, new T.BoxGeometry(1.37, 0.1, 0.29), 0xef9a52, 0, 0.78, z)
  const sail = new T.PlaneGeometry(1, 1, 24, 24)
  const v = sail.attributes.position
  for (let i = 0; i < v.count; i++) {
    const h = v.getY(i) + 0.5, u = v.getX(i) + 0.5
    v.setXYZ(i, (u - 0.63) * (1 - h) * 3 + 0.07, 1.1 + h * 3.36, -0.04 - 0.64 * Math.sin(u * PI) * (1 - h) - 0.35 * u)
  }
  sail.computeVertexNormals()
  const cloth = mesh(g, sail, 0xffce84)
  cloth.material.side = T.DoubleSide
  cloth.material.emissive.setHex(0x925021)
  const flag = mesh(g, new T.ConeGeometry(0.2, 1, 3), 0xff4933, -0.48, 4.65, 0, false)
  flag.rotation.z = PI / 2
  for (const x of [-0.6, 0.6]) {
    pillar(g, x, 1, 1.26, 0.035, 0.035, 0.54, 0x4a2422)
    mesh(g, new T.SphereGeometry(0.13), 0xffec8c, x, 1.28, 1.26, false)
    glow(g, x, 1.28, 1.26, 2.2, 0xff9d31)
  }
  const trim = group(g)
  for (const side of [-1, 1]) {
    const rope = [new T.Vector3(0, 4.46, 0), new T.Vector3(0.45 * side, 2.42, 0.55), new T.Vector3(0.8 * side, 0.72, 1.05)]
    mesh(trim, new T.TubeGeometry(new T.CatmullRomCurve3(rope), 18, 0.014, 5, false), 0x74422a)
    for (let i = -3; i <= 3; i++) {
      const z = i * 0.46, x = side * 0.955 * Math.sqrt(1 - z * z / 4.4)
      pillar(trim, x, 0.83, z, 0.033, 0.051, 0.34, 0xbc7c3b)
    }
    for (const y of [1.14, 1.42]) pillar(trim, 0.6 * side, y, 1.26, 0.16, 0.16, 0.054, 0x633519)
    for (let j = 0; j < 6; j++) pillar(trim, 0.6 * side + 0.135 * Math.cos(j * PI / 3), 1.28, 1.26 + 0.135 * Math.sin(j * PI / 3), 0.012, 0.012, 0.27, 0x572717)
  }
  for (let j = -5; j <= 5; j++) mesh(trim, new T.BoxGeometry(0.144, 0.036, 3.77 * Math.sqrt(1 - j * j / 34)), j % 2 ? 0xbc7038 : 0x9b552b, j * 0.151, 0.7, 0)
  combine(trim)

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

  g.userData.billow = t => {
    for (let i = 0; i < v.count; i++) {
      const u = sail.attributes.uv.getX(i), h = sail.attributes.uv.getY(i)
      v.setZ(i, -0.04 - (0.64 + 0.12 * Math.sin(t * 2 + h * 3)) * Math.sin(u * PI) * (1 - h) - 0.35 * u)
    }
    v.needsUpdate = true
    sail.computeVertexNormals()
    flag.rotation.x = 0.27 * Math.sin(t * 4)
  }
  const lamp = new T.PointLight(0xff9b31, 10, 5)
  lamp.position.set(0, 1.63, 1.44)
  g.add(lamp)
  return g
}

export function landscape(scene) {
  let lighthouseRig = null
  const animatedBuoys = []
  const animatedRunes = []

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
    } else if (layout.kind === 'islands') {
      // Distant emerald horizon islands.
      for (const h of layout.horizon) {
        rock(cliffs, h.x, -1, h.z, h.rx, h.ry, h.rz, 0x184d49)
        for (const tr of h.trees) {
          rock(cliffs, h.x + tr.dx, 5, h.z + tr.dz, 3, tr.h, 3, 0x136047)
        }
      }
      // Sculpted playable multi-tiered emerald sea-stack islets inside the bay.
      for (const isl of layout.islets) {
        rock(cliffs, isl.x, -1.2, isl.z, isl.rx, isl.ry * 0.58, isl.rz, 0x164446)
        rock(cliffs, isl.x, isl.ry * 0.28, isl.z, isl.rx * 0.78, isl.ry * 0.45, isl.rz * 0.78, 0x1e5c52)
        rock(cliffs, isl.x, isl.ry * 0.56, isl.z, isl.rx * 0.52, isl.ry * 0.25, isl.rz * 0.52, 0x267458)
        for (const cr of isl.crowns) {
          rock(cliffs, isl.x + cr.dx, cr.dy, isl.z + cr.dz, cr.r, cr.h, cr.r, cr.tint)
        }
      }
      // Dramatic natural stone sea-arch navigable straight down the center.
      const a = layout.arch
      for (const side of [-1, 1]) {
        const lx = a.x + side * a.halfSpan
        rock(cliffs, lx, 1.5, a.z, a.legRadius * 1.15, 4.8, a.legRadius * 1.2, 0x18464b)
        rock(cliffs, lx - side * 0.7, 5.8, a.z, a.legRadius * 0.95, 2.8, a.legRadius * 0.95, 0x1f5954)
      }
      // Curved overhead stone arch span + emerald hanging foliage.
      for (let k = -4; k <= 4; k++) {
        const u = k / 4
        const ax = a.x + u * (a.halfSpan - 0.5)
        const ay = a.height - u * u * 2.2
        rock(cliffs, ax, ay, a.z, 2.1, 1.25 - Math.abs(u) * 0.2, 1.9, k % 2 ? 0x215b54 : 0x1b4d4c)
        if (Math.abs(k) <= 3) {
          rock(cliffs, ax, ay + 1.35, a.z + (k % 2 ? 0.5 : -0.5), 1.6, 1.2, 1.6, 0x1d7a56)
        }
      }
    } else if (layout.kind === 'roots') {
      // Warm stilt-mounted harbour lanterns framing the misty mangrove river corridor.
      // Stilts extend down to y = -10.3 matching their underwater collider depth.
      for (const l of layout.lanterns) {
        pillar(cliffs, l.x, -3.4, l.z, 0.16, 0.28, 13.8, 0x4f3024, 7)
        const armDir = l.x < 0 ? 1 : -1
        mesh(cliffs, new T.BoxGeometry(1.2, 0.12, 0.14), 0x623b2a, l.x + armDir * 0.45, 3.45, l.z)
        const lx = l.x + armDir * 0.92
        pillar(cliffs, lx, 3.18, l.z, 0.26, 0.14, 0.22, 0x3b221a, 6)
        mesh(shore, new T.SphereGeometry(0.22, 10, 8), 0xffe28a, lx, 2.88, l.z, false)
        glow(shore, lx, 2.88, l.z, 4.2, 0xffaa38)
      }
    } else if (layout.kind === 'pelagic') {
      // Tilted weathered wooden ship-prow & broken mast jutting from a pelagic shoal.
      const ps = layout.prowShoal
      rock(cliffs, ps.x, -0.6, ps.z, ps.rx, ps.ry * 0.55, ps.rz, 0x1c3752)
      rock(cliffs, ps.x + 1.2, 0.4, ps.z - 0.8, ps.rx * 0.65, ps.ry * 0.42, ps.rz * 0.65, 0x254866)
      const prow = group(shore, ps.x, 0.9, ps.z)
      prow.rotation.set(0.26, ps.angle, -0.28)
      for (let k = 0; k < 5; k++) {
        const w = 2.6 - k * 0.36
        mesh(prow, new T.BoxGeometry(w, 0.55, 1.5), k % 2 ? 0x654032 : 0x4e3026, 0, k * 0.52, -k * 0.85)
      }
      // Broken mast & bowsprit spar
      const mast = pillar(prow, 0, 3.2, 0.6, 0.11, 0.2, 5.8, 0x5c392a, 8)
      mast.rotation.z = 0.24
      const sprit = pillar(prow, 0, 2.2, -3.4, 0.08, 0.15, 4.6, 0x6c4534, 8)
      sprit.rotation.x = -1.1
      glow(prow, 0, 5.8, 0.9, 3.5, 0x9cdbff)

      // Perimeter pelagic sea-stacks
      for (const st of layout.stacks) {
        rock(cliffs, st.x, -0.8, st.z, st.rx, st.ry * 0.68, st.rz, 0x193450)
        rock(cliffs, st.x + 0.6, st.ry * 0.4, st.z - 0.5, st.rx * 0.58, st.ry * 0.45, st.rz * 0.58, 0x264869)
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
    } else if (layout.kind === 'abyssal') {
      // Towering obsidian basalt star-monoliths with glowing violet-gold carved runes.
      for (const m of layout.monoliths) {
        const spire = pillar(cliffs, m.x, m.h * 0.34, m.z, m.rx * 0.52, m.rx * 0.96, m.h, 0x191833, 6)
        spire.rotation.y = m.phase
        rock(cliffs, m.x, -0.5, m.z, m.rx * 1.12, 2.8, m.rz * 1.12, 0x13132b)

        // Glowing carved rune band + hovering crystalline capstone
        const ring = new T.Mesh(
          new T.TorusGeometry(m.rx * 0.74, 0.11, 6, 18),
          new T.MeshBasicMaterial({ color: 0xc89bff })
        )
        ring.rotation.x = PI * 0.5
        ring.position.set(m.x, m.h * 0.52, m.z)
        shore.add(ring)

        const cap = mesh(shore, new T.OctahedronGeometry(1.15, 0), 0xffdc85, m.x, m.h * 0.88 + 1.8, m.z, false)
        const halo = glow(shore, m.x, m.h * 0.88 + 1.8, m.z, 7.2, 0xb886ff)
        animatedRunes.push({ ring, cap, halo, baseY: m.h * 0.88 + 1.8, phase: m.phase })
      }

      // Twin inner broken star-arch pillars framing the central Abyssal Vortex Gate.
      for (const p of layout.innerPillars) {
        const col = pillar(cliffs, p.x, p.h * 0.32, p.z, p.rx * 0.58, p.rx * 0.92, p.h, 0x201d42, 6)
        col.rotation.z = p.lean
        const cap = mesh(shore, new T.OctahedronGeometry(0.85, 0), 0xffe49e, p.x - p.lean * 4.5, p.h * 0.82 + 1.2, p.z, false)
        const halo = glow(shore, p.x - p.lean * 4.5, p.h * 0.82 + 1.2, p.z, 5.8, 0xd1a4ff)
        animatedRunes.push({ ring: null, cap, halo, baseY: p.h * 0.82 + 1.2, phase: p.x })
      }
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
    } else if (stage === 3) {
      for (let i = 0; i < animatedBuoys.length; i++) {
        const b = animatedBuoys[i]
        b.buoy.position.y = 0.15 + Math.sin(t * 2.1 + b.phase) * 0.36
        b.buoy.rotation.z = Math.sin(t * 1.65 + b.phase) * 0.16
        b.buoy.rotation.x = Math.cos(t * 1.45 + b.phase) * 0.12
        const blink = Math.sin(t * 3.2 + b.phase) > 0.15 ? 1 : 0.25
        b.halo.material.opacity = blink
        b.lampMesh.scale.setScalar(0.85 + 0.3 * blink)
      }
    } else if (stage === 4) {
      for (let i = 0; i < animatedRunes.length; i++) {
        const r = animatedRunes[i]
        r.cap.position.y = r.baseY + Math.sin(t * 1.8 + r.phase) * 0.55
        r.cap.rotation.y = t * 0.9 + r.phase
        r.halo.position.y = r.cap.position.y
        r.halo.material.opacity = 0.65 + 0.35 * Math.sin(t * 2.4 + r.phase)
        if (r.ring) r.ring.rotation.z = t * 0.4 + r.phase
      }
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

  // Rising translucent volumetric sanctuary light pillar
  const pillarStrength = { value: 0.28 }
  const pillarColor = { value: new T.Color(0xffe189) }
  const lightPillar = new T.Mesh(
    new T.CylinderGeometry(1.45, 2.15, 26, 20, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { strength: pillarStrength, tint: pillarColor },
      vertexShader: `varying vec2 vUv;
       void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 vUv; uniform float strength; uniform vec3 tint;
       void main(){
        float fadeY = smoothstep(0., .12, vUv.y) * (1. - smoothstep(.35, 1., vUv.y));
        float shimmer = .82 + .18 * sin(vUv.x * 37.7 + vUv.y * 12.);
        gl_FragColor = vec4(tint, fadeY * shimmer * strength);
       }`
    })
  )
  lightPillar.position.set(0, 14, 0)
  ruin.add(lightPillar)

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

  return (t, stage, active, player, progress = 0, awakened = false) => {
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
      pillarColor.value.setHex(hex)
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

    // Rising vertical volumetric light pillar flares brightly when awakened
    pillarStrength.value = 0.14 + energy * 0.22 + awakenBlend * 0.52
    const beamScale = 0.75 + energy * 0.35 + awakenBlend * 0.65
    lightPillar.scale.set(beamScale, 1 + awakenBlend * 0.45, beamScale)

    life(t, zone, player)
    animals(t, zone, player)
    moveSchool(t, zone, player)
    dust.position.y = Math.sin(t * 0.35) * 1.6
  }
}
