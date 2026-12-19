// Single source of truth for deterministic world obstacle layouts,
// 5-chapter surface starlight constellations, Vortex Gates, Relic Sanctuaries,
// and underwater pearl routes. Pure ES module safe in headless Node tests.
import { Vector3, CatmullRomCurve3, MathUtils } from 'three'
import { biomes } from './biomes.js'
import { seeded } from './rng.js'
import { obstacle, branch, resetObstacles, minClearanceAt, getObstacles } from './collision.js'

const { sin, cos, PI } = Math
const tau = PI * 2
const clamp = MathUtils.clamp

export const PEARL_COUNT = 15
export const PLAYABLE_BOUNDS = { minX: -46, maxX: 46, minZ: -47, maxZ: 32 }

export function ground(x, z) {
  const bank = MathUtils.smoothstep(Math.abs(x), 7, 23)
  const dunes =
    0.52 * sin(0.39 * x + 0.12 * z) +
    0.34 * cos(0.68 * z + 0.13 * x) +
    0.22 * sin(1.05 * x - 0.84 * z)
  return -0.24 + dunes * (0.33 + bank) + bank * (2.6 + 1.8 * sin(x * 0.45 + z * 0.17))
}

// Chapter-tailored Vortex Gate surface coordinates.
const GATE_DEFS = [
  { x: -3, z: -10 },   // Ch.I Harbour bay center-west
  { x: -2, z: -11 },   // Ch.II Emerald archipelago entrance channel
  { x: 0, z: -5 },     // Ch.III Lantern-lit mangrove river mouth
  { x: -2, z: -13 },   // Ch.IV Pelagic swell trough
  { x: 0, z: -18 }     // Ch.V Abyssal inner monolith ring center
]

// Chapter-tailored Relic Sanctuary seabed coordinates (kept in low-bank valley |x| <= 9).
const RELIC_DEFS = [
  { x: 6, z: -37 },    // Ch.I Sunlit coral sanctuary
  { x: -8, z: -38 },   // Ch.II Deep emerald kelp clearing
  { x: 1, z: -35 },    // Ch.III Submerged mangrove cathedral
  { x: 9, z: -42 },    // Ch.IV Deep whale-song sanctuary east of wreck
  { x: -2, z: -41 }    // Ch.V Abyssal canyon heart
]

// 5 bespoke 10-star surface constellation designs framing each chapter's landmarks.
const STAR_ROUTE_DEFS = [
  // Ch.I 星夜浅湾 (Harbour): sweeping harbour-lighthouse bay arc -> village panorama -> western cove -> gate
  [
    [4, 0], [10, -9], [12, -20], [9, -31], [2, -39],
    [-9, -42], [-21, -39], [-28, -29], [-24, -18], [-14, -12]
  ],
  // Ch.II 翡翠森林 (Emerald Islands): slalom between playable islets and through the natural stone sea-arch
  [
    [-4, 0], [-9, -9], [-10, -20], [-8, -30], [-8, -38],
    [4, -42], [13, -35], [13, -24], [10, -13], [4, -8]
  ],
  // Ch.III 潮汐红树林 (Mangrove): sinuous S-curve up the mangrove tidal river, loop through wide northern lagoon & western flat
  [
    [0, 1], [3.5, -7], [-3.5, -16], [3.5, -25], [0, -34],
    [-7, -43], [-21, -43], [-31, -31], [-29, -15], [-14, -4]
  ],
  // Ch.IV 远洋鲸歌 (Pelagic Wreck): grand pelagic swell arc past storm buoys & jutting ship-prow shoal
  [
    [-3, 0], [-11, -13], [-14, -26], [-6, -37], [6, -42],
    [19, -40], [26, -22], [22, -9], [12, -2], [3, -6]
  ],
  // Ch.V 深海星渊 (Abyssal Canyon): dramatic outer-to-inner geometric star-spiral between obsidian monoliths
  [
    [6, 1], [19, -6], [23, -19], [17, -33], [4, -39],
    [-11, -37], [-21, -27], [-21, -13], [-11, -5], [0, -9]
  ]
]

// Smooth progressive underwater CatmullRom interior waypoints (no hairpin U-turns).
const UNDERWATER_WAYPOINTS = [
  [[-6, -5.5, -17], [-2, -8.2, -24], [4, -10.5, -31]],
  [[3, -6.8, -18], [5, -11.2, -26], [-1, -14.6, -33]],
  [[2.8, -4.6, -13], [-2.8, -6.5, -21], [2.0, -8.0, -29]],
  [[4, -8.5, -19], [8, -13.5, -27], [7.5, -19.2, -35]],
  [[4.5, -10.5, -23], [3, -18.2, -29], [-3.5, -25.5, -35]]
]

// Cache deterministic layouts so repeated calls are fast and bit-identical.
const shoreCache = new Map()
let seabedCache = null
let mangroveCache = null
let wreckCache = null

export function getSurfaceLandmarkLayout(stage) {
  if (shoreCache.has(stage)) return shoreCache.get(stage)
  const rng = seeded(`shore-${stage}`)
  let layout

  if (stage === 0) {
    // Ch.I Harbour: eastern headland rocks, pier, lighthouse, and naturally spaced northern village.
    const rocks = []
    for (let j = 0; j < 14; j++) {
      const x = 31 + rng() * 16
      const z = -38 + rng() * 10
      const h = 2 + rng() * 4
      rocks.push({ x, z, rx: 4, ry: h, rz: 4 })
    }
    const cottages = []
    for (let i = 0; i < 30; i++) {
      const x = -45 + i * 2.75 + (rng() - 0.5) * 0.7
      const z = -55.5 - rng() * 7.5
      const h = 2.2 + rng() * 1.1
      const roof = rng() < 0.5 ? 0x702c27 : 0x5d352e
      const wall = rng() < 0.5 ? 0x635147 : 0x766153
      cottages.push({ x, z, h, roof, wall })
    }
    layout = {
      kind: 'harbour',
      rocks,
      pier: { x: 31.7, z: -33, rx: 14.42, rz: 1.82, low: -0.86, high: 1.55 },
      lighthouse: { x: 36, z: -33, rx: 1.98, rz: 1.98, low: -1, high: 16 },
      cottages
    }
  } else if (stage === 1) {
    // Ch.II Emerald Islands: horizon ring + 5 playable sculpted islets + natural stone sea-arch.
    const horizon = []
    for (let i = 0; i < 16; i++) {
      const a = i * 2.39
      const x = 65 * sin(a)
      const z = 65 * cos(a)
      const trees = []
      for (let j = 0; j < 7; j++) {
        trees.push({
          dx: rng() * 8 - 4,
          dz: rng() * 6 - 3,
          h: rng() * 6.5 + 3.2
        })
      }
      horizon.push({ x, z, rx: 7, ry: 6, rz: 8, trees })
    }
    const islets = [
      { x: -23, z: -4, rx: 5.0, ry: 6.2, rz: 5.2 },
      { x: 22, z: -10, rx: 5.2, ry: 6.8, rz: 5.0 },
      { x: 1, z: -22, rx: 4.5, ry: 6.6, rz: 4.3 },
      { x: -27, z: -32, rx: 5.4, ry: 7.5, rz: 5.2 },
      { x: 25, z: -36, rx: 5.2, ry: 7.2, rz: 5.0 }
    ].map(isl => {
      const crowns = []
      for (let j = 0; j < 6; j++) {
        const ang = (j / 6) * tau + rng() * 0.4
        const rad = isl.rx * (0.25 + rng() * 0.4)
        crowns.push({
          dx: cos(ang) * rad,
          dy: isl.ry * 0.62 + rng() * 1.4,
          dz: sin(ang) * rad,
          r: 2.1 + rng() * 1.4,
          h: 2.6 + rng() * 2.4,
          tint: j % 2 ? 0x176b50 : 0x20845c
        })
      }
      return { ...isl, crowns }
    })
    const arch = {
      x: -8,
      z: -37,
      halfSpan: 6.8,
      legRadius: 2.0,
      height: 9.2
    }
    layout = { kind: 'islands', horizon, islets, arch }
  } else if (stage === 2) {
    // Ch.III Mangrove: stilt harbour lanterns flanking the river mouth & bends.
    const lanterns = [
      { x: -10.8, z: -4.5 },
      { x: 10.8, z: -4.5 },
      { x: -11.2, z: -15.5 },
      { x: 11.2, z: -15.5 },
      { x: -11.2, z: -27.5 },
      { x: 11.2, z: -27.5 },
      { x: -10.5, z: -36.5 },
      { x: 10.5, z: -36.5 }
    ]
    layout = { kind: 'roots', lanterns }
  } else if (stage === 3) {
    // Ch.IV Pelagic Wreck: tilted ship-prow shoal, perimeter sea-stacks, blinking storm buoys.
    const prowShoal = { x: -26, z: -21, rx: 5.2, rz: 4.2, ry: 4.4, angle: 0.42 }
    const stacks = [
      { x: 34, z: -32, rx: 5.0, ry: 8.2, rz: 4.8 },
      { x: -36, z: 12, rx: 4.8, ry: 7.4, rz: 4.6 },
      { x: 35, z: 10, rx: 4.4, ry: 6.5, rz: 4.4 }
    ]
    const buoys = [
      { x: -11, z: -5, phase: 0.2 },
      { x: 13, z: -16, phase: 1.7 },
      { x: 17, z: -31, phase: 3.1 },
      { x: -14, z: -42, phase: 4.6 }
    ]
    layout = { kind: 'pelagic', prowShoal, stacks, buoys }
  } else {
    // Ch.V Abyssal Canyon: 6 towering obsidian star-monoliths + 2 inner broken star-arch pillars.
    const monoliths = [
      { x: -31, z: -4, rx: 3.6, rz: 3.6, h: 16.5, phase: 0.0 },
      { x: 31, z: -4, rx: 3.6, rz: 3.6, h: 17.5, phase: 1.0 },
      { x: -34, z: -26, rx: 3.8, rz: 3.8, h: 19.0, phase: 2.1 },
      { x: 34, z: -26, rx: 3.8, rz: 3.8, h: 18.5, phase: 3.1 },
      { x: -21, z: -45, rx: 3.5, rz: 3.5, h: 16.0, phase: 4.2 },
      { x: 21, z: -45, rx: 3.5, rz: 3.5, h: 17.0, phase: 5.2 }
    ]
    const innerPillars = [
      { x: -13, z: -18, rx: 2.4, rz: 2.4, h: 12.5, lean: 0.14 },
      { x: 13, z: -18, rx: 2.4, rz: 2.4, h: 12.5, lean: -0.14 }
    ]
    layout = { kind: 'abyssal', monoliths, innerPillars }
  }

  shoreCache.set(stage, layout)
  return layout
}

export function getSeabedLayout() {
  if (seabedCache) return seabedCache
  const rng = seeded('seabed-layout-v2')
  const rocks = []
  const cliffs = []

  for (let variant = 0; variant < 3; variant++) {
    for (let i = 0; i < 42; i++) {
      let x = (i % 2 ? 1 : -1) * (3.5 + rng() * 32)
      let z = rng() * 59 - 49
      const s = 0.44 + rng() * 2.15
      const rotY = rng() * tau

      // Keep the 5 Relic Sanctuary plazas cleanly open for the Astrolabe dais.
      for (let r = 0; r < RELIC_DEFS.length; r++) {
        const rd = RELIC_DEFS[r]
        const dx = x - rd.x
        const dz = z - rd.z
        const dist = Math.hypot(dx, dz)
        const minPlaza = 6.2 + s * 1.3
        if (dist < minPlaza) {
          const push = minPlaza + 1.2
          const ang = dist > 0.01 ? Math.atan2(dz, dx) : (variant * 2.1 + i)
          x = rd.x + cos(ang) * push
          z = rd.z + sin(ang) * push
        }
      }

      const sy = s * (Math.abs(x) < 9 ? 0.36 : 1.18)
      rocks.push({
        variant,
        x,
        y: ground(x, z) - 0.15,
        z,
        rotY,
        sx: s * 1.3,
        sy,
        sz: s
      })
    }

    for (let i = 0; i < 13; i++) {
      const x = (i % 2 ? 1 : -1) * (15.5 + rng() * 8)
      const z = -46 + rng() * 52
      const sy = 9 + rng() * 16
      cliffs.push({ variant, x, z, sx: 5, sy, sz: 5 })
    }
  }

  seabedCache = { rocks, cliffs }
  return seabedCache
}

export function getMangroveLayout() {
  if (mangroveCache) return mangroveCache
  const rng = seeded('mangrove-trees-v2')
  const trees = []

  // 20 mangrove trees lining eastern and western river banks from z = -6.5 to z = -35.8,
  // leaving a rich lantern-lit central tidal channel and open northern lagoon (z < -39).
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1
    const tx = side * (16.4 + rng() * 2.2)
    const tz = -6.5 - i * 1.54
    const branches = []

    // Central trunk
    branches.push({
      radius: 0.85,
      points: [[0.4, 5, 0], [0, 1, 0], [-0.4, -2, 0.2], [0.3, -5, 0]]
    })

    const canopies = []
    for (let j = 0; j < 6; j++) {
      const x = sin(j) * 3.7
      const z = cos(j) * 3.7
      const midY = -3.2 - rng() * 2.0
      const topY = 1.9 - rng()
      const mid = [0.92 * x, midY, z]
      branches.push({
        radius: 0.35,
        points: [[0, topY, 0], [0.6 * x, 0.1, 0.63 * z], mid, [1.14 * x, -8, 1.22 * z], [x * 1.34, -14, z * 1.26]]
      })
      branches.push({
        radius: 0.165,
        points: [mid, [x - 0.34 * z, -6, z + 0.31 * x], [x - 0.45 * z, -10, z + 0.33 * x], [x - 0.72 * z, -14, z + 0.46 * x]]
      })
      canopies.push({ x: x * 0.5, y: 4, z: z * 0.5 })
    }

    trees.push({ x: tx, y: 0, z: tz, branches, canopies })
  }

  mangroveCache = trees
  return mangroveCache
}

export function getWreckLayout() {
  if (wreckCache) return wreckCache
  const pos = new Vector3(-4, -biomes[3].depth - 3, -33)
  const rotZ = -0.19
  const cosZ = cos(rotZ), sinZ = sin(rotZ)
  const toWorld = v => new Vector3(
    pos.x + v.x * cosZ - v.y * sinZ,
    pos.y + v.x * sinZ + v.y * cosZ,
    pos.z + v.z
  )

  const boxes = []
  const rods = []
  for (let i = -8; i <= 8; i++) {
    const width = 3.4 - 0.032 * i * i
    boxes.push({
      x: pos.x + 0.4,
      z: pos.z + i,
      rx: width + 0.22,
      rz: 0.59,
      low: pos.y - 0.32,
      high: pos.y + 4.19 + 0.19 * width,
      i,
      width
    })
    for (const side of [-1, 1]) {
      const a = new Vector3(0, 0, i)
      const b = new Vector3(side * width, 4, i)
      rods.push({ a, b, worldA: toWorld(a), worldB: toWorld(b), r: 0.18, color: 0x624034 })
    }
  }
  for (const z of [-4, 3]) {
    const mastA = new Vector3(0, 2, z), mastB = new Vector3(0, 12, z)
    rods.push({ a: mastA, b: mastB, worldA: toWorld(mastA), worldB: toWorld(mastB), r: 0.19, color: 0x624034 })
    const yardA = new Vector3(-4, 9, z), yardB = new Vector3(4, 9, z)
    rods.push({ a: yardA, b: yardB, worldA: toWorld(yardA), worldB: toWorld(yardB), r: 0.12, color: 0x624034 })
    for (const s of [-1, 1]) {
      const stayA = new Vector3(0, 11, z), stayB = new Vector3(s * 3, 3, z + 2)
      rods.push({ a: stayA, b: stayB, worldA: toWorld(stayA), worldB: toWorld(stayB), r: 0.035, color: 0x302527 })
    }
  }

  wreckCache = { pos, rotZ, boxes, rods }
  return wreckCache
}

export function registerShoreObstacles(stage) {
  const layout = getSurfaceLandmarkLayout(stage)
  if (layout.kind === 'harbour') {
    for (const r of layout.rocks) {
      obstacle(0, 'rock', r.x, r.z, r.rx, r.rz, -1 - r.ry, r.ry - 1)
    }
    const p = layout.pier
    obstacle(0, 'pier', p.x, p.z, p.rx, p.rz, p.low, p.high)
    const lh = layout.lighthouse
    obstacle(0, 'pier', lh.x, lh.z, lh.rx, lh.rz, lh.low, lh.high)
    for (const c of layout.cottages) {
      obstacle(0, 'island', c.x, c.z, 5, 5, -3, 3)
    }
  } else if (layout.kind === 'islands') {
    for (const h of layout.horizon) {
      obstacle(1, 'island', h.x, h.z, h.rx, h.rz, -7, 5)
    }
    for (const isl of layout.islets) {
      obstacle(1, 'island', isl.x, isl.z, isl.rx, isl.rz, -8, isl.ry)
    }
    const a = layout.arch
    obstacle(1, 'rock', a.x - a.halfSpan, a.z, a.legRadius, a.legRadius, -8, a.height)
    obstacle(1, 'rock', a.x + a.halfSpan, a.z, a.legRadius, a.legRadius, -8, a.height)
  } else if (layout.kind === 'roots') {
    for (const l of layout.lanterns) {
      obstacle(2, 'pier', l.x, l.z, 0.55, 0.55, -10, 4.5)
    }
  } else if (layout.kind === 'pelagic') {
    const ps = layout.prowShoal
    obstacle(3, 'rock', ps.x, ps.z, ps.rx, ps.rz, -8, ps.ry, -ps.angle)
    for (const st of layout.stacks) {
      obstacle(3, 'rock', st.x, st.z, st.rx, st.rz, -10, st.ry)
    }
    for (const b of layout.buoys) {
      obstacle(3, 'pier', b.x, b.z, 1.05, 1.05, -2, 3.8)
    }
  } else if (layout.kind === 'abyssal') {
    for (const m of layout.monoliths) {
      obstacle(4, 'rock', m.x, m.z, m.rx, m.rz, -12, m.h)
    }
    for (const p of layout.innerPillars) {
      obstacle(4, 'rock', p.x, p.z, p.rx, p.rz, -12, p.h)
    }
  }
}

export function registerSeabedObstacles() {
  const { rocks, cliffs } = getSeabedLayout()
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i]
    for (let stage = 0; stage < biomes.length; stage++) {
      const y = r.y - biomes[stage].depth - 3
      obstacle(stage, 'rock', r.x, r.z, r.sx * 1.14, r.sz * 1.14, y - r.sy * 1.08, y + r.sy * 1.08, -r.rotY)
    }
  }
  const canyonY = -biomes[4].depth - 3
  for (let i = 0; i < cliffs.length; i++) {
    const c = cliffs[i]
    obstacle(4, 'cliff', c.x, c.z, 5.85, 5.85, canyonY - c.sy * 1.09, canyonY + c.sy * 1.09)
  }
}

export function registerTrailObstacles(stage) {
  if (stage === 2) {
    const trees = getMangroveLayout()
    for (let t = 0; t < trees.length; t++) {
      const tree = trees[t]
      for (let b = 0; b < tree.branches.length; b++) {
        const br = tree.branches[b]
        const curve = new CatmullRomCurve3(br.points.map(([x, y, z]) => new Vector3(x, y, z)))
        for (let i = 0; i < 8; i++) {
          const a = curve.getPointAt(i / 8)
          a.x += tree.x; a.y += tree.y; a.z += tree.z
          const e = curve.getPointAt((i + 1) / 8)
          e.x += tree.x; e.y += tree.y; e.z += tree.z
          branch(2, 'root', a, e, br.radius * (1 - 0.71 * i / 8) + 0.065)
        }
      }
    }
  } else if (stage === 3) {
    const w = getWreckLayout()
    for (const bx of w.boxes) {
      obstacle(3, 'wreck', bx.x, bx.z, bx.rx, bx.rz, bx.low, bx.high)
    }
    for (const r of w.rods) {
      branch(3, 'mast', r.worldA, r.worldB, r.r)
    }
  }
}

export function registerChapterObstacles(stage) {
  resetObstacles(stage)
  const { rocks, cliffs } = getSeabedLayout()
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i]
    const y = r.y - biomes[stage].depth - 3
    obstacle(stage, 'rock', r.x, r.z, r.sx * 1.14, r.sz * 1.14, y - r.sy * 1.08, y + r.sy * 1.08, -r.rotY)
  }
  if (stage === 4) {
    const canyonY = -biomes[4].depth - 3
    for (let i = 0; i < cliffs.length; i++) {
      const c = cliffs[i]
      obstacle(4, 'cliff', c.x, c.z, 5.85, 5.85, canyonY - c.sy * 1.09, canyonY + c.sy * 1.09)
    }
  }
  registerShoreObstacles(stage)
  registerTrailObstacles(stage)
}

export function registerAllObstacles() {
  resetObstacles()
  registerSeabedObstacles()
  for (let stage = 0; stage < biomes.length; stage++) {
    registerShoreObstacles(stage)
    registerTrailObstacles(stage)
  }
}

// Deterministic nudging solver for surface points (stars & Vortex Gates).
export function ensureSurfaceClearance(stage, x, z, minClear = 3.5) {
  let px = clamp(x, PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX)
  let pz = clamp(z, PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ)
  if (!getObstacles(stage).length) return { x: px, z: pz }

  for (let iter = 0; iter < 24; iter++) {
    const clear = minClearanceAt(stage, px, 0, pz, false)
    if (clear >= minClear) break
    let bestX = px, bestZ = pz, bestC = clear
    const step = Math.max(0.6, minClear - clear + 0.4)
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * tau
      const cx = clamp(px + cos(ang) * step, PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX)
      const cz = clamp(pz + sin(ang) * step, PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ)
      const c = minClearanceAt(stage, cx, 0, cz, false)
      if (c > bestC) {
        bestC = c; bestX = cx; bestZ = cz
      }
    }
    if (bestC <= clear + 1e-4) break
    px = bestX; pz = bestZ
  }
  return { x: px, z: pz }
}

// Deterministic nudging solver for underwater points (pearls & Relic Sanctuaries).
export function ensureUnderwaterClearance(stage, x, y, z, minObsClear = 2.05, minFloorClear = 1.55) {
  const zone = biomes[stage]
  const bedBase = zone.depth + 3
  let px = clamp(x, PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX)
  let pz = clamp(z, PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ)
  let py = Math.min(-2.0, Math.max(y, ground(px, pz) - bedBase + minFloorClear))

  if (!getObstacles(stage).length) return new Vector3(px, py, pz)

  for (let iter = 0; iter < 24; iter++) {
    const floorY = ground(px, pz) - bedBase
    if (py < floorY + minFloorClear) py = floorY + minFloorClear
    const clear = minClearanceAt(stage, px, py, pz, true)
    if (clear >= minObsClear && py >= floorY + minFloorClear) break

    let bestX = px, bestY = py, bestZ = pz, bestC = clear
    const step = Math.max(0.45, minObsClear - clear + 0.35)
    // Prefer gentle upward lift first (preserves smooth horizontal curve!), then radial shifts.
    const candidates = [
      [0, step, 0],
      [0, step * 1.6, 0],
      [step, step * 0.6, 0],
      [-step, step * 0.6, 0],
      [0, step * 0.6, step],
      [0, step * 0.6, -step],
      [step, 0, 0],
      [-step, 0, 0],
      [0, 0, step],
      [0, 0, -step]
    ]
    for (let k = 0; k < candidates.length; k++) {
      const cx = clamp(px + candidates[k][0], PLAYABLE_BOUNDS.minX, PLAYABLE_BOUNDS.maxX)
      const cz = clamp(pz + candidates[k][2], PLAYABLE_BOUNDS.minZ, PLAYABLE_BOUNDS.maxZ)
      const cFloor = ground(cx, cz) - bedBase
      const cy = Math.min(-2.0, Math.max(py + candidates[k][1], cFloor + minFloorClear))
      const c = minClearanceAt(stage, cx, cy, cz, true)
      if (c > bestC) {
        bestC = c; bestX = cx; bestY = cy; bestZ = cz
      }
    }
    if (bestC <= clear + 1e-4) break
    px = bestX; py = bestY; pz = bestZ
  }
  return new Vector3(px, py, pz)
}

export function getGatePosition(stage) {
  const def = GATE_DEFS[stage]
  const resolved = ensureSurfaceClearance(stage, def.x, def.z, 3.6)
  return new Vector3(resolved.x, 0.1, resolved.z)
}

export function getRelicPosition(stage) {
  const zone = biomes[stage]
  const def = RELIC_DEFS[stage]
  const floorY = ground(def.x, def.z) - zone.depth - 3
  const targetY = Math.max(-zone.depth, floorY + 2.4)
  return ensureUnderwaterClearance(stage, def.x, targetY, def.z, 2.2, 1.8)
}

export function getStarRoute(stage) {
  const defs = STAR_ROUTE_DEFS[stage]
  return defs.map(([x, z]) => {
    const pt = ensureSurfaceClearance(stage, x, z, 3.5)
    return new Vector3(pt.x, 1.0, pt.z)
  })
}

export function getUnderwaterRoute(stage) {
  const gate = getGatePosition(stage)
  const finish = getRelicPosition(stage)
  const start = new Vector3(gate.x, -3.0, gate.z)
  const mids = UNDERWATER_WAYPOINTS[stage].map(([x, y, z]) =>
    ensureUnderwaterClearance(stage, x, y, z, 2.2, 1.65)
  )
  const curve = new CatmullRomCurve3([start, ...mids, finish], false, 'centripetal', 0.5)
  const raw = curve.getSpacedPoints(PEARL_COUNT + 1).slice(1, -1)
  const pearls = raw.map(p => ensureUnderwaterClearance(stage, p.x, p.y, p.z, 2.0, 1.5))
  return { start, pearls, finish, curve }
}

export function verifyChapterRoutes(stage) {
  const zone = biomes[stage]
  const bedBase = zone.depth + 3
  const stars = getStarRoute(stage)
  const gate = getGatePosition(stage)
  const { pearls, finish } = getUnderwaterRoute(stage)

  let minSurfaceClearance = Infinity
  let surfaceInBounds = true
  const surfacePoints = [...stars, gate]
  for (const p of surfacePoints) {
    if (
      p.x < PLAYABLE_BOUNDS.minX || p.x > PLAYABLE_BOUNDS.maxX ||
      p.z < PLAYABLE_BOUNDS.minZ || p.z > PLAYABLE_BOUNDS.maxZ
    ) surfaceInBounds = false
    const c = minClearanceAt(stage, p.x, 0, p.z, false)
    if (c < minSurfaceClearance) minSurfaceClearance = c
  }

  let minUnderwaterClearance = Infinity
  let minFloorClearance = Infinity
  let underwaterInBounds = true
  const underPoints = [...pearls, finish]
  for (const p of underPoints) {
    if (
      p.x < PLAYABLE_BOUNDS.minX || p.x > PLAYABLE_BOUNDS.maxX ||
      p.z < PLAYABLE_BOUNDS.minZ || p.z > PLAYABLE_BOUNDS.maxZ
    ) underwaterInBounds = false
    const c = minClearanceAt(stage, p.x, p.y, p.z, true)
    if (c < minUnderwaterClearance) minUnderwaterClearance = c
    const fc = p.y - (ground(p.x, p.z) - bedBase)
    if (fc < minFloorClearance) minFloorClearance = fc
  }

  // Max consecutive turn angle along pearls -> finish.
  let maxTurnDeg = 0
  const v1 = new Vector3(), v2 = new Vector3()
  for (let i = 1; i < underPoints.length - 1; i++) {
    v1.subVectors(underPoints[i], underPoints[i - 1])
    v2.subVectors(underPoints[i + 1], underPoints[i])
    const len = v1.length() * v2.length()
    if (len > 1e-6) {
      const deg = Math.acos(clamp(v1.dot(v2) / len, -1, 1)) * 180 / PI
      if (deg > maxTurnDeg) maxTurnDeg = deg
    }
  }

  return {
    stage,
    name: zone.name,
    surfaceInBounds,
    underwaterInBounds,
    minSurfaceClearance,
    minUnderwaterClearance,
    minFloorClearance,
    maxTurnDeg
  }
}
