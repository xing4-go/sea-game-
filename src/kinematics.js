// Pure, headless-testable 2D sailboat hydrodynamics & 3D fluid diving kinematics.
import { MathUtils } from 'three'

const clamp = MathUtils.clamp

export const SAIL_MAX_FORWARD = 10.6
export const SAIL_MAX_SURGE = 12.8
export const SAIL_MAX_REVERSE = -3.2
export const DIVE_MAX_FORWARD = 1.85
export const DIVE_MAX_AUTO = 1.8
export const DIVE_MAX_REVERSE = -0.95
export const DIVE_MAX_VERTICAL = 1.45
export const SUB_MAX_FORWARD = 2.05
export const SUB_MAX_AUTO = 1.95
export const SUB_MAX_VERTICAL = 1.65

// Yaw rate builds as water crosses the rudder. Counter-steering must first
// arrest the previous rotation. Retain crisp steerage for starts in tight bays.
export function stepHelm(rate, input, speed, dt) {
  const flow = MathUtils.smoothstep(speed, 0, 5)
  const limit = 0.68 + 0.48 * flow - 0.28 * MathUtils.smoothstep(speed, 6, 12)
  const command = clamp(input, -1, 1) * limit
  const damping = rate * command < 0 ? 5.2 : Math.abs(command) < Math.abs(rate) ? 6.2 : 3.8
  const delta = (command - rate) * (1 - Math.exp(-dt * damping))
  return rate + clamp(delta, -2.88 * dt, 2.88 * dt)
}

/**
 * Compute camera vertical offset relative to the diver (-depth).
 * Allows smooth above-surface snorkeling looks at shallow depth without trapping
 * the camera under the diver, smoothly caps under waves when deeply submerged,
 * and always enforces seabed clearance.
 */
export function computeSwimCameraHeight({
  arm,
  cameraPitch,
  depth,
  groundY,
  waveY = 0,
  blend = 1,
  returning = false
}) {
  const rawHeight = arm * Math.sin(cameraPitch)
  const clearance = groundY + depth + 0.52
  const ceiling = depth + Math.min(-0.7, waveY - 0.62)
  const deepSubmerged =
    MathUtils.smoothstep(depth, 1.4, 3.4) *
    MathUtils.smoothstep(blend, 0.4, 0.98) *
    (returning ? MathUtils.smoothstep(depth, 0, 3) : 1)
  const surfaceProximity = 1 - MathUtils.smoothstep(depth, 1.6, 3.6)
  const lookDownRelax = MathUtils.smoothstep(cameraPitch, 0.12, 0.65) * surfaceProximity
  const ceilingWeight = deepSubmerged * (1 - 0.75 * lookDownRelax)
  return Math.max(clearance, MathUtils.lerp(rawHeight, Math.min(rawHeight, ceiling), ceilingWeight))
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

export function swimPointerScale(height) {
  // Angular gain per CSS pixel, independent of screen pixel ratio.
  return clamp(920 / Math.max(320, height), .85, 1.22) * .00435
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
  viewControl = false,
  sideInput = 0,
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

  const maxFwd = submarine ? (auto ? SUB_MAX_AUTO : SUB_MAX_FORWARD) : auto ? DIVE_MAX_AUTO : DIVE_MAX_FORWARD
  const hasVerticalInput = Math.abs(verticalInput) > 0.01
  const relative = viewControl && !auto
  const side = relative ? clamp(sideInput,-1,1) : 0
  const norm = Math.max(1, Math.hypot(throttle,side))
  throttle /= norm
  const pitchCoupled = !auto && !hasVerticalInput && (throttle > 0 || (relative && throttle < 0)) && Math.abs(pitch) > 0.015
  const diveAngle = pitchCoupled ? clamp(pitch, -1.12, 1.12) : 0

  if (throttle > 0) {
    // Rhythmic fin-kick cadence synchronized with diver limb animation.
    const cadence = submarine ? 1 : 1 + 0.085 * Math.sin(kickPhase * 2)
    const targetF = maxFwd * throttle * cadence * Math.cos(diveAngle)
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * (submarine ? 3.6 : 9.6)))
  } else if (throttle < 0) {
    // Controlled underwater braking & gentle back-paddle capped at -0.95 m/s.
    const targetF = -DIVE_MAX_REVERSE * throttle * Math.cos(diveAngle)
    const rate = vForward > 0 ? 7.2 : 4.8
    vForward += (targetF - vForward) * (1 - Math.exp(-dt * rate))
  } else {
    // Neutral water drag glide.
    vForward *= Math.exp(-dt * (submarine ? 2.6 : 5.6))
  }

  // Crisp 3D lateral grip carves turns cleanly while preserving smooth collision slide.
  const targetSide = side / norm * maxFwd * (submarine ? .55 : .8)
  vLateral += (targetSide - vLateral) * (1 - Math.exp(-dt * (submarine ? 5.2 : throttle > 0 ? 12.5 : 8.5)))

  // Vertical propulsion & calm neutral buoyancy (NO forced idle sink at depth < 4).
  let targetV = 0
  if (auto) {
    const autoV = submarine ? SUB_MAX_VERTICAL : DIVE_MAX_AUTO
    if (hasVerticalInput) {
      targetV = verticalInput * autoV
    } else if (targetY !== undefined) {
      targetV = clamp((-targetY - depth) * 0.72, -1, 1) * autoV
    }
  } else if (hasVerticalInput) {
    targetV = verticalInput * (submarine ? SUB_MAX_VERTICAL : DIVE_MAX_VERTICAL)
  } else if (pitchCoupled) {
    targetV = (throttle < 0 ? -DIVE_MAX_REVERSE : maxFwd) * throttle * Math.sin(diveAngle)
  } else {
    targetV = 0
  }

  const vRate = submarine ? 3.5 : (!auto && throttle === 0 && !hasVerticalInput) ? 9.5 : 15.5
  const nextVerticalSpeed = verticalSpeed + (targetV - verticalSpeed) * (1 - Math.exp(-dt * vRate))

  vel.x = fx * vForward + rx * vLateral
  vel.z = fz * vForward + rz * vLateral

  const horizSpeed = Math.hypot(vel.x, vel.z)
  const angle = -Math.atan2(nextVerticalSpeed, Math.max(1.2, horizSpeed))
  const aimed = !auto && !hasVerticalInput && (throttle >= 0 || relative)
  let bodyTiltTarget = angle
  if (submarine) bodyTiltTarget = aimed ? clamp(-pitch,-.88,.88) : clamp(angle,-.55,.55)
  else if (relative && !hasVerticalInput && (side || throttle)) {
    const axial = Math.abs(throttle) * (throttle < 0 ? -DIVE_MAX_REVERSE : maxFwd)
    const horizontal = Math.hypot(targetSide, axial * Math.cos(diveAngle))
    bodyTiltTarget = -Math.atan2(axial * Math.sin(diveAngle), horizontal)
  } else if (aimed) {
    bodyTiltTarget = throttle > 0 ? clamp(-diveAngle,-1.08,1.08) : clamp(-pitch*.65,-.75,.75)
  }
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
