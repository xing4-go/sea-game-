import { Vector3 } from 'three'

// All animals navigate in seabed coordinates. Sample the animated extremities
// once per frame so turning, breathing and fin kicks share the rendered pose.
const probes = [], delta = new Vector3(), point = new Vector3(), origin = new Vector3()
let dt = 0
export function trackDiver(swimmer, bed, step) {
  dt = step
  swimmer.updateMatrixWorld(true)
  const parts = swimmer.userData.contacts
  for (let i = 0; i < parts.length; i++) {
    const [node, z, radius] = parts[i]
    const probe = probes[i] ??= { p: new Vector3() }
    probe.p.set(0, 0, z).applyMatrix4(node.matrixWorld).sub(bed.position)
    probe.r = radius
  }
  probes.length = parts.length
}

// Path-driven animals retain a decaying displacement. Free swimmers (whale
// and individual fish) integrate the corrected position into their next step.
export function avoidDiver(body, shape, reach, pathDriven = true) {
  const p = body.position
  origin.copy(p)
  let drift
  if (pathDriven) {
    drift = body.userData.drift ??= new Vector3()
    p.add(drift.multiplyScalar(Math.exp(-dt * 1.65)))
  }
  if (!probes.length || p.distanceToSquared(probes[0].p) > (reach + 2.6) ** 2) return
  const scale = body.scale.x
  for (let pass = 0; pass < 8; pass++) {
    let overlap = false
    for (const [x, y, z, radius, joint] of shape) {
      point.set(x, y, z)
      if (joint) point.applyQuaternion(joint.quaternion).add(joint.position)
      point.multiplyScalar(scale).applyQuaternion(body.quaternion).add(p)
      for (const probe of probes) {
        delta.subVectors(point, probe.p)
        const gap = radius * scale + probe.r + 0.055
        const d2 = delta.lengthSq()
        if (d2 >= (gap + 0.65) ** 2) continue
        const distance = Math.sqrt(d2)
        const depth = gap - distance
        if (depth > 0.0001) overlap = true
        if (pass && depth <= 0) continue
        const push = Math.max(0, depth, (depth + 0.65) * (1 - Math.exp(-dt * 2.6)))
        if (distance < 0.00001) delta.set(1, 0, 0)
        else delta.divideScalar(distance)
        p.addScaledVector(delta, push)
        point.addScaledVector(delta, push)
      }
    }
    if (!overlap) break
  }
  if (drift) drift.subVectors(p, origin)
}
