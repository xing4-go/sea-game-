import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  DIVE_MAX_FORWARD,
  DIVE_MAX_AUTO,
  DIVE_MAX_REVERSE,
  DIVE_MAX_VERTICAL,
  SUB_MAX_FORWARD,
  SUB_MAX_VERTICAL,
  stepHelm,
  stepSailing,
  stepDiving, swimPointerScale,
  computeSwimCameraHeight
} from './src/kinematics.js'

test('1. Human diver cruises calmly (1.75-1.95 m/s), back-paddles (-1.15..-0.80 m/s), and remains distinct from submarine (~2.05 m/s)', () => {
  assert.equal(DIVE_MAX_FORWARD, 1.85)
  assert.equal(DIVE_MAX_AUTO, 1.8)
  assert.equal(DIVE_MAX_REVERSE, -0.95)
  assert.equal(SUB_MAX_FORWARD, 2.05)

  const diverVel = new Vector3()
  for (let i = 0; i < 120; i++) {
    stepDiving({ vel: diverVel, heading: 0, pitch: 0, throttle: 1, dt: 1 / 60 })
  }
  const diverSpeed = diverVel.length()
  assert.ok(
    diverSpeed >= 1.75 && diverSpeed <= 1.95,
    `Expected calm diver cruise speed in [1.75, 1.95], got ${diverSpeed.toFixed(3)}`
  )

  let revRes
  for (let i = 0; i < 120; i++) {
    revRes = stepDiving({ vel: diverVel, heading: 0, pitch: 0, throttle: -1, dt: 1 / 60 })
  }
  assert.ok(
    revRes.forwardSpeed >= -1.15 && revRes.forwardSpeed <= -0.80,
    `Expected diver reverse speed in [-1.15, -0.80], got ${revRes.forwardSpeed.toFixed(3)}`
  )

  const subVel = new Vector3()
  for (let i = 0; i < 180; i++) {
    stepDiving({ vel: subVel, heading: 0, pitch: 0, throttle: 1, submarine: true, dt: 1 / 60 })
  }
  const subSpeed = subVel.length()
  assert.ok(
    subSpeed >= 2 && subSpeed <= 2.1,
    `Expected submarine cruise speed ~2.05 m/s, got ${subSpeed.toFixed(3)}`
  )
  assert.ok(subSpeed - diverSpeed > 0.15, 'Submarine must cruise distinctly faster than human diver')
})

test('2. Manual vertical speed (SPACE/SHIFT) is calm for human diver (~1.45 m/s) and distinct for submarine (~1.65 m/s)', () => {
  assert.equal(DIVE_MAX_VERTICAL, 1.45)
  assert.equal(SUB_MAX_VERTICAL, 1.65)

  let diverV = 0
  const diverVel = new Vector3()
  for (let i = 0; i < 60; i++) {
    diverV = stepDiving({
      vel: diverVel, heading: 0, throttle: 0, verticalInput: 1, verticalSpeed: diverV, dt: 1 / 60
    }).verticalSpeed
  }
  assert.ok(diverV >= 1.38 && diverV <= 1.50, `Expected human diver vertical speed ~1.45 m/s, got ${diverV.toFixed(3)}`)

  let subV = 0
  const subVel = new Vector3()
  for (let i = 0; i < 120; i++) {
    subV = stepDiving({
      vel: subVel, heading: 0, throttle: 0, verticalInput: 1, verticalSpeed: subV, submarine: true, dt: 1 / 60
    }).verticalSpeed
  }
  assert.ok(subV >= 1.6 && subV <= 1.7, `Expected submarine vertical speed ~1.65 m/s, got ${subV.toFixed(3)}`)
})

test('3. Crisp underwater directional redirect decays lateral skid in < 0.25s and converges onto new heading', () => {
  const vel = new Vector3(0, 0, -DIVE_MAX_FORWARD) // Full speed north (heading = 0)
  // Instantly steer 90 deg starboard (heading = PI/2 -> forward = +X, lateral = +Z)
  let res
  for (let i = 0; i < 14; i++) { // 14/60 = 0.233s < 0.25s
    res = stepDiving({
      vel, heading: Math.PI / 2, pitch: 0, throttle: 1, verticalInput: 0, verticalSpeed: 0, dt: 1 / 60
    })
  }
  assert.ok(
    Math.abs(vel.z) < 0.15,
    `Expected lateral velocity to decay below 0.15 m/s in <0.25s, got |vz|=${Math.abs(vel.z).toFixed(3)}`
  )
  assert.ok(
    vel.x > 1.55,
    `Expected immediate new-heading convergence (>1.55 m/s along +X), got vx=${vel.x.toFixed(3)}`
  )
  assert.ok(Math.abs(res.lateralSpeed) < 0.15)
})

test('4. Full +/-60 deg mouse pitch swimming drives steep diving and surfacing with matching body tilt', () => {
  // Pitch down (+1.0 rad ~ 57.3 deg)
  const velDown = new Vector3()
  let vsDown = 0
  let resDown
  for (let i = 0; i < 40; i++) {
    resDown = stepDiving({
      vel: velDown, heading: 0, pitch: 1.0, throttle: 1, verticalInput: 0,
      verticalSpeed: vsDown, depth: 4, dt: 1 / 60
    })
    vsDown = resDown.verticalSpeed
  }
  assert.ok(vsDown > 1.4, `Expected steep dive verticalSpeed > 1.4 m/s at pitch=+1.0, got ${vsDown.toFixed(3)}`)
  assert.ok(
    resDown.bodyTiltTarget <= -0.9,
    `Expected steep nose-down bodyTiltTarget <= -0.9 at pitch=+1.0, got ${resDown.bodyTiltTarget.toFixed(3)}`
  )

  // Pitch up (-1.0 rad ~ -57.3 deg)
  const velUp = new Vector3()
  let vsUp = 0
  let resUp
  for (let i = 0; i < 40; i++) {
    resUp = stepDiving({
      vel: velUp, heading: 0, pitch: -1.0, throttle: 1, verticalInput: 0,
      verticalSpeed: vsUp, depth: 8, dt: 1 / 60
    })
    vsUp = resUp.verticalSpeed
  }
  assert.ok(vsUp < -1.4, `Expected steep climb verticalSpeed < -1.4 m/s at pitch=-1.0, got ${vsUp.toFixed(3)}`)
  assert.ok(
    resUp.bodyTiltTarget >= 0.9,
    `Expected steep nose-up bodyTiltTarget >= +0.9 at pitch=-1.0, got ${resUp.bodyTiltTarget.toFixed(3)}`
  )
})

test('5. Mouse wheel / verticalInput buoyancy trim ascends & descends at throttle=0 and stops cleanly on release', () => {
  const vel = new Vector3()
  let depth = 3.0
  let verticalSpeed = 0

  // Scroll down (positive verticalInput) descends smoothly with throttle = 0
  for (let i = 0; i < 30; i++) {
    const r = stepDiving({
      vel, heading: 0, pitch: 0, throttle: 0, verticalInput: 0.65,
      verticalSpeed, depth, dt: 1 / 60
    })
    verticalSpeed = r.verticalSpeed
    depth += verticalSpeed * (1 / 60)
  }
  assert.ok(depth > 3.3 && verticalSpeed > 0.85, `Expected wheel-down descent, depth=${depth.toFixed(2)}, vs=${verticalSpeed.toFixed(2)}`)

  // Scroll up (negative verticalInput) ascends smoothly with throttle = 0
  const peakDepth = depth
  for (let i = 0; i < 40; i++) {
    const r = stepDiving({
      vel, heading: 0, pitch: 0, throttle: 0, verticalInput: -0.75,
      verticalSpeed, depth, dt: 1 / 60
    })
    verticalSpeed = r.verticalSpeed
    depth += verticalSpeed * (1 / 60)
  }
  assert.ok(depth < peakDepth - 0.35 && verticalSpeed < -0.95, `Expected wheel-up ascent, depth=${depth.toFixed(2)}, vs=${verticalSpeed.toFixed(2)}`)

  // Release verticalInput -> decays cleanly to neutral hover with zero idle sink
  for (let i = 0; i < 45; i++) {
    const r = stepDiving({
      vel, heading: 0, pitch: 0, throttle: 0, verticalInput: 0,
      verticalSpeed, depth, dt: 1 / 60
    })
    verticalSpeed = r.verticalSpeed
    depth += verticalSpeed * (1 / 60)
  }
  assert.ok(Math.abs(verticalSpeed) < 0.01, `Expected clean stop on release, got vs=${verticalSpeed.toFixed(4)}`)
  const hoverDepth = depth
  for (let i = 0; i < 60; i++) {
    const r = stepDiving({
      vel, heading: 0, pitch: 0, throttle: 0, verticalInput: 0,
      verticalSpeed, depth, dt: 1 / 60
    })
    verticalSpeed = r.verticalSpeed
    depth += verticalSpeed * (1 / 60)
  }
  assert.ok(Math.abs(depth - hoverDepth) < 0.005, `Expected zero idle sink after wheel release, drift=${(depth - hoverDepth).toFixed(4)}`)
})

test('6. computeSwimCameraHeight allows clear downward snorkeling view at shallow depth without trapping camera under diver', () => {
  const heightDown = computeSwimCameraHeight({
    arm: 5.35,
    cameraPitch: 0.65,
    depth: 0.2,
    groundY: -15,
    waveY: 0.05,
    blend: 1,
    returning: false
  })
  assert.ok(
    heightDown > 1.5,
    `Shallow snorkeling downward look must not clamp camera under diver; expected height > 1.5m, got ${heightDown.toFixed(3)}m`
  )
  // Should match unobstructed arc height closely at depth=0.2m
  assert.ok(
    Math.abs(heightDown - 5.35 * Math.sin(0.65)) < 0.05,
    `Expected unobstructed snorkeling camera arc (~3.24m), got ${heightDown.toFixed(3)}m`
  )

  // Pitching up while snorkeling stays smoothly positioned below diver looking toward surface/sky
  const heightUp = computeSwimCameraHeight({
    arm: 5.35,
    cameraPitch: -0.45,
    depth: 0.2,
    groundY: -15,
    waveY: 0,
    blend: 1,
    returning: false
  })
  assert.ok(heightUp < -1.5, `Expected upward look at shallow depth to drop camera below diver, got ${heightUp.toFixed(3)}m`)
})

test('7. computeSwimCameraHeight enforces seabed clearance and smoothly caps under waves when deeply submerged', () => {
  // Near seabed: diver at depth=14.5m over groundY=-15.0m -> clearance = -15 + 14.5 + 0.52 = +0.02m
  const nearFloor = computeSwimCameraHeight({
    arm: 5.35,
    cameraPitch: -0.9,
    depth: 14.5,
    groundY: -15.0,
    waveY: 0,
    blend: 1,
    returning: false
  })
  assert.ok(
    nearFloor >= 0.02 - 1e-6,
    `Camera must remain above seabed clearance (+0.02m), got ${nearFloor.toFixed(3)}m`
  )

  // Deeply submerged at depth=4.2m looking steeply down -> ceiling = 4.2 - 0.7 = 3.5m (< raw 4.50m)
  const midDeep = computeSwimCameraHeight({
    arm: 5.35,
    cameraPitch: 1.0,
    depth: 4.2,
    groundY: -16,
    waveY: 0,
    blend: 1,
    returning: false
  })
  assert.ok(
    midDeep <= 3.51,
    `Deeply submerged camera should cap under wave ceiling (<= 3.5m), got ${midDeep.toFixed(3)}m`
  )

  // Deeply submerged at depth=8m with long arm looking steeply down -> capped cleanly under waves (ceiling = 7.3m)
  const veryDeep = computeSwimCameraHeight({
    arm: 9.0,
    cameraPitch: 1.1,
    depth: 8.0,
    groundY: -20,
    waveY: 0,
    blend: 1,
    returning: false
  })
  assert.ok(
    veryDeep <= 7.31 && veryDeep > 7.2,
    `Deep camera at depth=8m should cap at wave underside (~7.3m), got ${veryDeep.toFixed(3)}m`
  )
})

test('8. stepHelm delivers crisp release arrest and framerate-consistent response across 15/30/60/120 FPS', () => {
  const headings = []
  for (const fps of [15, 30, 60, 120]) {
    const dt = 1 / fps
    let rate = 0
    let heading = 0

    // Low-speed harbour steerage builds quickly from rest
    for (let i = 0; i < Math.round(fps * 0.5); i++) {
      rate = stepHelm(rate, 1, 0.5, dt)
      heading += rate * dt
    }
    assert.ok(rate > 0.55, `Expected snappy low-speed harbour turn rate (>0.55) at ${fps}fps, got ${rate.toFixed(3)}`)
    headings.push(heading)

    // Releasing steer (input = 0) arrests yaw rate rapidly within 0.4s
    const startRate = rate
    for (let i = 0; i < Math.round(fps * 0.4); i++) {
      rate = stepHelm(rate, 0, 4, dt)
    }
    assert.ok(
      rate < startRate * 0.14,
      `Expected rapid helm release arrest (<14% after 0.4s) at ${fps}fps, got ${(rate / startRate * 100).toFixed(1)}%`
    )
  }
  const spread = Math.max(...headings) - Math.min(...headings)
  assert.ok(spread < 0.08, `Expected framerate-consistent heading across 15-120fps (spread < 0.08), got ${spread.toFixed(4)}`)
})

test('9. stepDiving and stepSailing reuse caller scratch objects with zero allocation', () => {
  const vel = new Vector3()
  const diveOut = { verticalSpeed: 0, bodyTiltTarget: 0, rollTarget: 0, forwardSpeed: 0, lateralSpeed: 0 }
  const dRef = stepDiving({ vel, heading: 0, pitch: 0.4, throttle: 1, dt: 1 / 60 }, diveOut)
  assert.equal(dRef, diveOut)

  const sailOut = { forwardSpeed: 0, lateralSpeed: 0, speed: 0 }
  const sRef = stepSailing({ vel, heading: 0, throttle: 1, turn: 0.2, dt: 1 / 60 }, sailOut)
  assert.equal(sRef, sailOut)
})

test('held mouse aligns WASD with the view and normalizes diagonal swimming', () => {
  for (const submarine of [false,true]) {
    for (const heading of [0, .7, -1.8]) {
      for (const [sideInput,throttle] of [[1,0],[-1,0],[1,1],[-1,-1],[0,-1],[0,1]]) {
        const vel = new Vector3()
        let verticalSpeed=0
        for(let i=0;i<120;i++) {
          const result=stepDiving({vel,heading,pitch:.5,sideInput,throttle,submarine,
            verticalSpeed,viewControl:true,dt:1/60})
          verticalSpeed=result.verticalSpeed
        }
        const across=vel.x*Math.cos(heading)+vel.z*Math.sin(heading)
        const forward=vel.x*Math.sin(heading)-vel.z*Math.cos(heading)
        assert.ok(sideInput ? across*sideInput>.4 : Math.abs(across)<1e-6)
        assert.ok(throttle ? forward*throttle>.4 && verticalSpeed*throttle>.2 : Math.abs(verticalSpeed)<1e-6)
        assert.ok(Math.hypot(vel.length(),verticalSpeed)<(submarine?2.06:1.86))
      }
    }
  }
})

test('underwater mouse gain is lower, bounded on narrow screens and independent of pixel ratio',()=>{
  for(const height of [360,520,768,920,1080,2160]){
    const gain=swimPointerScale(height)
    const before=.0068*1.22*Math.min(1.45,Math.max(.85,920/height))
    assert.ok(gain>0 && gain<before*.55)
    assert.ok(gain*100<Math.PI/5)
  }
})
