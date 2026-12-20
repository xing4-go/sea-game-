import { test } from 'node:test'
import assert from 'node:assert/strict'
import { endingFrame, finaleDuration } from './src/finale.js'

test('End titles follow the surfacing shot and clear before the gallery cut', () => {
  assert.equal(endingFrame(1.9).credits,0)
  assert.equal(endingFrame(5).caption,1)
  assert.equal(endingFrame(5).credits,1)
  const fading = endingFrame(8.4)
  assert.ok(fading.credits>0 && fading.credits<1 && fading.light>0)
  for (const fps of [13,30,60,144]) {
    let last = endingFrame(0)
    for (let i=1; i<=fps*(finaleDuration+1); i++) {
      const frame = endingFrame(i/fps)
      if (frame.gallery && !last.gallery) {
        assert.equal(frame.light,1)
        assert.equal(frame.credits,0)
      }
      if (last.gallery) assert.ok(frame.gallery && frame.light<=last.light)
      last=frame
    }
    assert.ok(last.gallery && last.light===0)
  }
})
