// Pure, headless-testable 2D sailboat hydrodynamics & 3D fluid diving kinematics.
import { MathUtils } from 'three'

const clamp = MathUtils.clamp

export const SAIL_MAX_FORWARD = 10.6
export const SAIL_MAX_SURGE = 12.8
export const SAIL_MAX_REVERSE = -3.2
export const DIVE_MAX_FORWARD = 4.9
export const DIVE_MAX_AUTO = 3.6
export const DIVE_MAX_REVERSE = -1.5

/**
 * Step 2D sailboat hydrodynamics in hull-local forward/lateral coordinates.
 * Preserves tangential wall-slide / carving leeway across frames via exponential keel damping.
 */
export function stepSailing({ vel, heading, throttle = 0, turn = 0, surge = 0, dt }, out) {
  const fx = Math.sin(heading)
  const fz = -Math.cos(heading)
  const rx = Math.cos(heading)
  const rz = Math.sin(heading)

  let vForward = vel.x * fx + vel.z * fz
  let vLateral = vel.x * rx + vel.z * rz

  const turnPenalty = 1 - 0.34 * Math.min(1, Math.abs(turn) / 1.8)

  if (throttle > 0) {
    const targetF = SAIL_MAX_FORWARD * turnPenalty * throttle
    const rate = vForward < 0 ? 4.8 : 1.68
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * rate))
    vForward = clamp(vForward + surge * dt * 0.92, SAIL_MAX_REVERSE, SAIL_MAX_SURGE)
  } else if (throttle < 0) {
    const targetF = -SAIL_MAX_REVERSE * throttle // negative when throttle < 0
    const rate = vForward > 0 ? 4.4 : 2.75
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * rate))
    vForward = clamp(vForward + surge * dt * 0.3, SAIL_MAX_REVERSE, SAIL_MAX_SURGE)
  } else {
    // Coasting: smooth hydrodynamic water glide damping + gentle wave surge push.
    vForward *= Math.exp(-dt * 1.12)
    vForward = clamp(vForward + surge * dt * 0.48, SAIL_MAX_REVERSE, SAIL_MAX_SURGE)
  }

  // Keel lateral resistance + subtle carving sideslip (never zeroed in 1 frame).
  vLateral *= Math.exp(-dt * 3.1)
  if (Math.abs(turn) > 0.001 && Math.abs(vForward) > 0.2) {
    // Turning starboard (turn > 0) induces outward leeway to port (-rx).
    vLateral = clamp(vLateral - turn * vForward * 0.09 * dt, -6.5, 6.5)
  }

  vel.x = fx * vForward + rx * vLateral
  vel.z = fz * vForward + rz * vLateral

  const speed = Math.hypot(vel.x, vel.z)
  if (out) {
    out.forwardSpeed = vForward
    out.lateralSpeed = vLateral
    out.speed = speed
    return out
  }
  return { forwardSpeed: vForward, lateralSpeed: vLateral, speed }
}

/**
 * Step 3D fluid diving kinematics with neutral buoyancy, controlled reverse back-paddle,
 * pitch-coupled forward propulsion, rhythmic fin-kick cadence, and smooth lateral glide.
 */
export function stepDiving({
  vel,
  heading,
  pitch = 0,
  throttle = 0,
  verticalInput = 0,
  verticalSpeed = 0,
  depth = 0,
  auto = false,
  targetY,
  kickPhase = 0,
  dt
}, out) {
  const fx = Math.sin(heading)
  const fz = -Math.cos(heading)
  const rx = Math.cos(heading)
  const rz = Math.sin(heading)

  let vForward = vel.x * fx + vel.z * fz
  let vLateral = vel.x * rx + vel.z * rz

  const maxFwd = auto ? DIVE_MAX_AUTO : DIVE_MAX_FORWARD
  const pitchCoupled = !auto && verticalInput === 0 && throttle > 0 && Math.abs(pitch) > 0.025
  const diveAngle = pitchCoupled ? clamp(pitch * 1.18, -0.68, 0.68) : 0

  if (throttle > 0) {
    // Rhythmic fin-kick cadence synchronized with diver limb animation.
    const cadence = 1 + 0.085 * Math.sin(kickPhase * 2)
    const targetF = maxFwd * throttle * cadence * Math.cos(diveAngle)
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * 5.8))
  } else if (throttle < 0) {
    // Controlled underwater braking & gentle back-paddle capped at -1.5 m/s.
    const targetF = -DIVE_MAX_REVERSE * throttle // negative when throttle < 0
    const rate = vForward > 0 ? 6.4 : 4.2
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * rate))
  } else {
    // Neutral water drag glide.
    vForward *= Math.exp(-dt * 3.4)
  }

  // Smooth 3D lateral damping preserves collision slide & weightless turning.
  vLateral *= Math.exp(-dt * 4.5)

  // Vertical propulsion & calm neutral buoyancy (NO forced idle sink at depth < 4).
  let targetV = 0
  if (auto) {
    if (verticalInput !== 0) {
      targetV = verticalInput * 2.85
    } else if (targetY !== undefined) {
      targetV = clamp((-targetY - depth) * 0.72, -1, 1) * 2.85
    }
  } else if (verticalInput !== 0) {
    targetV = verticalInput * 3.65
  } else if (pitchCoupled) {
    targetV = maxFwd * throttle * Math.sin(diveAngle) * 0.88
  } else {
    targetV = 0
  }

  const vRate = (!auto && throttle === 0 && verticalInput === 0) ? 5.2 : 6.0
  const nextVerticalSpeed = verticalSpeed + (targetV - verticalSpeed) * (1 - Math.exp(-dt * vRate))

  vel.x = fx * vForward + rx * vLateral
  vel.z = fz * vForward + rz * vLateral

  const horizSpeed = Math.hypot(vel.x, vel.z)
  const bodyTiltTarget = -Math.atan2(nextVerticalSpeed, Math.max(1.2, horizSpeed))
  const rollTarget = clamp(vLateral * 0.14, -0.34, 0.34)

  if (out) {
    out.verticalSpeed = nextVerticalSpeed
    out.bodyTiltTarget = bodyTiltTarget
    out.rollTarget = rollTarget
    out.forwardSpeed = vForward
    out.lateralSpeed = vLateral
    return out
  }
  return {
    verticalSpeed: nextVerticalSpeed,
    bodyTiltTarget,
    rollTarget,
    forwardSpeed: vForward,
    lateralSpeed: vLateral
  }
}
