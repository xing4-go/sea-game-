import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { applyAnimalCurrent, avoidDiver, displaceDiver, trackDiver } from './src/encounters.js'
import { buoyancy, diver } from './src/motion.js'
import { moveBody, obstacle } from './src/collision.js'
import { wave } from './src/paint.js'

test('a sweeping fin contacting only an extended hand slides the whole pose in the same frame', () => {
  const swimmer = new Group(), bed = new Group(), ray = new Group(), hand = new Group()
  swimmer.add(hand)
  hand.position.x = 0.84
  swimmer.userData.contacts = [[swimmer, 0, 0.39], [hand, 0, 0.18]]
  swimmer.position.y = -10
  bed.position.y = -27
  ray.position.set(1.15, 17, 0)
  trackDiver(swimmer, bed, 0.04)
  displaceDiver(ray, [[0, 0, 0, 0.24]], bed, 4, 0.78)
  const pos = new Vector3(), vel = new Vector3(2, 0, 1)
  moveBody({ pos, vel, stage: 3, depth: 10, heading: 0, oldHeading: 0, dt: 0,
    ground: () => 0, verticalSpeed: 0, dive: true, animated: true })
  assert.ok(pos.x <= -0.1 && pos.x > -0.14)
  assert.ok(vel.x <= 0 && vel.z === 1)
  applyAnimalCurrent(vel, 0, false, 0.04)
})

test('heavy animal contact slows and deflects the swimmer without teleporting the animal', () => {
  const swimmer = new Group(), bed = new Group(), whale = new Group()
  swimmer.userData.contacts = [[swimmer, 0, .39]]
  bed.position.y = -27
  swimmer.position.y = -12
  whale.position.set(0, 15, -1.6)
  const start = whale.position.clone(), velocity = new Vector3(0, 0, -4)
  trackDiver(swimmer, bed, .04)
  displaceDiver(whale, [[0, 0, 0, 1.5]], bed, 7, .985)
  applyAnimalCurrent(velocity, 0, true, .04)
  assert.ok(whale.position.distanceTo(start) < .001)
  assert.ok(Math.abs(velocity.x) > .01 && Math.abs(velocity.z) < 3)
  applyAnimalCurrent(velocity, 0, false, .04)
})

test('submarine propeller pod cannot pass through a narrow mast at cruising depth', () => {
  obstacle(4, 'pier', .49, -3, .025, .025, -12, -8)
  const pos = new Vector3(), vel = new Vector3()
  for (let i = 0; i < 20; i++) {
    vel.set(0, 0, -4)
    moveBody({ pos, vel, depth: 10, verticalSpeed: 0, submarine: true, stage: 4, heading: 0,
      oldHeading: 0, dive: true, dt: .08, ground: () => 0 })
  }
  assert.ok(pos.x < -.03 || pos.z > -3)
})

test('diver can swim under the keel, cannot surface through it and can leave sideways', () => {
  const ship = new Group()
  const state = { ship, pos: new Vector3(), vel: new Vector3(), stage: 0, dive: true,
    ground: () => 0, heading: 0, oldHeading: 0, depth: 2, dt: 0.08 }
  const rise = () => {
    state.verticalSpeed = -6
    state.depth = moveBody(state).depth
  }
  for (let i = 0; i < 12; i++) rise()
  assert.ok(state.depth >= 1 && state.depth < 1.2)
  assert.ok(state.pos.length() < 0.01)
  for (let i = 0; i < 20; i++) {
    state.vel.x = 3
    rise()
  }
  assert.equal(Math.abs(state.depth), 0)
})

test('low hull strikes a submerged pier while a high hull clears it', () => {
  obstacle(1, 'pier', 0, -4, 8, 0.1, -2, -1.11)
  function travel(y) {
    const ship = new Group()
    ship.position.y = y
    const pos = new Vector3(), vel = new Vector3(0, 0, -9)
    for (let i = 0; i < 10; i++) moveBody({ ship, pos, vel, stage: 1, dive: false,
      heading: 0, oldHeading: 0, depth: 0, dt: 0.08 })
    return pos.z
  }
  assert.ok(travel(-1.05) > -3)
  assert.ok(travel(0.8) < -6)
})

test('deck clears crossing waves at high swell, even with pitch and roll', () => {
  const ship = new Group(), step = buoyancy(new Group(), ship)
  const sample = new Vector3()
  for (let i = 0; i < 900; i++) {
    const t = i * 0.04
    ship.position.x = 13 * Math.sin(t * 0.7)
    ship.position.z = 13 * Math.cos(t * 0.7)
    ship.rotation.y = t * 0.7 - Math.PI / 2
    step(0.04, t, 1.32, 9, 0.7)
    for (let j = 0; j < 48; j++) {
      const a = j * Math.PI / 24
      sample.set(0.92 * Math.sin(a), 0.69, 1.96 * Math.cos(a)).applyQuaternion(ship.quaternion).add(ship.position)
      assert.ok(sample.y > wave(sample.x, sample.z, t, 1.32))
    }
  }
})

test('fish avoid moving fins in seabed coordinates and return to their path', () => {
  const swimmer = diver(new Group()), bed = new Group(), fish = new Group()
  bed.position.y = -24
  swimmer.position.set(1, -15, -4)
  swimmer.rotation.set(0.52, -1.4, 0.25)
  const shape = [[0, 0, 0, 0.16]]
  const [ankle, z, radius] = swimmer.userData.contacts.at(-1)
  const tip = new Vector3()
  for (let i = 0; i < 40; i++) {
    swimmer.userData.animate(0.04, 4)
    trackDiver(swimmer, bed, 0.04)
    tip.set(0, 0, z).applyMatrix4(ankle.matrixWorld).sub(bed.position)
    fish.position.copy(tip)
    avoidDiver(fish, shape, 0.2)
    assert.ok(fish.position.distanceTo(tip) >= radius + 0.16)
  }
  for (let i = 0; i < 120; i++) {
    fish.position.setScalar(0)
    avoidDiver(fish, shape, 0.2)
  }
  assert.ok(fish.position.length() < 0.01)
})
