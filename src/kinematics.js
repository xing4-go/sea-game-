// Pure, headless-testable 2D sailboat hydrodynamics & 3D fluid diving kinematics.
import { MathUtils } from 'three'

const clamp = MathUtils.clamp

export const SAIL_MAX_FORWARD = 10.6
export const SAIL_MAX_SURGE = 12.8
export const SAIL_MAX_REVERSE = -3.2
export const DIVE_MAX_FORWARD = 3.1
export const DIVE_MAX_AUTO = 2.85
export const DIVE_MAX_REVERSE = -1.5

// Yaw rate builds as water crosses the rudder. Counter-steering must first
// arrest the previous rotation. Retain some steerage for starts in tight bays.
export function stepHelm(rate, input, speed, dt) {
  const flow = MathUtils.smoothstep(speed, 0, 5)
  const limit = 0.55 + 0.61 * flow - 0.27 * MathUtils.smoothstep(speed, 6, 12)
  const command = clamp(input, -1, 1) * limit
  const damping = rate * command < 0 ? 3.65 : Math.abs(command) < Math.abs(rate) ? 4.6 : 2.75
  const delta = (command - rate) * (1 - Math.exp(-dt * damping))
  return rate + clamp(delta, -2.9 * dt, 2.9 * dt)
}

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

  const rudderLoad = Math.min(1, Math.abs(turn) / 1.05)
  const slip = Math.min(1, Math.abs(vLateral) / 4)
  const turnPenalty = 1 - 0.38 * rudderLoad - 0.18 * slip

  if (throttle > 0) {
    const targetF = SAIL_MAX_FORWARD * turnPenalty * throttle
    const rate = vForward < 0 ? 2.9 : vForward > targetF ? 1.8 : 0.94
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
  vLateral *= Math.exp(-dt * (2.75 - 0.85 * rudderLoad))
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
  submarine = false,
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

  const maxFwd = submarine ? (auto ? 3.2 : 3.65) : auto ? DIVE_MAX_AUTO : DIVE_MAX_FORWARD
  const pitchCoupled = !auto && verticalInput === 0 && throttle > 0 && Math.abs(pitch) > 0.025
  const diveAngle = pitchCoupled ? clamp(pitch, -1.04, 1.04) : 0

  if (throttle > 0) {
    // Rhythmic fin-kick cadence synchronized with diver limb animation.
    const cadence = submarine ? 1 : 1 + 0.085 * Math.sin(kickPhase * 2)
    const targetF = maxFwd * throttle * cadence * Math.cos(diveAngle)
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * (submarine ? 4.2 : 8.2)))
  } else if (throttle < 0) {
    // Controlled underwater braking & gentle back-paddle capped at -1.5 m/s.
    const targetF = -DIVE_MAX_REVERSE * throttle // negative when throttle < 0
    const rate = vForward > 0 ? 6.4 : 4.2
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * rate))
  } else {
    // Neutral water drag glide.
    vForward *= Math.exp(-dt * (submarine ? 2.45 : 5.3))
  }

  // Smooth 3D lateral damping preserves collision slide & weightless turning.
  vLateral *= Math.exp(-dt * (submarine ? 4.5 : throttle > 0 ? 7.5 : 5))

  // Vertical propulsion & calm neutral buoyancy (NO forced idle sink at depth < 4).
  let targetV = 0
  if (auto) {
    if (verticalInput !== 0) {
      targetV = verticalInput * 2.85
    } else if (targetY !== undefined) {
      targetV = clamp((-targetY - depth) * 0.72, -1, 1) * 2.85
    }
  } else if (verticalInput !== 0) {
    targetV = verticalInput * (submarine ? 3.2 : 2.35)
  } else if (pitchCoupled) {
    targetV = maxFwd * throttle * Math.sin(diveAngle)
  } else {
    targetV = 0
  }

  const vRate = submarine ? 3.6 : (!auto && throttle === 0 && verticalInput === 0) ? 8.2 : 10.5
  const nextVerticalSpeed = verticalSpeed + (targetV - verticalSpeed) * (1 - Math.exp(-dt * vRate))

  vel.x = fx * vForward + rx * vLateral
  vel.z = fz * vForward + rz * vLateral

  const horizSpeed = Math.hypot(vel.x, vel.z)
  const angle = -Math.atan2(nextVerticalSpeed, Math.max(1.2, horizSpeed))
  const aimed = !auto && verticalInput === 0 && throttle >= 0
  const bodyTiltTarget = submarine ? (aimed ? clamp(-pitch, -0.88, 0.88) : clamp(angle, -0.55, 0.55)) : (aimed && throttle === 0 ? -pitch * 0.65 : angle)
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
