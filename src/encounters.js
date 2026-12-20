import { Vector3 } from 'three'

// All animals navigate in seabed coordinates. Sample the animated extremities
// once per frame so turning, breathing and fin kicks share the rendered pose.
const probes = [], delta = new Vector3(), point = new Vector3(), origin = new Vector3()
let dt = 0
const playerMotion = new Vector3(), previous = new Vector3()
const contactNormal = new Vector3(), flow = new Vector3()
const animalProbes = []
const echoes = []
let echoCount = 0, bedY = 0

// Reuse the moving animal positions, including instanced fish, for sonar.
function trackEcho(body, size) {
  const echo = echoes[echoCount++] ??= { position: new Vector3() }
  echo.position.copy(body.position)
  echo.position.y += bedY
  echo.size = size
}

export function forEachEcho(visit) {
  for (let i = 0; i < echoCount; i++) visit(echoes[i].position, echoes[i].size)
}
let sampleCount = 0, contact = 0, observed = false

// Consume the last rendered pose before integrating the terrain collision step.
export function applyAnimalCurrent(vel, verticalSpeed, dive, seconds) {
  if (!dive) {
    observed = false
    contact = sampleCount = 0
    flow.setScalar(0)
    return verticalSpeed
  }
  if (contact > 0) {
    const closing = vel.dot(contactNormal) - verticalSpeed * contactNormal.y
    const slow = 1 - Math.exp(-seconds * 14 * contact)
    if (closing < 0) {
      vel.x -= closing * contactNormal.x * slow
      vel.z -= closing * contactNormal.z * slow
      verticalSpeed += closing * contactNormal.y * slow
    }
    const tangent = vel.x * contactNormal.z - vel.z * contactNormal.x >= 0 ? 1 : -1
    const slide = contact * tangent * (0.55 + Math.max(0, -closing) * 0.27)
    flow.x += (contactNormal.x * contact + slide * contactNormal.z - flow.x) * slow
    flow.z += (contactNormal.z * contact - slide * contactNormal.x - flow.z) * slow
    flow.y += (contactNormal.y * contact - flow.y) * slow
  } else flow.multiplyScalar(Math.exp(-seconds * 9))
  const strength = 1 - Math.exp(-seconds * 7)
  vel.x += strength * flow.x
  vel.z += strength * flow.z
  return verticalSpeed - strength * flow.y
}

export function nearAnimal(center, radius, normal) {
  let best = 0
  for (let i = 0; i < sampleCount; i++) {
    const probe = animalProbes[i]
    const gap = radius + probe.radius
    const d2 = center.distanceToSquared(probe.center)
    if (d2 >= gap * gap) continue
    const distance = Math.sqrt(d2)
    if (gap - distance <= best) continue
    best = gap - distance
    if (distance < 1e-6) normal.set(1, 0, 0)
    else normal.subVectors(center, probe.center).divideScalar(distance)
  }
  return best
}

// Resolve a fast tail beat against the current fin and hand pose before
// rendering. The terrain solver can move the whole pose during each pass.
export function nearAnimatedDiver(center, normal) {
  if (!sampleCount || contact <= 0) return 0
  let best = 0
  for (const probe of probes) {
    point.copy(probe.p).sub(previous).add(center)
    point.y += bedY
    const overlap = nearAnimal(point, probe.r, delta)
    if (overlap > best) {
      best = overlap
      normal.copy(delta)
    }
  }
  return best
}

export function hasCloseContact() {
  return contact > 0
}

export function forecastDiver(target) {
  if (observed) target.addScaledVector(playerMotion, 0.42)
}

export function trackDiver(swimmer, bed, step) {
  dt = step
  echoCount = 0
  bedY = bed.position.y
  contact = sampleCount = 0
  playerMotion.subVectors(swimmer.position, previous).divideScalar(Math.max(0.001, dt)).clampLength(0, 6)
  if (!observed) playerMotion.setScalar(0)
  previous.copy(swimmer.position)
  observed = true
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

// Sample moving fins and tails rather than moving an entire whale to handle
// each fingertip overlap. Heavy animals take only a bounded share of the impulse.
export function displaceDiver(body, shape, bed, reach, weight, wake = 1.6) {
  trackEcho(body, reach)
  if (!probes.length || body.position.distanceToSquared(probes[0].p) > (reach + 4) ** 2) return
  let deepest = 0
  const recoil = body.userData.recoil ??= new Vector3()
  for (const [x, y, z, radius, joint] of shape) {
    point.set(x, y, z)
    if (joint) point.applyQuaternion(joint.quaternion).add(joint.position)
    point.multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(body.position)
    const sphere = animalProbes[sampleCount++] ??= { center: new Vector3() }
    sphere.center.copy(point).add(bed.position)
    sphere.radius = radius * body.scale.x
    for (const probe of probes) {
      const distance = probe.p.distanceTo(point)
      const gap = sphere.radius + probe.r - distance
      if (gap < -wake || distance < 1e-6) continue
      delta.subVectors(probe.p, point).divideScalar(distance)
      const force = Math.min(1, (gap + wake) / wake) * weight
      if (force > contact) {
        contact = force
        contactNormal.copy(delta)
      }
      if (gap > deepest) {
        deepest = gap
        recoil.copy(delta)
      }
    }
  }
  if (deepest > 0) body.position.addScaledVector(recoil, -Math.min(dt * (1 - weight), deepest))
}

// Path-driven animals retain a decaying displacement. Free swimmers (whale
// and individual fish) integrate the corrected position into their next step.
export function avoidDiver(body, shape, reach, pathDriven = true, emitEcho = true) {
  const p = body.position
  origin.copy(p)
  let drift
  if (pathDriven) {
    drift = body.userData.drift ??= new Vector3()
    p.add(drift.multiplyScalar(Math.exp(-dt * 1.65)))
  }
  if (emitEcho) trackEcho(body, reach)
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
