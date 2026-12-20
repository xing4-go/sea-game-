import { Vector3, MathUtils } from 'three'
import { seeded } from './rng.js'
import { ground, getUnderwaterRoute } from './routes.js'

const cellSize = 18, width = 7
const gridSlots = width * width
export const schoolSlots = gridSlots + 12
export const groupLimit = 108 // Up to 23 sardines per cell at the old 1×, scaled to 4.5×.
const mod = n => ((n % width) + width) % width
const { sin, cos, hypot } = Math

// Slot identities wrap outside the visible range. Positions and phases come
// from world coordinates, never from the player's heading or speed.
export function fishGrounds() {
  const slots = Array.from({ length: schoolSlots }, (_, id) => ({ id, center: new Vector3() }))
  let previous = -1, path, bounds
  const offset = new Vector3()
  function clearance(x, y, z) {
    offset.setScalar(0)
    let best = 81
    if (x < bounds.left || x > bounds.right || z < bounds.near || z > bounds.far) return 9
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
      const t = MathUtils.clamp(((x-a.x)*dx + (y-a.y)*dy + (z-a.z)*dz) /
        Math.max(.001, dx*dx + dy*dy + dz*dz), 0, 1)
      const u = x - a.x - dx*t, v = y - a.y - dy*t, w = z - a.z - dz*t
      const d = u*u + v*v + w*w
      if (d < best) {
        best = d
        offset.set(u,v,w)
      }
    }
    return Math.sqrt(best)
  }
  function update(stage, zone, observer, t) {
    const reset = previous !== stage
    if (reset) {
      previous = stage
      const { start, pearls, finish } = getUnderwaterRoute(stage)
      path = [start, ...pearls, finish]
      // Small schools patrol the visible shoulders of the trail. Follow the
      // local tangent through depth changes, alternating sides at each bend.
      const bands = stage === 3 ? 0 : stage === 4 ? 12 : 6
      for (let i = 0; i < schoolSlots-gridSlots; i++) {
        const cell = slots[gridSlots+i]
        cell.range = Infinity
        cell.anchor = null
        if (i >= bands) continue
        const k = 1 + Math.floor((i+.55) * pearls.length / bands)
        cell.anchor = path[k]
        cell.tangent = path[k+1].clone().sub(path[k-1]).normalize()
        cell.normal = new Vector3(cell.tangent.z,0,-cell.tangent.x).normalize().multiplyScalar(i%2 ? -1 : 1)
        cell.population = stage === 0 ? 3 : 4
        cell.coverage = 1
        cell.phase = i*2.4 + stage
      }
      const x = path.map(p => p.x), z = path.map(p => p.z)
      bounds = { left: Math.min(...x)-9, right: Math.max(...x)+9, near: Math.min(...z)-9, far: Math.max(...z)+9 }
    }
    for (let i=gridSlots; i<schoolSlots; i++) {
      const cell = slots[i]
      if (!cell.anchor) continue
      cell.reset = reset
      const a = cell.phase + t*(.29+.02*(i%4))
      const p = cell.center.copy(cell.anchor)
        .addScaledVector(cell.tangent, 3.1*sin(a))
        .addScaledVector(cell.normal, stage === 4 ? 3.58+.43*cos(a*.8) : 4.65+.64*cos(a*.8))
      p.y = MathUtils.clamp(p.y+.65*sin(a*1.3), ground(p.x,p.z)-zone.depth-1.2, -2.1)
      cell.range = hypot(p.x-observer.x,p.z-observer.z)
    }
    const cx = Math.floor(observer.x / cellSize), cz = Math.floor(observer.z / cellSize)
    for (let x = cx - 3; x <= cx + 3; x++) for (let z = cz - 3; z <= cz + 3; z++) {
      const cell = slots[mod(x) + width * mod(z)]
      cell.reset = reset || cell.x !== x || cell.z !== z
      if (cell.reset) {
        const rng = seeded('shoal/' + stage + '/' + x + '/' + z)
        cell.x = x
        cell.z = z
        cell.homeX = (x + .18 + .64 * rng()) * cellSize
        cell.homeZ = (z + .18 + .64 * rng()) * cellSize
        cell.phase = rng() * 6.283
        cell.rate = .145 + .095 * rng()
        cell.depth = 2.6 + (zone.depth - 3) * rng()
        cell.radius = (zone.terrain === 'garden' ? 3.6 : 6) + rng() * 3
        cell.population = Math.round(zone.fish / 16 * (.72 + .53 * rng()))
      }
      const phase = cell.phase + t * cell.rate
      const p = cell.center
      p.set(cell.homeX + cell.radius * sin(phase), -cell.depth + 1.7 * cos(phase * .73),
        cell.homeZ + cell.radius * cos(phase * .81 + cell.phase))
      // Steer the whole school around the route; a second, narrower margin
      // handles individual fish cutting a corner while the formation turns.
      const gap = clearance(p.x, p.y, p.z)
      const margin = stage === 3 ? 8 : stage === 4 ? 4.35 : 5.7
      if (gap < margin) {
        const side = cell.homeX < p.x - offset.x ? -1 : 1
        offset.x += side * Math.max(0, 1.5 - gap)
        p.addScaledVector(offset.normalize(), (margin - gap) * .93)
      }
      p.y = MathUtils.clamp(p.y, ground(p.x,p.z) - zone.depth - 1.2, -2.1)
      cell.range = hypot(p.x-observer.x, p.z-observer.z)
      cell.coverage = .48 + .52 * MathUtils.smoothstep(gap, 2, 9)
    }
    return slots
  }
  return { update, clearance, offset }
}
