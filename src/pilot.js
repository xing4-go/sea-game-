import { obstaclesAt } from './collision.js'
import { biomes } from './biomes.js'

// Local A* window follows the vessel, even far outside the authored route.
const RANGE = 64
let X_MIN, X_MAX, Z_MIN, Z_MAX
const WIDTH = 2 * RANGE + 1
const SIZE = WIDTH * WIDTH
const SQRT2 = Math.SQRT2

// Reusable module-level grid & A* scratch buffers (zero allocation per search).
const mask = new Uint8Array(SIZE)
const softCost = new Uint8Array(SIZE)
const gScore = new Float32Array(SIZE)
const fScore = new Float32Array(SIZE)
const parent = new Int32Array(SIZE)
const closed = new Uint8Array(SIZE)
const heapNode = new Int32Array(SIZE)
const heapF = new Float32Array(SIZE)
const heapPos = new Int32Array(SIZE)

const clampX = x => Math.max(X_MIN, Math.min(X_MAX, Math.round(x)))
const clampZ = z => Math.max(Z_MIN, Math.min(Z_MAX, Math.round(z)))
const indexOf = (x, z) => (clampZ(z) - Z_MIN) * WIDTH + (clampX(x) - X_MIN)
const cellX = i => (i % WIDTH) + X_MIN
const cellZ = i => Math.floor(i / WIDTH) + Z_MIN

function octile(ax, az, bx, bz) {
  const dx = Math.abs(ax - bx)
  const dz = Math.abs(az - bz)
  return dx > dz ? dx + (SQRT2 - 1) * dz : dz + (SQRT2 - 1) * dx
}

function hullBlocker(dive, depth, ship) {
  if (!dive || !ship || depth >= 1.9) return null
  return {
    kind: 'hull',
    x: ship.position.x,
    z: ship.position.z,
    rx: 1.55,
    rz: 2.75,
    angle: -(ship.rotation?.y || 0),
    active: true
  }
}

function testObstacleSegment(a, ax, az, bx, bz, segLen, minX, maxX, minZ, maxZ, pad, skipStartDist) {
  if (!a.active) return false
  const reach = Math.hypot(a.rx, a.rz) + pad
  if (a.x + reach < minX || a.x - reach > maxX || a.z + reach < minZ || a.z - reach > maxZ) return false
  const c = Math.cos(a.angle), s = Math.sin(a.angle)
  const box = a.kind === 'pier' || a.kind === 'wreck'
  const steps = Math.max(2, Math.ceil(segLen / 0.55))
  for (let k = 1; k <= steps; k++) {
    const frac = k / steps
    if (skipStartDist > 0 && frac * segLen < skipStartDist) continue
    const px = ax + (bx - ax) * frac
    const pz = az + (bz - az) * frac
    const u = (px - a.x) * c + (pz - a.z) * s
    const v = (pz - a.z) * c - (px - a.x) * s
    const hit = box
      ? Math.abs(u) < a.rx + pad && Math.abs(v) < a.rz + pad
      : (u / (a.rx + pad)) ** 2 + (v / (a.rz + pad)) ** 2 < 1
    if (hit) return true
  }
  return false
}

// Check if direct 2D segment (ax,az)->(bx,bz) intersects any active obstacle (with hull padding).
function segmentBlocked(stage, depth, dive, ax, az, bx, bz, pad, skipStartDist = 0, ship = null) {
  let segLen = Math.hypot(bx - ax, bz - az)
  if (segLen < 0.05) return false
  // A remote star may be kilometres away after free exploration. Only scan
  // the portion we can plan now, then advance the horizon on the next check.
  if (segLen > RANGE) {
    bx = ax + (bx - ax) * RANGE / segLen
    bz = az + (bz - az) * RANGE / segLen
    segLen = RANGE
  }
  const minX = Math.min(ax, bx) - pad
  const maxX = Math.max(ax, bx) + pad
  const minZ = Math.min(az, bz) - pad
  const maxZ = Math.max(az, bz) + pad

  const hull = hullBlocker(dive, depth, ship)
  if (hull && testObstacleSegment(hull, ax, az, bx, bz, segLen, minX, maxX, minZ, maxZ, pad, skipStartDist)) {
    return true
  }

  for (const a of obstaclesAt(stage, depth, dive)) {
    if (testObstacleSegment(a, ax, az, bx, bz, segLen, minX, maxX, minZ, maxZ, pad, skipStartDist)) {
      return true
    }
  }
  return false
}

// Find nearest navigable (mask === 0) cell around (gx, gz) using expanding ring search.
function snapToClear(gx, gz) {
  const startIdx = indexOf(gx, gz)
  if (!mask[startIdx]) return startIdx
  const sx = clampX(gx), sz = clampZ(gz)
  for (let rad = 1; rad <= 16; rad++) {
    let bestIdx = -1
    let bestD2 = Infinity
    for (let dz = -rad; dz <= rad; dz++) {
      const z = sz + dz
      if (z < Z_MIN || z > Z_MAX) continue
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue
        const x = sx + dx
        if (x < X_MIN || x > X_MAX) continue
        const idx = (z - Z_MIN) * WIDTH + (x - X_MIN)
        if (!mask[idx]) {
          const d2 = dx * dx + dz * dz
          if (d2 < bestD2) {
            bestD2 = d2
            bestIdx = idx
          }
        }
      }
    }
    if (bestIdx !== -1) return bestIdx
  }
  return startIdx
}

function gridLineClear(ax, az, bx, bz) {
  const dist = Math.hypot(bx - ax, bz - az)
  const count = Math.max(1, Math.ceil(dist * 2.2))
  for (let k = 1; k <= count; k++) {
    const t = k / count
    const ix = indexOf(ax + (bx - ax) * t, az + (bz - az) * t)
    if (mask[ix]) return false
  }
  return true
}

const DIRS = [
  [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
  [-1, -1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [1, 1, SQRT2]
]

function rasterObstacle(a, clearance, softMargin) {
  if (!a.active) return
  const reach = Math.ceil(Math.hypot(a.rx, a.rz) + softMargin + 1)
  const c = Math.cos(a.angle), s = Math.sin(a.angle)
  const box = a.kind === 'pier' || a.kind === 'wreck'
  const zStart = Math.max(Z_MIN, Math.floor(a.z - reach))
  const zEnd = Math.min(Z_MAX, Math.ceil(a.z + reach))
  const xStart = Math.max(X_MIN, Math.floor(a.x - reach))
  const xEnd = Math.min(X_MAX, Math.ceil(a.x + reach))
  for (let z = zStart; z <= zEnd; z++) {
    const row = (z - Z_MIN) * WIDTH
    for (let x = xStart; x <= xEnd; x++) {
      const u = (x - a.x) * c + (z - a.z) * s
      const v = (z - a.z) * c - (x - a.x) * s
      const blocked = box
        ? Math.abs(u) < a.rx + clearance && Math.abs(v) < a.rz + clearance
        : (u / (a.rx + clearance)) ** 2 + (v / (a.rz + clearance)) ** 2 < 1
      const idx = row + (x - X_MIN)
      if (blocked) {
        mask[idx] = 1
      } else {
        const near = box
          ? Math.abs(u) < a.rx + softMargin && Math.abs(v) < a.rz + softMargin
          : (u / (a.rx + softMargin)) ** 2 + (v / (a.rz + softMargin)) ** 2 < 1
        if (near) softCost[idx] = 3
      }
    }
  }
}

// 8-way Octile A* with diagonal corner-clipping guard and soft proximity ring.
export function detour(stage, depth, dive, pos, target, ship = null) {
  X_MIN = Math.round(pos.x) - RANGE
  Z_MIN = Math.round(pos.z) - RANGE
  X_MAX = X_MIN + 2 * RANGE
  Z_MAX = Z_MIN + 2 * RANGE
  mask.fill(0)
  softCost.fill(0)

  const clearance = dive ? 1.55 : 2.45
  const softMargin = clearance + 1.8

  const hull = hullBlocker(dive, depth, ship)
  if (hull) rasterObstacle(hull, clearance, softMargin)
  for (const a of obstaclesAt(stage, depth, dive)) {
    rasterObstacle(a, clearance, softMargin)
  }

  // Preserve bearing on long legs. Leave room for detours at the far edge.
  const dx = target.x - pos.x, dz = target.z - pos.z
  const scale = Math.min(1, (RANGE - 6) / Math.max(1, Math.abs(dx), Math.abs(dz)))
  const clampedTargetX = pos.x + dx * scale
  const clampedTargetZ = pos.z + dz * scale
  const startIdx = snapToClear(pos.x, pos.z)
  const goalIdx = snapToClear(clampedTargetX, clampedTargetZ)
  const goalX = cellX(goalIdx)
  const goalZ = cellZ(goalIdx)

  gScore.fill(Infinity)
  fScore.fill(Infinity)
  parent.fill(-1)
  closed.fill(0)
  heapPos.fill(-1)

  // Indexed binary min-heap with O(log N) in-place decreaseKey (guarantees heapLen <= SIZE).
  let heapLen = 0
  function siftUp(i) {
    const node = heapNode[i]
    const f = heapF[i]
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heapF[p] <= f) break
      const pNode = heapNode[p]
      heapNode[i] = pNode
      heapF[i] = heapF[p]
      heapPos[pNode] = i
      i = p
    }
    heapNode[i] = node
    heapF[i] = f
    heapPos[node] = i
  }
  function heapPushOrDecrease(node, f) {
    const existing = heapPos[node]
    if (existing !== -1) {
      heapF[existing] = f
      siftUp(existing)
      return
    }
    const i = heapLen++
    heapNode[i] = node
    heapF[i] = f
    heapPos[node] = i
    siftUp(i)
  }
  function heapPop() {
    const top = heapNode[0]
    heapPos[top] = -1
    const lastIdx = --heapLen
    if (lastIdx > 0) {
      const lastNode = heapNode[lastIdx]
      const lastF = heapF[lastIdx]
      let i = 0
      while (true) {
        let l = (i << 1) + 1
        if (l >= lastIdx) break
        const r = l + 1
        if (r < lastIdx && heapF[r] < heapF[l]) l = r
        if (lastF <= heapF[l]) break
        const childNode = heapNode[l]
        heapNode[i] = childNode
        heapF[i] = heapF[l]
        heapPos[childNode] = i
        i = l
      }
      heapNode[i] = lastNode
      heapF[i] = lastF
      heapPos[lastNode] = i
    }
    return top
  }

  gScore[startIdx] = 0
  const startH = octile(cellX(startIdx), cellZ(startIdx), goalX, goalZ)
  fScore[startIdx] = startH
  parent[startIdx] = startIdx
  heapPushOrDecrease(startIdx, startH)

  let bestNode = startIdx
  let bestDistToGoal = startH

  while (heapLen > 0) {
    const cur = heapPop()
    if (closed[cur]) continue
    closed[cur] = 1
    if (cur === goalIdx) {
      bestNode = cur
      break
    }
    const cx = cellX(cur)
    const cz = cellZ(cur)
    const hCur = octile(cx, cz, goalX, goalZ)
    if (hCur < bestDistToGoal) {
      bestDistToGoal = hCur
      bestNode = cur
    }

    const gCur = gScore[cur]
    for (let d = 0; d < 8; d++) {
      const dx = DIRS[d][0]
      const dz = DIRS[d][1]
      const nx = cx + dx
      const nz = cz + dz
      if (nx < X_MIN || nx > X_MAX || nz < Z_MIN || nz > Z_MAX) continue
      const nextIdx = (nz - Z_MIN) * WIDTH + (nx - X_MIN)
      if (closed[nextIdx] || mask[nextIdx]) continue

      // Prevent diagonal corner clipping: both orthogonal neighbors must be passable.
      if (dx !== 0 && dz !== 0) {
        const orthoA = (cz - Z_MIN) * WIDTH + (nx - X_MIN)
        const orthoB = (nz - Z_MIN) * WIDTH + (cx - X_MIN)
        if (mask[orthoA] || mask[orthoB]) continue
      }

      const stepCost = DIRS[d][2] + softCost[nextIdx] * 0.55
      const tentativeG = gCur + stepCost
      if (tentativeG < gScore[nextIdx]) {
        parent[nextIdx] = cur
        gScore[nextIdx] = tentativeG
        const f = tentativeG + octile(nx, nz, goalX, goalZ)
        fScore[nextIdx] = f
        heapPushOrDecrease(nextIdx, f)
      }
    }
  }

  // Reconstruct raw path from start to bestNode.
  const raw = []
  let node = bestNode
  while (node !== -1) {
    raw.push({ x: cellX(node), z: cellZ(node) })
    if (node === startIdx || parent[node] === node) break
    node = parent[node]
  }
  raw.reverse()

  if (raw.length <= 1) {
    return [{ x: clampedTargetX, z: clampedTargetZ }]
  }

  // String-pull while ALWAYS preserving the final goal point.
  const simplified = [raw[0]]
  let i = 0
  while (i < raw.length - 1) {
    let furthest = i + 1
    for (let j = raw.length - 1; j > i + 1; j--) {
      if (gridLineClear(raw[i].x, raw[i].z, raw[j].x, raw[j].z)) {
        furthest = j
        break
      }
    }
    simplified.push(raw[furthest])
    i = furthest
  }

  // A projected point on a long leg can fall inside an obstacle. In that case
  // stop at the last safe cell and replan from there on the following window.
  const last = simplified[simplified.length - 1]
  if (scale === 1 || (bestNode === goalIdx && !mask[indexOf(clampedTargetX, clampedTargetZ)])) {
    if (Math.hypot(last.x - clampedTargetX, last.z - clampedTargetZ) > 0.35) {
      simplified.push({ x: clampedTargetX, z: clampedTargetZ })
    } else {
      last.x = clampedTargetX
      last.z = clampedTargetZ
    }
  }

  // Drop leading cells right on top of current position so path[0] is immediately actionable.
  const minStep = dive ? 1.15 : 1.65
  while (simplified.length > 1 && Math.hypot(simplified[0].x - pos.x, simplified[0].z - pos.z) < minStep) {
    simplified.shift()
  }

  // Never emit a degenerate single waypoint sitting right at pos while target is still away.
  if (
    simplified.length === 1 &&
    Math.hypot(simplified[0].x - pos.x, simplified[0].z - pos.z) < minStep &&
    Math.hypot(target.x - pos.x, target.z - pos.z) > minStep
  ) {
    const sx = clampX(pos.x), sz = clampZ(pos.z)
    let escape = null
    let escapeScore = Infinity
    for (let rad = 3; rad <= 12 && !escape; rad++) {
      for (let dz = -rad; dz <= rad; dz++) {
        const z = sz + dz
        if (z < Z_MIN || z > Z_MAX) continue
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue
          const x = sx + dx
          if (x < X_MIN || x > X_MAX) continue
          if (mask[(z - Z_MIN) * WIDTH + (x - X_MIN)]) continue
          if (Math.hypot(x - pos.x, z - pos.z) < minStep) continue
          const score = Math.hypot(x - goalX, z - goalZ)
          if (score < escapeScore) {
            escapeScore = score
            escape = { x, z }
          }
        }
      }
    }
    simplified[0] = escape ?? { x: clampedTargetX, z: clampedTargetZ }
  }

  return simplified
}

// Choose a clear underwater depth offset during stall recovery instead of blindly forcing 4m.
function pickClearDepth(stage, depth, pos, target, ship = null) {
  const maxDepth = biomes[stage]?.depth ?? 12
  const targetDepth = target.y !== undefined ? -target.y : depth
  const candidates = [
    Math.max(1.9, depth - 3.5),
    Math.min(maxDepth - 1.4, depth + 3.5),
    Math.max(1.9, Math.min(maxDepth - 1.4, (targetDepth + depth) * 0.5)),
    Math.max(1.9, Math.min(maxDepth - 1.4, targetDepth)),
    Math.min(4.8, maxDepth * 0.5),
    1.9
  ]
  for (let i = 0; i < candidates.length; i++) {
    const d = candidates[i]
    if (!segmentBlocked(stage, d, true, pos.x, pos.z, target.x, target.z, 1.45, 0, ship)) {
      return d
    }
  }
  return candidates[0]
}

export function computeAutopilot({
  phase,
  dive,
  submarine = false,
  pos,
  depth = 0,
  verticalSpeed = 0,
  heading = 0,
  aim,
  target,
  ship = null
}) {
  if (dive && phase === 'return') {
    if (ship && Math.hypot(pos.x - ship.position.x, pos.z - ship.position.z) < 3.2 && depth < 2.5) {
      const ex = pos.x - ship.position.x
      const ez = pos.z - ship.position.z
      const escapeBearing = Math.hypot(ex, ez) > 0.05 ? Math.atan2(ex, -ez) : heading + Math.PI * 0.5
      const error = Math.atan2(Math.sin(escapeBearing - heading), Math.cos(escapeBearing - heading))
      return { throttle: 0.85, correction: error, verticalInput: -1 }
    }
    if (depth > 0.12 && verticalSpeed > -0.22) {
      return { throttle: 0.85, correction: 0.65, verticalInput: -1 }
    }
    return { throttle: 0, correction: 0, verticalInput: -1 }
  }

  const dx = aim.x - pos.x
  const dz = aim.z - pos.z
  const aimDist = Math.hypot(dx, dz)
  const bearing = Math.atan2(dx, -dz)
  const error = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading))
  const isFinalGoal = !target || Math.hypot(aim.x - target.x, aim.z - target.z) < 0.25

  if (!dive) {
    // Keep steady steerage flow even through sharp turns so rudder authority never stalls.
    const align = 0.36 + 0.64 * Math.max(0, Math.cos(error))
    const targetDist = target ? Math.hypot(target.x - pos.x, target.z - pos.z) : aimDist
    const approach = isFinalGoal ? Math.max(0.48, Math.min(1, targetDist * 0.32)) : 1
    return { throttle: approach * align, correction: error, verticalInput: 0 }
  }

  const align = 0.30 + 0.70 * Math.max(0, Math.cos(error))
  const approach = isFinalGoal ? Math.max(0.28, Math.min(1, aimDist * 0.72)) : 1
  const turnLimit = submarine ? 2.15 : 2.85
  return {
    throttle: aimDist > 0.14 ? approach * align : 0,
    correction: aimDist > 0.12 ? error : 0,
    verticalInput: 0,
    turnLimit
  }
}

export function pilot() {
  let waypoint = null
  let path = []
  let best = Infinity
  let stall = 0
  let checkTimer = 0
  let overrideDepth = null

  return (stage, dive, pos, depth, target, dt, ship = null) => {
    if (!target) {
      waypoint = null
      path = []
      best = Infinity
      stall = 0
      checkTimer = 0
      overrideDepth = null
      return null
    }

    const targetChanged = target !== waypoint
    if (targetChanged) {
      waypoint = target
      path = []
      stall = 0
      best = Infinity
      checkTimer = 0
      overrideDepth = null
    }

    const range = p => Math.hypot(p.x - pos.x, p.z - pos.z)
    const reachDist = dive ? 1.1 : 1.7
    while (path.length && range(path[0]) < reachDist) {
      path.shift()
      best = Infinity
      stall = 0
    }

    const activeDepth = overrideDepth !== null ? overrideDepth : depth
    const losPad = dive ? 1.45 : 2.25
    const nextGoal = path[0] ?? target

    // Proactive line-of-sight clearance check on target change or every 0.35s BEFORE colliding!
    // Never reset stall/best on periodic checks so wedged vessels reliably trigger stall recovery.
    checkTimer += dt
    if (targetChanged || checkTimer >= 0.35) {
      checkTimer = 0
      const skipMargin = !targetChanged && path.length > 0 ? losPad * 0.55 : 0
      if (segmentBlocked(stage, activeDepth, dive, pos.x, pos.z, nextGoal.x, nextGoal.z, losPad, skipMargin, ship)) {
        path = detour(stage, activeDepth, dive, pos, target, ship)
        while (path.length > 1 && range(path[0]) < reachDist) path.shift()
        if (targetChanged) {
          best = Infinity
          stall = 0
        }
      }
    }

    const goalPt = path[0] ?? target
    const goalY = path.length ? -activeDepth : (target.y ?? -depth)
    const dist = dive
      ? Math.hypot(goalPt.x - pos.x, goalPt.z - pos.z, goalY + depth)
      : range(goalPt)
    if (dist < best - 0.22) {
      best = dist
      stall = 0
    } else {
      stall += dt
    }

    // Smart stall recovery if jammed despite proactive planning.
    if (stall > 1.35) {
      if (dive) {
        overrideDepth = pickClearDepth(stage, depth, pos, target, ship)
      }
      path = detour(stage, overrideDepth !== null ? overrideDepth : depth, dive, pos, target, ship)
      while (path.length > 1 && range(path[0]) < reachDist) path.shift()
      stall = 0
      best = Infinity
    }

    if (overrideDepth !== null && range(target) < 2.2) {
      overrideDepth = null
    }

    const aim = path[0] ?? target
    const aimY = overrideDepth !== null ? -overrideDepth : target.y
    return { x: aim.x, z: aim.z, y: aimY }
  }
}
