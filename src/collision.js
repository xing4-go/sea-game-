import { Quaternion, Vector3, MathUtils } from 'three'
import { biomes } from './biomes.js'
import { nearAnimal, nearAnimatedDiver } from './encounters.js'

const solids = biomes.map(() => [])
const clamp = MathUtils.clamp
const boat = [[-2.17, 0.24, 0, -0.57], [-1.48, 0.56], [-0.83, 0.91], [0, 1.04], [0.83, 0.91], [1.48, 0.56]]
const diver = [[-1.24, 0.27], [-0.81, 0.31], [-0.44, 0.35], [0, 0.39], [0.47, 0.41], [0.82, 0.27]]
// [longitudinal offset, radius, lateral offset]. The two propeller pods
// widen the hull without inflating its vertical clearance.
const subHull = [[-.636, .28], [-.29, .36], [0, .38], [.32, .38], [.646, .31],
  [-.39, .156, -.35], [-.39, .156, .35], [-.08, .156, -.35], [-.08, .156, .35]]

// Geometry and chart share one world-space registry. Positive y is up.
export function obstacle(stage, kind, x, z, rx, rz, low, high, angle = 0) {
  const a = { kind, x, z, rx, rz, low, high, angle, c: Math.cos(angle), s: Math.sin(angle) }
  a.extent = Math.hypot(rx, rz)
  a.box = kind === 'pier' || kind === 'wreck'
  solids[stage].push(a)
  return a
}

// Preserve the list reference held by navigation and the chart.
export function syncReefs(stage, reefs) {
  const list = solids[stage]
  let n = 0
  for (const item of list) if (!item.streamed) list[n++] = item
  list.length = n
  for (const r of reefs) {
    obstacle(stage, 'rock', r.x, r.z, r.rx, r.rz, r.low, r.high).streamed = true
  }
}

export function branch(stage, kind, start, end, r) {
  const axis = end.clone().sub(start)
  const dx = axis.x, dz = axis.z
  const a = obstacle(
    stage, kind,
    (start.x + end.x) / 2, (start.z + end.z) / 2,
    Math.hypot(dx, dz) / 2 + r, r,
    Math.min(start.y, end.y) - r, Math.max(start.y, end.y) + r,
    Math.atan2(dz, dx)
  )
  a.segment = { start: start.clone(), axis, lengthSq: Math.max(1e-8, axis.lengthSq()), r }
  return a
}

export function resetObstacles(stage) {
  if (stage === undefined) {
    for (let i = 0; i < solids.length; i++) solids[i].length = 0
  } else if (solids[stage]) {
    solids[stage].length = 0
  }
}

export function getObstacles(stage) {
  return solids[stage] ?? []
}

export function* obstaclesAt(stage, depth, dive) {
  const y = -depth
  const list = solids[stage]
  if (!list) return
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (!dive && a.high < -1.15) continue
    const margin = dive ? 0.39 : 1.04
    const active = y >= a.low - margin && y <= a.high + margin
    if (!active && a.segment) continue
    let factor = 1
    if (active && !a.box && !a.segment) {
      const span = Math.max(1e-5, a.high - a.low)
      const mid = (a.low + a.high) * 0.5
      const yClosest = clamp(mid, y - margin, y + margin)
      const v = clamp((2 * yClosest - a.low - a.high) / span, -1, 1)
      factor = Math.max(0.17, Math.sqrt(Math.max(0, 1 - v * v)))
    }
    yield { kind: a.kind, x: a.x, z: a.z, rx: a.rx * factor, rz: a.rz * factor, angle: a.angle, active }
  }
}

// Reusable scratch objects to guarantee zero per-frame allocations in hot loops.
const normal = new Vector3()
const point = new Vector3()
const velocity = new Vector3()
const center = new Vector3()
const nearby = []
const impactScratch = { strength: 0, side: 0, kind: '' }
const resultScratch = { depth: 0, verticalSpeed: 0, impact: impactScratch }
const queryVec = new Vector3()

// Return penetration and write a unit separation normal. Roots use the actual
// curved model's centreline. A submerged player can swim above and below beams.
function penetration(p, r, a) {
  if (a.segment) {
    const { axis, start, lengthSq, r: radius } = a.segment
    normal.subVectors(p, start)
    const t = clamp(normal.dot(axis) / lengthSq, 0, 1)
    normal.addScaledVector(axis, -t)
    const length = normal.length()
    if (length < 0.00001) normal.set(1, 0, 0)
    else normal.multiplyScalar(1 / length)
    return radius + r - length
  }
  const dx = p.x - a.x, dz = p.z - a.z
  const x = dx * a.c + dz * a.s, z = -dx * a.s + dz * a.c
  const y = p.y - (a.low + a.high) * 0.5, ry = Math.max(1e-5, (a.high - a.low) * 0.5)
  let overlap
  if (a.box) {
    normal.set(x - clamp(x, -a.rx, a.rx), y - clamp(y, -ry, ry), z - clamp(z, -a.rz, a.rz))
    const len = normal.length()
    if (len >= r) return 0
    if (len < 0.00001) {
      const fx = a.rx - Math.abs(x), fy = ry - Math.abs(y), fz = a.rz - Math.abs(z)
      const near = Math.min(fx, fy, fz)
      if (near === fx) normal.set(Math.sign(x) || 1, 0, 0)
      else if (near === fy) normal.set(0, Math.sign(y) || 1, 0)
      else normal.set(0, 0, Math.sign(z) || 1)
      overlap = near + r
    } else {
      normal.multiplyScalar(1 / len)
      overlap = r - len
    }
  } else {
    const u = a.rx + r, v = ry + r, w = a.rz + r
    const f = (x * x) / (u * u) + (y * y) / (v * v) + (z * z) / (w * w)
    if (f >= 1) return 0
    normal.set(x / (u * u), y / (v * v), z / (w * w))
    const len = normal.length()
    if (!len) normal.set(1, 0, 0)
    else normal.multiplyScalar(1 / len)
    overlap = len ? (1 - f) / (len * (1 + Math.sqrt(f))) : u
  }
  const nx = normal.x, nz = normal.z
  normal.x = nx * a.c - nz * a.s
  normal.z = nx * a.s + nz * a.c
  return overlap
}

// Compute exact clearance distance from a point to a single obstacle.
// Positive means clear; negative means inside the obstacle.
export function obstacleDistance(x, y, z, a, horizontalOnly = false) {
  if (a.segment) {
    const { axis, start, lengthSq, r } = a.segment
    queryVec.set(x - start.x, y - start.y, z - start.z)
    const t = clamp(queryVec.dot(axis) / lengthSq, 0, 1)
    queryVec.addScaledVector(axis, -t)
    if (horizontalOnly) return Math.hypot(queryVec.x, queryVec.z) - r
    return queryVec.length() - r
  }
  const dx = x - a.x, dz = z - a.z
  const lx = dx * a.c + dz * a.s
  const lz = -dx * a.s + dz * a.c
  const cy = (a.low + a.high) * 0.5
  const ry = Math.max(1e-5, (a.high - a.low) * 0.5)
  const ly = horizontalOnly ? 0 : (y - cy)

  if (a.box) {
    const ox = Math.abs(lx) - a.rx
    const oz = Math.abs(lz) - a.rz
    if (horizontalOnly) {
      if (ox > 0 || oz > 0) return Math.hypot(Math.max(0, ox), Math.max(0, oz))
      return Math.max(ox, oz)
    }
    const oy = Math.abs(ly) - ry
    if (ox > 0 || oy > 0 || oz > 0) {
      return Math.hypot(Math.max(0, ox), Math.max(0, oy), Math.max(0, oz))
    }
    return Math.max(ox, oy, oz)
  }

  // Ellipsoid clearance via exact sphere-expansion threshold.
  const rx = a.rx, rz = a.rz
  const f0 = horizontalOnly
    ? (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz)
    : (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) + (lz * lz) / (rz * rz)
  if (f0 <= 1) {
    const minR = horizontalOnly ? Math.min(rx, rz) : Math.min(rx, ry, rz)
    return (Math.sqrt(f0) - 1) * minR
  }
  // Binary search exact R where point lies on expanded ellipsoid surface.
  let lo = 0
  let hi = horizontalOnly ? Math.hypot(lx, lz) : Math.hypot(lx, ly, lz)
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5
    const u = rx + mid, w = rz + mid
    const f = horizontalOnly
      ? (lx * lx) / (u * u) + (lz * lz) / (w * w)
      : (lx * lx) / (u * u) + (ly * ly) / ((ry + mid) * (ry + mid)) + (lz * lz) / (w * w)
    if (f > 1) lo = mid
    else hi = mid
  }
  return lo
}

export function minClearanceAt(stage, x, y, z, dive) {
  const list = solids[stage]
  if (!list || !list.length) return Infinity
  let minD = Infinity
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (!dive) {
      // Surface vessels check obstacles that protrude into the surface slice.
      if (a.high < -1.1 || a.low > 1.8) continue
      const d = obstacleDistance(x, 0, z, a, true)
      if (d < minD) minD = d
    } else {
      const d = obstacleDistance(x, y, z, a, false)
      if (d < minD) minD = d
    }
  }
  return minD
}

const inverseHull = new Quaternion(), local = new Vector3()

// The boat is anchored during dives. Work in its pitching and rolling frame.
function hullContact(point, radius, ship) {
  local.subVectors(point, ship.position).applyQuaternion(inverseHull)
  const r = radius + 0.14
  // Include the submerged rudder blade aft of the keel.
  if (local.z > 1.82 && local.y < 0.55) {
    normal.set(local.x, local.y - clamp(local.y, -0.59, 0.26), local.z - 2.13)
    const distance = normal.length()
    if (distance < r + 0.24) {
      if (distance < 1e-6) normal.set(1, 0, 0)
      else normal.divideScalar(distance)
      normal.applyQuaternion(ship.quaternion)
      return r + 0.24 - distance
    }
  }
  const bottom = local.y + 0.37 + r
  if (bottom <= 0 || local.y > 0.79 + r) return 0
  const a = 1.04 + r, b = 2.21 + r
  const radial = Math.hypot(local.x / a, local.z / b)
  if (radial >= 1) return 0
  normal.set(local.x / (a*a), 0, local.z / (b*b))
  const side = radial > 1e-6 ? (1 - radial) * radial / normal.length() : a
  if (bottom < side) normal.set(0, -1, 0)
  else if (radial < 1e-6) normal.set(1, 0, 0)
  else normal.normalize()
  normal.applyQuaternion(ship.quaternion)
  return Math.min(bottom, side)
}

export function moveBody({ pos, vel, depth, verticalSpeed, heading, oldHeading, stage, dive, dt, ground, tilt = 0, oldTilt = 0, ship, submarine = false, animated = false }) {
  const bedBase = biomes[stage].depth + 3
  const safetyMaxDepth = bedBase + 4
  const anchored = dive && ship && depth < 5 && Math.hypot(ship.position.x - pos.x, ship.position.z - pos.z) < 7
  if (anchored) inverseHull.copy(ship.quaternion).invert()
  const hullY = !dive && ship ? ship.position.y + 0.2 : 0
  const probes = dive ? (submarine ? subHull : diver) : boat
  const list = solids[stage]
  nearby.length = 0
  if (list) {
    const yNow = hullY - depth
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (
        Math.abs(a.x - pos.x) < a.extent + 4.5 &&
        Math.abs(a.z - pos.z) < a.extent + 4.5 &&
        yNow >= a.low - 2.5 &&
        yNow <= a.high + 2.5
      ) {
        nearby.push(a)
      }
    }
  }

  const turn = Math.atan2(Math.sin(heading - oldHeading), Math.cos(heading - oldHeading))
  velocity.set(vel.x, dive ? -verticalSpeed : 0, vel.z)
  const steps = Math.max(1, Math.ceil((velocity.length() * dt + Math.abs(turn) * 2 + Math.abs(tilt - oldTilt) * 1.3) / 0.14))
  center.set(pos.x, -depth, pos.z)
  impactScratch.strength = 0
  impactScratch.side = 0
  impactScratch.kind = ''

  function separate(amount, kind) {
    if (!dive) {
      const lateral = Math.hypot(normal.x, normal.z)
      if (lateral < 0.001) return
      normal.set(normal.x / lateral, 0, normal.z / lateral)
      amount /= Math.max(0.35, lateral)
    }
    center.addScaledVector(normal, amount + 0.0001)
    const closing = -velocity.dot(normal)
    if (closing <= 0) return
    if (closing > impactScratch.strength) {
      impactScratch.strength = closing
      impactScratch.kind = kind
      impactScratch.side = normal.x * Math.cos(heading) + normal.z * Math.sin(heading)
    }
    // Damp only the incoming component so glancing contact slides along the wall.
    velocity.addScaledVector(normal, closing * (closing > 1.3 ? 1.12 : 1))
  }

  for (let i = 1; i <= steps; i++) {
    const frac = i / steps
    const angle = oldHeading + turn * frac
    const pitch = !dive && ship ? ship.rotation.x : oldTilt + (tilt - oldTilt) * frac
    const cosPitch = Math.cos(pitch)
    const sx = Math.sin(angle) * cosPitch
    const cz = Math.cos(angle) * cosPitch
    const sy = Math.sin(pitch)
    center.addScaledVector(velocity, dt / steps)

    for (let pass = 0; pass < 4; pass++) {
      let changed = false
      if (animated) {
        const overlap = nearAnimatedDiver(center, normal)
        if (overlap > 0) {
          separate(overlap, 'animal')
          changed = true
        }
      }
      for (let pIdx = 0; pIdx < probes.length; pIdx++) {
        const offset = probes[pIdx][0]
        const r = probes[pIdx][1]
        const side = probes[pIdx][2] ?? 0
        const px = offset * sx + side * Math.cos(angle)
        const pz = -offset * cz + side * Math.sin(angle)
        const py = hullY + offset * sy + (probes[pIdx][3] ?? 0)
        point.set(center.x + px, center.y + py, center.z + pz)
        if (dive) {
          const animalOverlap = nearAnimal(point, r, normal)
          if (animalOverlap > 0) {
            separate(animalOverlap, 'animal')
            point.set(center.x + px, center.y + offset * sy, center.z + pz)
            changed = true
          }
          if (anchored) {
            const amount = hullContact(point, Math.max(r, 0.52), ship)
            if (amount > 0) {
              separate(amount, 'hull')
              changed = true
            }
          }
          const floor = ground(point.x, point.z) - bedBase
          if (point.y < floor + r + 0.05) {
            normal.set(0, 1, 0)
            separate(floor + r + 0.05 - point.y, 'sand')
            changed = true
          }
        }
        for (let k = 0; k < nearby.length; k++) {
          const a = nearby[k]
          point.set(center.x + px, center.y + py, center.z + pz)
          if (
            point.y + r < a.low ||
            point.y - r > a.high ||
            Math.abs(point.x - a.x) > a.extent + r ||
            Math.abs(point.z - a.z) > a.extent + r
          ) continue
          const amount = penetration(point, r, a)
          if (amount > 0) {
            separate(amount, a.kind)
            changed = true
          }
        }
      }
      center.y = dive ? clamp(center.y, -safetyMaxDepth, 0) : 0
      if (!changed) break
    }
  }

  pos.set(center.x, 0, center.z)
  vel.set(velocity.x, 0, velocity.z)
  resultScratch.depth = -center.y
  resultScratch.verticalSpeed = -velocity.y
  return resultScratch
}
