import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, MathUtils, PerspectiveCamera, Vector3 } from 'three'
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

test('boots stay planted through the curved gallery approach on wide and narrow screens', () => {
  const actor=createRunner(),box=new Box3(),position=new Vector3()
  const left=actor.getObjectByName('leftBoot'),right=actor.getObjectByName('rightBoot')
  for(const lane of [.92, .92*.32]){
    const anchors=new Map()
    for(let frame=0; frame<=330; frame++){
      const p=frame/500,motion=entranceMotion(p)
      const remaining=1-motion.distance/4.55
      actor.position.set(-lane*remaining**1.45,0,4.7-motion.distance)
      actor.rotation.y=-Math.atan(lane*1.45/4.55*remaining**.45)*MathUtils.smoothstep(p,0,.18)
      actor.userData.animate(4.8*p,motion)
      actor.updateMatrixWorld(true)
      if(frame===30){
        assert.ok(actor.children[0].position.x<-.02,'load the left leg before the right foot lifts')
        assert.ok(actor.children[0].position.y<.81,'bend knees before pushing off')
      }
      const beat=Math.round(motion.cycles*2)
      if(Math.abs(motion.cycles-beat/2)>.05) continue
      const foot=beat%2 ? left : right
      foot.getWorldPosition(position)
      if(!anchors.has(beat)) anchors.set(beat,position.clone())
      assert.ok(position.distanceTo(anchors.get(beat))<.001,'planted ankle slid during mid-stance')
      assert.ok(Math.abs(box.setFromObject(foot,true).min.y)<.001,'support foot lost contact')
    }
    assert.equal(anchors.size,7)
  }
})
