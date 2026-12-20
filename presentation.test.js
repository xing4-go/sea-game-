import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, PerspectiveCamera } from 'three'
import { scenicCamera } from './src/scenic.js'
import { createRunner } from './src/runner.js'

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
    runner.userData.animate(i / 20, Math.min(i / 24,1), Math.max(0, (i - 60) / 36))
    runner.updateMatrixWorld(true)
    runner.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)))
  }
})
