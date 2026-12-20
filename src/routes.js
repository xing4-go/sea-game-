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

export const PEARL_COUNT = 24
// Design envelope for authored objectives only. Free exploration is unbounded.
export const PLAYABLE_BOUNDS = { minX: -90, maxX: 90, minZ: -100, maxZ: 460 }

export function ground(x, z) {
  const bank = MathUtils.smoothstep(Math.abs(x), 7, 23)
  const dunes =
    0.52 * sin(0.39 * x + 0.12 * z) +
    0.34 * cos(0.68 * z + 0.13 * x) +
    0.22 * sin(1.05 * x - 0.84 * z)
  const shelf = -0.24 + dunes * (0.33 + bank) + bank * (2.6 + 1.8 * sin(x * 0.45 + z * 0.17))
  const coast = MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z + 12) - 13), 42, 78)
  if (!coast) return shelf
  const channels = 1.18 * sin(.103*x + 1.7*cos(.072*z)) + .66*cos(.156*z - .053*x)
  return MathUtils.lerp(shelf, 1.26 + .65*dunes + channels, coast)
}

// Entry headings all face north. Each chapter follows a through-route rather
// than a lap, ending above the corresponding underwater habitat.
const SPAWNS = [[0, 8], [-24, 84], [26, 99], [-12, 197], [8, 448]]
export function getSpawnPosition(stage) {
  const [x, z] = SPAWNS[stage]
  return new Vector3(x, 0, z)
}

const GATE_DEFS = [
  { x: -12, z: 11 }, { x: 8, z: -54 }, { x: -3, z: -55 },
  { x: -14, z: 26 }, { x: 2, z: 34 }
]

const RELIC_DEFS = [
  { x: 6, z: -37 }, { x: -8, z: 6 }, { x: 1, z: 11 },
  { x: 9, z: -46 }, { x: -2, z: -51 }
]

const STAR_ROUTE_DEFS = [
  // Pass the lighthouse to starboard, then head down the outer skerry channel.
  [[4,0],[10,-12],[11,-25],[8,-39],[-5,-46],[-23,-44],[-30,-33],[-26,-20],[-23,-7],[-20,5]],
  // A cross-current approach to the drifting kelp beds.
  [[-21,70],[-10,56],[5,46],[16,34],[19,20],[10,7],[-6,-2],[-14,-16],[-12,-31],[-2,-45]],
  // Tidal estuary: approach the mudflats from the east and ride the channel.
  [[23,85],[11,71],[-5,62],[-15,48],[-10,33],[0,19],[4,5],[-2,-11],[3,-25],[1,-41]],
  // Quartering swells on the long approach to the wreck.
  [[-9,181],[2,165],[20,153],[33,140],[35,123],[26,107],[8,94],[-12,83],[-24,66],[-23,44]],
  // Fog passage: two long changes of tack with no return to earlier waters.
  [[6,408],[-16,373],[-42,339],[-50,302],[-31,266],[4,234],[38,201],[51,162],[42,119],[18,77]]
]

const UNDERWATER_WAYPOINTS = [
  [[-8,-5,2],[-1,-7,-6],[1,-8,-14],[-3,-9,-23],[1,-10.6,-31]],
  [[3,-6,-44],[-5,-10,-35],[-4,-13,-25],[4,-14,-15],[2,-15,-5]],
  [[3,-4,-44],[2,-5,-35],[-4,-6,-23],[-2,-7,-12],[4,-7.5,0]],
  [[-8,-7,15],[4,-10,4],[8,-14,-9],[4,-18,-22],[3,-21,-35]],
  [[-6,-7,20],[-4,-12,7],[4,-18,-6],[5,-22,-19],[-3,-26,-30],[-6,-29,-42]]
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
    // Low harbour skerries. Keep the principal sailing route free of hazards.
    for (const [x,z] of [[-32,-10],[-34,-8],[-37,-12],[-19,-26],[-18,-28],[22,-22],[24,-23]]) {
      rocks.push({x,z,rx: 2.2 + rng(),ry: 2.1 + 1.5*rng(),rz: 1.9 + rng()})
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
      buoys: [
        { x: -12, z: -1, phase: 0.2 },
        { x: 18, z: -17, phase: 1.7 },
        { x: -13, z: -30, phase: 3.1 },
        { x: -36, z: -24, phase: 4.6 }
      ],
      rocks,
      pier: { x: 31.7, z: -33, rx: 14.42, rz: 1.82, low: -0.86, high: 1.55 },
      lighthouse: { x: 36, z: -33, rx: 1.98, rz: 1.98, low: -1, high: 16 },
      cottages
    }
  } else {
    // Floating leaves and fog are traversable. The mangrove branch colliders
    // are generated from the actual trunk curves in registerTrailObstacles.
    layout = { kind: biomes[stage].coast }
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

// Intersect a horizontal line with the clearance corridors around both routes.
// The diver needs extra space below the trunk where prop roots spread outward.
function creekEdge(z, side) {
  const gate = GATE_DEFS[2]
  const mouth = [gate.x,gate.z]
  const course = [SPAWNS[2],...STAR_ROUTE_DEFS[2],mouth]
  const dive = [mouth,...UNDERWATER_WAYPOINTS[2].map(([x,,z])=>[x,z]),[1,11]]
  let edge = -Infinity
  for (const line of [course,dive]) {
    const radius = line === course ? 8.1 : 9.2
    for (let i=1;i<line.length;i++) {
      const [x0,z0] = line[i-1], [x1,z1] = line[i]
      const dx = side*(x1-x0), dz = z1-z0
      const u = clamp((z-z0+radius*dx*Math.sign(dz)/Math.hypot(dx,dz))/dz,0,1)
      const h = z-z0-u*dz
      if (Math.abs(h)<radius) edge = Math.max(edge,side*x0+dx*u+Math.sqrt(radius*radius-h*h))
    }
  }
  return side*edge
}

export function getMangroveLayout() {
  if (mangroveCache) return mangroveCache
  const rng = seeded('mangrove-trees-v2')
  const trees = []

  // Asymmetric headlands, isolated saplings and small clumps on flood fans.
  // Keep the tidal thalweg clear at both the surface and prop-root depths.
  const groves = [
    [-15,20],[-19,14],[-12,10], [16,8],[22,5],[15,2],[19,-3],
    [-16,-7],[-21,-11],[-14,-15], [12,-13],[18,-18],
    [-18,-25],[-23,-28],[-13,-31],[-16,-36],
    [17,-30],[13,-36],[20,-39], [10,-49],
    // Outlying groves mark the bends on the long southern approach.
    [7,93],[10,88],[38,81],[34,77],[-6,83],[-11,78],
    [24,59],[18,55],[-28,63],[-32,58],[-27,50],
    [3,44],[7,41],[-25,31],[-21,29],[13,27],
    [-15,-45],[-18,-54],[11,-56],[18,-22],[10,19],[-18,38],
    [18,68],[36,94],[8,100],[-14,70],[0,52]
  ]
  for (const [x0, z0] of groves) {
    const originalX = x0 + (rng() - 0.5) * 2.4
    const tz = z0 + (rng() - 0.5) * 3
    const left = creekEdge(tz,-1), right = creekEdge(tz,1)
    const side = originalX < (left+right)*.5 ? -1 : 1
    const edge = side<0 ? left : right
    const tx = edge + side*(.28+.19*Math.abs(originalX-edge)+.64*sin(tz*.39)**2)
    const phase = tau * rng()
    const crown = 3.4 + 2.2 * rng()
    const branches = []

    // Central trunk
    branches.push({
      radius: 0.62,
      points: [[.26*cos(phase), 3.7, .24*sin(phase)], [0, 2, 0], [.16*sin(phase), 1, .12*cos(phase)], [-0.4, -2, 0.2], [0.3, -5, 0]]
    })

    const canopies = []
    for (let j = 0; j < 6; j++) {
      const angle = phase + tau * (j + 0.28 * rng()) / 6
      const spread = 2.7 + rng() * 1.7
      const x = sin(angle) * spread
      const z = cos(angle) * spread
      const midY = -3.2 - rng() * 2.0
      const topY = 1.9 - rng()
      const mid = [0.92 * x, midY, z]
      branches.push({
        radius: 0.29,
        points: [[0, topY+.54, 0], [.36*x-.08*z, topY, .36*z+.08*x], [0.68 * x, 0.1, 0.7 * z], mid, [1.14 * x, -8, 1.22 * z], [x * 1.34, -14, z * 1.26]]
      })
      branches.push({
        radius: 0.165,
        points: [mid, [x - 0.34 * z, -6, z + 0.31 * x], [x - 0.45 * z, -10, z + 0.33 * x], [x - 0.72 * z, -14, z + 0.46 * x]]
      })
      canopies.push({ x: x * 0.5, y: crown + rng() * 0.6, z: z * 0.5 })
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

// Roots straddle the waterline. Offset each deposited lobe away from the
// channel rather than using the world origin (the southern approach bends).
let mudflats
export function tidalBanks() {
  if (mudflats) return mudflats
  const path = STAR_ROUTE_DEFS[2]
  const rng = seeded('tidal-shelves')
  mudflats = getMangroveLayout().map(({x,z}) => {
    let i = 1
    while (i < path.length - 1 && path[i][1] > z) i++
    const [ax,az] = path[i-1], [bx,bz] = path[i]
    const channel = ax + (bx-ax)*clamp((z-az)/(bz-az),0,1)
    const side = x < channel ? -1 : 1
    const rx = 7 + rng()*3
    return {x:x+side*(rx-1.2), z, rx, rz:6.3+rng()*3.2}
  })
  return mudflats
}

export function registerShoreObstacles(stage) {
  if (stage === 2) {
    for (const b of tidalBanks()) {
      obstacle(2, 'island', b.x, b.z, b.rx+0.3, b.rz+0.3, -1.2, 1.6)
      obstacle(2, 'island', b.x, b.z, b.rx+1.8, b.rz+1.8, -13, -1.2)
    }
  }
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
    for (const b of layout.buoys) {
      obstacle(stage, 'pier', b.x, b.z, 1.05, 1.05, -2, 3.8)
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
