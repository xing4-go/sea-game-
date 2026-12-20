import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bankDistance, mudDepth, tidalHeight } from './src/estuary.js'
import { getMangroveLayout, getStarRoute, getUnderwaterRoute } from './src/routes.js'

test('Mangrove trunks meet exposed sediment while both tidal routes stay clear', () => {
  for (const tree of getMangroveLayout()) {
    assert.equal(mudDepth(bankDistance(tree.x,tree.z)),0)
  }
  for (const p of [...getStarRoute(2), ...getUnderwaterRoute(2).pearls]) {
    assert.ok(bankDistance(p.x,p.z)>5)
  }
})

test('Bank ripples attenuate swell and blend continuously into offshore water', () => {
  for (let t=0;t<10;t+=.1) {
    const swell = .42*Math.cos(t)
    assert.ok(Math.abs(tidalHeight(0,0,0,t,swell))<.14)
    assert.equal(tidalHeight(15,0,0,t,swell),swell)
    assert.ok(Math.abs(tidalHeight(13.99,0,0,t,swell)-swell)<.0001)
  }
})
