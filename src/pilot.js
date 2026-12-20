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

// Check if direct 2D segment (ax,az)->(bx,bz) intersects any active obstacle (with hull padding).
function segmentBlocked(stage, depth, dive, ax, az, bx, bz, pad, skipStartDist = 0) {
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

  for (const a of obstaclesAt(stage, depth, dive)) {
    if (!a.active) continue
    const reach = Math.hypot(a.rx, a.rz) + pad
    if (a.x + reach < minX || a.x - reach > maxX || a.z + reach < minZ || a.z - reach > maxZ) continue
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

// 8-way Octile A* with diagonal corner-clipping guard and soft proximity ring.
export function detour(stage, depth, dive, pos, target) {
  X_MIN = Math.round(pos.x) - RANGE
  Z_MIN = Math.round(pos.z) - RANGE
  X_MAX = X_MIN + 2 * RANGE
  Z_MAX = Z_MIN + 2 * RANGE
  mask.fill(0)
  softCost.fill(0)

  const clearance = dive ? 1.55 : 2.45
  const softMargin = clearance + 1.8

  for (const a of obstaclesAt(stage, depth, dive)) {
    if (!a.active) continue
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

  // Drop the start cell if it sits right at current position so path[0] is immediately an actionable waypoint.
  if (simplified.length > 1 && Math.hypot(simplified[0].x - pos.x, simplified[0].z - pos.z) < 1.15) {
    simplified.shift()
  }

  return simplified
}

// Choose a clear underwater depth offset during stall recovery instead of blindly forcing 4m.
function pickClearDepth(stage, depth, pos, target) {
  const maxDepth = biomes[stage]?.depth ?? 12
  const candidates = [
    Math.max(2.5, depth - 3.5),
    Math.min(maxDepth - 1.5, depth + 3.5),
    Math.max(2.5, Math.min(maxDepth - 1.5, (-target.y + depth) * 0.5)),
    Math.min(4.5, maxDepth * 0.5)
  ]
  for (let i = 0; i < candidates.length; i++) {
    const d = candidates[i]
    if (!segmentBlocked(stage, d, true, pos.x, pos.z, target.x, target.z, 1.45)) {
      return d
    }
  }
  return candidates[0]
}

export function pilot() {
  let waypoint = null
  let path = []
  let best = Infinity
  let stall = 0
  let checkTimer = 0
  let overrideDepth = null

  return (stage, dive, pos, depth, target, dt) => {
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
    while (path.length && range(path[0]) < 1.1) {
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
      if (segmentBlocked(stage, activeDepth, dive, pos.x, pos.z, nextGoal.x, nextGoal.z, losPad, skipMargin)) {
        path = detour(stage, activeDepth, dive, pos, target)
        if (targetChanged) {
          best = Infinity
          stall = 0
        }
      }
    }

    const dist = range(path[0] ?? target)
    if (dist < best - 0.26 || dist < 1.2) {
      best = dist
      stall = 0
    } else {
      stall += dt
    }

    // Smart stall recovery if jammed despite proactive planning.
    if (stall > 1.35) {
      if (dive) {
        overrideDepth = pickClearDepth(stage, depth, pos, target)
      }
      path = detour(stage, overrideDepth !== null ? overrideDepth : depth, dive, pos, target)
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
