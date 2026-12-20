import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {branch,moveBody,obstacle,obstaclesAt} from './src/collision.js'
import {pilot} from './src/pilot.js'

const body=(stage,dive=false)=>({
 stage,dive,depth:dive?6:0,verticalSpeed:0,heading:0,oldHeading:0,
 pos:new Vector3(),vel:new Vector3(),dt:.08,ground:()=>0
})
test('open ocean permits sailing, diving and sub travel across all former boundaries',()=>{
 for (const [dive, submarine] of [[false,false],[true,false],[true,true]]) {
  for (const direction of [-1,1]) {
   const craft = body(submarine ? 4 : 1,dive)
   craft.submarine = submarine
   craft.pos.set(direction*520,0,direction*930)
   craft.vel.set(direction*3,0,direction*4)
   moveBody(craft)
   assert.ok(craft.pos.x*direction>520 && craft.pos.z*direction>930)
  }
 }
})
test('full-speed hull cannot tunnel through a narrow pier and can reverse',()=>{
 obstacle(0,'pier',0,-4,10,.08,-1,1)
 const boat=body(0)
 for(let i=0;i<40;i++){
  boat.vel.set(0,0,-12.8)
  moveBody(boat)
  assert.ok(boat.pos.z>=-1.89)
 }
 assert.ok(boat.vel.z>0)
 boat.vel.set(0,0,4)
 const z=boat.pos.z
 moveBody(boat)
 assert.ok(boat.pos.z>z)
})
test('glancing impacts preserve tangential motion',()=>{
 obstacle(1,'pier',0,-4,10,.1,-1,1)
 const boat=body(1)
 boat.pos.z=-1.7
 boat.vel.set(5,0,-7)
 const result=moveBody(boat)
 assert.ok(result.impact.strength>6)
 assert.ok(boat.vel.x>4.9&&boat.vel.z>0)
})
test('thin slanted roots stop a swimming diver even at a frame hitch',()=>{
 branch(2,'root',new Vector3(-1,-12,-3),new Vector3(1,0,-3),.08)
 const swimmer=body(2,true)
 for(let i=0;i<20;i++){
  swimmer.vel.set(0,0,-4.8)
  moveBody(swimmer)
  assert.ok(swimmer.pos.z> -2.1)
 }
})
test('wreck is passable above deck, solid below, and shown on the same map slice',()=>{
 obstacle(3,'wreck',0,-4,4,3,-25,-8)
 const swimmer=body(3,true)
 swimmer.pos.z=-4
 assert.equal([...obstaclesAt(3,6,true)][0].active,false)
 assert.equal([...obstaclesAt(3,9,true)][0].active,true)
 swimmer.tilt=swimmer.oldTilt=-Math.PI/2
 for(let i=0;i<20;i++){
  swimmer.verticalSpeed=3
  swimmer.depth=moveBody(swimmer).depth
 }
 assert.ok(swimmer.depth>6.8&&swimmer.depth<7)
})
test('stalled pilot chooses a reachable side of an obstacle',()=>{
 obstacle(4,'rock',0,-8,4,4,-5,5)
 const guide=pilot(),target=new Vector3(0,0,-20),pos=new Vector3(0,0,-2)
 let aim
 for(let i=0;i<35;i++)aim=guide(4,false,pos,0,target,.08)
 assert.ok(aim.x!==0||aim.z>pos.z)
})
