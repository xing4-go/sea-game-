import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { verticalSection, profileSampler, predictPitchRay } from './src/depthProfile.js'
import { obstacle, branch, resetObstacles, syncReefs } from './src/collision.js'
import { ground } from './src/routes.js'
import { biomes } from './src/biomes.js'

const check=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-5, value+' ≠ '+expected)

test('Depth profile follows horizontal bearing and plots the correct 3D pearl distance',()=>{
  const sample=profileSampler()
  const pos=new Vector3(11,0,20), target=new Vector3(14,-9,24)
  const p=sample(pos,Math.PI,1,'dive',target,6,()=>{})
  check(p.distance,Math.sqrt(34))
  check((p.goal-p.origin)*p.range,5)
  check(p.targetDepth,9)
  const n=p.bed.length-1
  for(const i of [0,10,20,n]) {
    const s=(i/n-p.origin)*p.range
    check(p.bed[i],biomes[1].depth+3-ground(pos.x+s*.6,pos.z+s*.8))
  }
  const rise=sample(pos,0,1,'return',target,6,()=>{})
  assert.equal(rise.origin,rise.goal)
  assert.equal(rise.distance,6)
  assert.equal(rise.targetDepth,0)
  const star=sample(pos,0,1,'sail',target,0,()=>{})
  assert.equal(star.distance,5)
  assert.equal(star.targetDepth,0)
})

test('Depth section clips rotated hull boxes and the varying cross section of a reef',()=>{
  resetObstacles(1)
  const result={}
  const rock=obstacle(1,'rock',0,0,4,1,-12,-2,Math.PI/2)
  assert.equal(verticalSection(rock,2,0,result),false)
  assert.ok(verticalSection(rock,0,2,result))
  check(result.top,7-5*Math.sqrt(.75))
  check(result.bottom,7+5*Math.sqrt(.75))
  const cabin=obstacle(1,'wreck',0,0,2,.5,-9,-7,Math.PI/4)
  assert.equal(verticalSection(cabin,1,-1,result),false)
  assert.ok(verticalSection(cabin,1,1,result))
  assert.deepEqual(result,{top:7,bottom:9})
})

test('A suspended angled root has clear water above and below, including round tips',()=>{
  resetObstacles(2)
  const result={}
  const root=branch(2,'root',new Vector3(-1,-6,0),new Vector3(1,-4,0),.2)
  assert.ok(verticalSection(root,0,0,result))
  check(result.top,5-.2*Math.SQRT2)
  check(result.bottom,5+.2*Math.SQRT2)
  assert.ok(verticalSection(root,-1.1,0,result))
  check(result.bottom,6+Math.sqrt(.03))
  assert.equal(verticalSection(root,0,.21,result),false)
  const mast=branch(2,'mast',new Vector3(1,-2,1),new Vector3(1,-8,1),.25)
  assert.ok(verticalSection(mast,1,1,result))
  check(result.top,1.75)
  check(result.bottom,8.25)
})

test('Only crossing obstacles are plotted and streamed reefs vanish on unload',()=>{
  resetObstacles(4)
  const draw=profileSampler()
  const pier=obstacle(4,'pier',1000,-50,2,2,-2,1)
  const pos=new Vector3(1000,0,0), target=new Vector3(1000,-9,-10)
  const hits=[]
  const run=()=>draw(pos,0,4,'dive',target,4,(f,top,bottom)=>hits.push([f,top,bottom]))
  run()
  assert.equal(hits.length,0)
  syncReefs(4,[{x:pier.x,z:-4,rx:1,rz:1,low:-6,high:-3}])
  run()
  assert.ok(hits.length>0)
  assert.ok(hits.every(([f,top,bottom])=>f>0 && f<1 && top>=3 && bottom<=6))
  hits.length=0
  syncReefs(4,[])
  run()
  assert.equal(hits.length,0)
})

test('Vertical pitch prediction ray reflects current view angle, clips to chart bounds, and signals star alignment',()=>{
  const base={origin:.12,goal:.62,range:20,depth:5,targetDepth:9,maxDepth:24}
  // Horizontal pitch=0 passes 4m above the 9m star
  const flat=predictPitchRay({...base,pitch:0})
  check(flat.endFraction,1)
  check(flat.endDepth,5)
  check(flat.predictedAtGoal,5)
  check(flat.miss,-4)
  assert.equal(flat.onTarget,false)

  // Aiming down at atan2(4, 10) hits the star dead-center
  const aimed=predictPitchRay({...base,pitch:Math.atan2(4,10)})
  check(aimed.predictedAtGoal,9)
  assert.ok(Math.abs(aimed.miss)<1e-5)
  assert.equal(aimed.onTarget,true)

  // Steep upward pitch clips cleanly at sea surface (0m)
  const up=predictPitchRay({...base,pitch:-Math.PI/4})
  check(up.endDepth,0)
  check((up.endFraction-base.origin)*base.range,5)
  assert.equal(up.onTarget,false)

  // Steep downward pitch clips cleanly at maxDepth
  const down=predictPitchRay({...base,pitch:Math.PI/3})
  check(down.endDepth,24)
  assert.ok(down.endFraction<1)

  // Return ascent phase (origin === goal, targetDepth === 0) aligns when pitching upward
  const ascentFlat=predictPitchRay({origin:.5,goal:.5,range:12,depth:6,targetDepth:0,pitch:0,maxDepth:20})
  assert.equal(ascentFlat.onTarget,false)
  const ascentUp=predictPitchRay({origin:.5,goal:.5,range:12,depth:6,targetDepth:0,pitch:-0.45,maxDepth:20})
  assert.equal(ascentUp.onTarget,true)
  assert.ok(ascentUp.endDepth<6)
})
