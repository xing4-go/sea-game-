import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { stepHelm, stepSailing, stepDiving } from './src/kinematics.js'
import { getSurfaceLandmarkLayout } from './src/routes.js'
import { createSub } from './src/vehicles.js'
import { trackDiver, avoidDiver, forEachEcho } from './src/encounters.js'

test('rudder builds pressure, arrests yaw on reversal, and recovers speed on a straight course', () => {
  for (const fps of [15, 30, 60, 120]) {
    const vel = new Vector3(0, 0, -10.6)
    const dt = 1 / fps
    let turn = 0, heading = 0
    const sail = input => {
      turn = stepHelm(turn, input, vel.length(), dt)
      heading += turn * dt
      return stepSailing({ vel, heading, throttle: 1, turn, dt })
    }
    sail(1)
    assert.ok(turn > 0 && turn <= 2.9 * dt)
    for (let i = 1; i < fps; i++) sail(1)
    assert.ok(heading < 0.9 && heading > 0.48)
    const low = vel.length()
    assert.ok(low < 8 && low > 4)
    assert.ok(sail(-1).lateralSpeed < -0.1)
    assert.ok(turn > 0)
    for (let i = 1; i < fps; i++) sail(-1)
    assert.ok(turn < -0.7)
    for (let i = 0; i < fps * 4; i++) sail(0)
    assert.ok(vel.length() > 10 && Math.abs(turn) < 0.001)
  }
})

test('sub propulsion is independent of fin cadence and levels during a vertical climb', () => {
  const input = { heading: 0, submarine: true, throttle: 1, pitch: 0.95, dt: 0.08 }
  const drive = kickPhase => stepDiving({ ...input, kickPhase, vel: new Vector3() })
  assert.deepEqual(drive(0), drive(1))
  assert.ok(drive(0).verticalSpeed > 0)
  const climb = stepDiving({ ...input, vel: new Vector3(), verticalInput: -1, throttle: 0 })
  assert.ok(climb.bodyTiltTarget > 0 && climb.bodyTiltTarget <= 0.55)
})

test('sonar samples current bed offset and clears stale returns each frame', () => {
  const bed = new Group(), sub = createSub(new Group()), jelly = new Group()
  bed.position.y = -35
  jelly.position.set(2, 12, -24)
  trackDiver(sub, bed, 0.05)
  avoidDiver(jelly, [[0,0,0,1]], 1)
  const positions = []
  forEachEcho(p => positions.push(p.toArray()))
  assert.deepEqual(positions, [[2,-23,-24]])
  trackDiver(sub, bed, 0.05)
  forEachEcho(() => assert.fail('stale ping'))
})

test('surface obstacles are confined to the harbour and mangrove roots', () => {
  const layouts = Array.from({length: 5}, (_, i) => getSurfaceLandmarkLayout(i))
  assert.deepEqual(layouts.map(l => l.kind), ['harbour', 'kelp', 'roots', 'open', 'mist'])
  assert.ok(layouts[0].rocks.length && layouts[0].buoys.length)
  for (const layout of layouts.slice(1)) assert.deepEqual(Object.keys(layout), ['kind'])
})
