import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { stepHelm, stepSailing, stepDiving } from './src/kinematics.js'
import { getSurfaceLandmarkLayout, getStarRoute, getGatePosition, getSpawnPosition, getUnderwaterRoute, getMangroveLayout, ground } from './src/routes.js'
import { sandPatch } from './src/seabed.js'
import { createSub } from './src/vehicles.js'
import { school } from './src/animals.js'
import { biomes } from './src/biomes.js'
import { trackDiver, avoidDiver, forEachEcho } from './src/encounters.js'

import { fishGrounds } from './src/fishgrounds.js'
import { getReefs } from './src/offshore.js'
import { syncReefs, getObstacles } from './src/collision.js'

test('shoals fade, scale with density, and leave the pearl corridor clear in all five seas', () => {
  const bed = new Group(), animate = school(bed), grounds = fishGrounds()
  const shoal = bed.children.find(o => o.isInstancedMesh)
  const data = shoal.geometry.attributes.fishData
  let t = 0
  for (const [stage, zone] of biomes.entries()) {
    const player = getUnderwaterRoute(stage).pearls[3].clone()
    const observer = player.clone()
    grounds.update(stage, zone, observer, t)
    function advance(n, density) {
      for(let i=0; i<n; i++) animate(t += .05, zone, player, observer, density)
      assert.ok(shoal.count <= shoal.instanceMatrix.count)
      return shoal.count
    }
    advance(45, 4.5)
    assert.ok(shoal.count > 10)
    for(let i=0; i<shoal.count; i++) {
      const p = new Vector3().fromArray(shoal.instanceMatrix.array, 16*i+12)
      assert.ok(grounds.clearance(p.x, p.y-zone.depth-3, p.z) >= 2.24)
    }
    observer.set(320, -zone.depth/2, 475)
    advance(1, .25)
    for(let i=0;i<shoal.count;i++) assert.ok(data.getX(i)<.01)
    const sparse = advance(35, 1.5)
    assert.ok(sparse > 0)
    const dense = advance(35, 4.5)
    assert.ok(dense > sparse*2.3)
    assert.ok(advance(1, 1.5) > dense*.8)
    assert.ok(advance(35, 1.5) < dense*.45)
  }
})

test('coastal and abyssal patrols stay in view along both sides of the pearl trail', () => {
  const grounds = fishGrounds()
  for (const stage of [0,1,2,3,4]) {
    const zone = biomes[stage]
    const { pearls } = getUnderwaterRoute(stage)
    for (const t of [0, 9, 22]) {
      const patrols = grounds.update(stage, zone, pearls[10], t).filter(cell=>cell.anchor)
      assert.equal(patrols.length, stage === 3 ? 0 : stage === 4 ? 12 : 6)
      for (const cell of patrols) {
        assert.ok(cell.center.distanceTo(cell.anchor) < 7)
        if (stage === 4) {
          assert.ok(cell.center.distanceTo(cell.anchor) < 5.4)
          assert.ok(grounds.clearance(cell.center.x,cell.center.y,cell.center.z)<4.5)
        }
        assert.ok(cell.normal.dot(cell.center.clone().sub(cell.anchor)) > 3)
      }
    }
  }
})

test('offshore reefs repopulate at the same coordinates without accumulating colliders', () => {
  for(const stage of biomes.keys()){
    const fixed = getObstacles(stage).slice()
    const first = getReefs(stage, 320, 475)
    assert.ok(first.length >= 49)
    for(let i=1;i<=8;i++) syncReefs(stage, getReefs(stage, -240*i, 355*i))
    const back = getReefs(stage, 320, 475)
    assert.deepEqual(first, back)
    syncReefs(stage, back)
    assert.equal(getObstacles(stage).length, fixed.length + first.length)
    syncReefs(stage, [])
    assert.deepEqual(getObstacles(stage), fixed)
  }
})

test('fog voyage is longest and each leg exceeds visual acquisition range', () => {
  const lengths = Array.from({ length: 5 }, (_, stage) => {
    let previous = getSpawnPosition(stage)
    return [...getStarRoute(stage), getGatePosition(stage)].reduce((total, target) => {
      const leg = target.distanceTo(previous)
      if (stage !== 0) assert.ok(target.z < previous.z)
      previous = target
      if (stage === 4) assert.ok(leg > 20)
      return total + leg
    }, 0)
  })
  assert.ok(lengths[4] > 2 * Math.max(...lengths.slice(0, 4)))
  assert.deepEqual(getSpawnPosition(0).toArray(), [0, 0, 8])
  for (let stage = 0; stage < 5; stage++) {
    assert.ok(lengths[stage] > [140, 170, 170, 210, 460][stage])
    const { curve, pearls } = getUnderwaterRoute(stage)
    assert.ok(curve.getLength() > [55, 70, 70, 80, 95][stage])
    assert.ok(pearls.length >= 24)
  }
})

test('mangrove groves have varied bank widths, height and uneven tidal gaps', () => {
  for (const side of [-1, 1]) {
    const trees = getMangroveLayout().filter(tree => Math.sign(tree.x) === side).sort((a,b) => a.z - b.z)
    const span = a => Math.max(...a) - Math.min(...a)
    assert.ok(span(trees.map(t => t.x)) > 6)
    assert.ok(span(trees.map(t => t.canopies[0].y)) > 1)
    assert.ok(span(trees.slice(1).map((t,i) => t.z - trees[i].z)) > 6)
  }
})

test('streamed dunes remain registered with world-space collision in every direction', () => {
  const { geometry, follow } = sandPatch()
  const p = geometry.attributes.position
  for (const [x,z] of [[14,14],[-14,28],[0,-14],[-5000,1700],[0,0]]) {
    follow({x,z})
    assert.ok(Math.abs(geometry.boundingSphere.center.x - x) <= 7)
    assert.ok(Math.abs(geometry.boundingSphere.center.z - z) <= 7)
    const side = Math.sqrt(p.count)
    for (let i = 0; i < p.count; i += 181) {
      const wx = p.getX(i), wz = p.getZ(i)
      assert.equal(wx, p.getX(0) + i % side * 7 / 16)
      assert.equal(wz, p.getZ(0) + Math.floor(i / side) * 7 / 16)
      assert.ok(Math.abs(p.getY(i) - ground(wx,wz)) < 0.047)
    }
  }
  geometry.dispose()
})

test('manual diver cruises slowly, redirects and arrests vertical motion without sinking', () => {
  const vel = new Vector3()
  let verticalSpeed = 0
  function advance(heading, pitch) {
    const result = stepDiving({ vel, heading, pitch, throttle: 1, verticalSpeed, dt: 1 / 60 })
    verticalSpeed = result.verticalSpeed
  }
  for (let i = 0; i < 120; i++) advance(0, 0)
  assert.ok(vel.length() > 1.75 && vel.length() < 1.95)
  for (let i = 0; i < 15; i++) advance(Math.PI / 2, 0.5)
  assert.ok(vel.x > 1.2 && Math.abs(vel.z) < 0.35 && verticalSpeed > 0.75)
  for (let i = 0; i < 18; i++) advance(Math.PI / 2, 0)
  assert.ok(verticalSpeed < 0.08)
})

test('sub spotlight and scattering volume switch together', () => {
  const sub = createSub(new Group())
  const lamp = sub.userData.lamp
  const mist = sub.children.find(m => m.material?.isShaderMaterial)
  assert.equal(lamp.distance, 9)
  for (const on of [false, true]) {
    sub.userData.setLamp(on)
    assert.equal(lamp.visible, on)
    assert.equal(mist.visible, on)
  }
})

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
