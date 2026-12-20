import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, PerspectiveCamera } from 'three'
import { scenicCamera } from './src/scenic.js'
import { createRunner, entranceMotion } from './src/runner.js'

test('free camera steers independently and starts from the current game camera on re-entry', () => {
  const view = scenicCamera(), camera = new PerspectiveCamera()
  camera.position.set(15, 6, -8)
  const start = camera.position.clone()
  assert.ok(view.toggle(camera))
  view.look(160, 60)
  for (let i = 0; i < 60; i++) view.step(k => Number(k === 'w'), 1 / 60)
  assert.deepEqual(camera.position, start)
  view.restore(camera)
  assert.ok(camera.position.x > start.x && camera.position.y < start.y && camera.position.z < start.z)
  assert.ok(!view.toggle(camera))
  camera.position.copy(start)
  view.toggle(camera)
  view.step(() => 0, 1 / 60)
  assert.deepEqual(view.position, start)
})

test('gallery runner has grounded boots at rest and finite joint poses throughout takeoff', () => {
  const runner = createRunner()
  const bounds = new Box3().setFromObject(runner, true)
  assert.ok(Math.abs(bounds.min.y) < .01 && bounds.max.y > 1.55 && bounds.max.y < 1.8)
  for (let i = 0; i <= 96; i++) {
    runner.userData.animate(i / 20, entranceMotion(i / 96))
    runner.updateMatrixWorld(true)
    runner.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)))
  }
})

test('entrance accelerates from rest and carries forward speed into the painting', () => {
  let last = 0
  for (let i=56; i<=660; i++) {
    const velocity = entranceMotion(i/1000).distance - entranceMotion((i-1)/1000).distance
    assert.ok(velocity > last)
    last = velocity
  }
  assert.equal(entranceMotion(.055).distance, 0)
  assert.ok(Math.abs(entranceMotion(.661).distance - entranceMotion(.66).distance - last)<.00001)
  assert.ok(entranceMotion(.8).height > 1.5)
})

test('grounded stride keeps the soles above the parquet until takeoff', () => {
  const actor=createRunner(), box=new Box3()
  for(let frame=0; frame<=132; frame++){
    actor.userData.animate(frame*.024, entranceMotion(frame/200))
    const floor=box.setFromObject(actor,true).min.y
    assert.ok(floor>-.002 && floor<.02)
  }
})
