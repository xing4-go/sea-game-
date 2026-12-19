import {obstacle} from './collision.js'
import {seabed} from './seabed.js'
import {wildlife,school} from './animals.js'
import {marineLife} from './life.js'
import {biomes} from './biomes.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
const rand=Math.random, PI=Math.PI
export function group(parent,x=0,y=0,z=0){
 const g=new T.Group()
 parent.add(g);g.position.set(x,y,z)
 return g
}
export function mesh(parent,geo,color,x=0,y=0,z=0,lit=true){
 const mat=lit?new T.MeshStandardMaterial({color,flatShading:true}):new T.MeshBasicMaterial({color})
 const m=new T.Mesh(geo,mat)
 m.position.set(x,y,z);parent.add(m)
 return m
}
function rock(g,x,y,z,a,b,c,color){
 const m=mesh(g,new T.IcosahedronGeometry(1,1),color,x,y,z)
 m.scale.set(a,b,c)
 return m
}
function pillar(g,x,y,z,a,b,h,color){
 return mesh(g,new T.CylinderGeometry(a,b,h,10),color,x,y,z)
}
function combine(g){
 const parts=g.children.map(m=>{
 m.updateMatrix()
 const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry
 geo.applyMatrix4(m.matrix)
 geo.deleteAttribute('uv')
 const cols=new Float32Array(geo.attributes.position.count*3)
 for(let i=0;i<cols.length;i+=3)m.material.color.toArray(cols,i)
 geo.setAttribute('color',new T.BufferAttribute(cols,3))
 return geo
 })
 g.clear()
 g.add(new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,flatShading:true})))
}
const glowMap=(()=>{
 const c=document.createElement('canvas');c.width=c.height=128
 const ctx=c.getContext('2d'),fill=ctx.createRadialGradient(64,64,0,64,64,64)
 ;['#ffffffff','#ffffff7a','#ffffff26','#ffffff00'].forEach((v,i)=>fill.addColorStop([0,.14,.43,1][i],v))
 ctx.fillStyle=fill;ctx.fillRect(0,0,128,128)
 return new T.CanvasTexture(c)
})()
export function glow(g,x,y,z,size,color){
 const m=new T.Sprite(new T.SpriteMaterial({map:glowMap,color,blending:T.AdditiveBlending,depthWrite:false}))
 g.add(m);m.position.set(x,y,z);m.scale.setScalar(size)
 return m
}
export function boat(scene){
 const g=group(scene)
 for(let i=0;i<6;i++){
 const board=pillar(g,0,.04+i*.11,0,.66+i*.074,.57+i*.074,.13,[0x442034,0x723628,0x9e4930,0x622e23,0xb65d2a,0xffb950][i])
 board.scale.z=2.14
 }
 const deck=pillar(g,0,.66,0,.92,.93,.06,0x7c3d28)
 deck.scale.z=2.13
 pillar(g,0,2.67,0,.045,.083,4.2,0x683420)
 for(const z of [-1.2,1.25])mesh(g,new T.BoxGeometry(1.37,.1,.29),0xef9a52,0,.78,z)
 const sail=new T.PlaneGeometry(1,1,24,24)
 const v=sail.attributes.position
 for(let i=0;i<v.count;i++){
 const h=v.getY(i)+.5,u=v.getX(i)+.5
 v.setXYZ(i,(u-.63)*(1-h)*3+.07,1.1+h*3.36,-.04-.64*Math.sin(u*PI)*(1-h)-.35*u)
 }
 sail.computeVertexNormals()
 const cloth=mesh(g,sail,0xffce84)
 cloth.material.side=T.DoubleSide
 cloth.material.emissive.setHex(0x925021)
 const flag=mesh(g,new T.ConeGeometry(.2,1,3),0xff4933,-.48,4.65,0,false)
 flag.rotation.z=PI/2
 for(const x of [-.6,.6]){
 pillar(g,x,1,1.26,.035,.035,.54,0x4a2422)
 mesh(g,new T.SphereGeometry(.13),0xffec8c,x,1.28,1.26,false)
 glow(g,x,1.28,1.26,2.2,0xff9d31)
 }
 const trim=group(g)
 for(const side of [-1,1]){
  const rope=[new T.Vector3(0,4.46,0),new T.Vector3(.45*side,2.42,.55),new T.Vector3(.8*side,.72,1.05)]
  mesh(trim,new T.TubeGeometry(new T.CatmullRomCurve3(rope),18,.014,5,false),0x74422a)
  for(let i=-3;i<=3;i++){
   const z=i*.46,x=side*.955*Math.sqrt(1-z*z/4.4)
   pillar(trim,x,.83,z,.033,.051,.34,0xbc7c3b)
  }
  for(const y of [1.14,1.42])pillar(trim,.6*side,y,1.26,.16,.16,.054,0x633519)
  for(let j=0;j<6;j++)pillar(trim,.6*side+.135*Math.cos(j*PI/3),1.28,1.26+.135*Math.sin(j*PI/3),.012,.012,.27,0x572717)
 }
 for(let j=-5;j<=5;j++)mesh(trim,new T.BoxGeometry(.144,.036,3.77*Math.sqrt(1-j*j/34)),j%2?0xbc7038:0x9b552b,j*.151,.7,0)
 combine(trim)
 const fabric=document.createElement('canvas')
 fabric.width=fabric.height=512
 const ctx=fabric.getContext('2d')
 ctx.fillStyle='#ffedbc';ctx.fillRect(0,0,512,512)
 for(let i=0;i<2200;i++){
  ctx.fillStyle=rand()<.5?'#92411313':'#fffce62f'
  ctx.fillRect(rand()*512,rand()*512,1+rand()*3,rand()*82)
 }
 ctx.fillStyle='#ae4024';ctx.fillRect(0,469,512,11)
 ctx.fillRect(0,488,512,5)
 ctx.fillStyle='#bd552f';ctx.font='170px Georgia';ctx.fillText('✦',218,377)
 cloth.material.map=new T.CanvasTexture(fabric)
 cloth.material.emissive.setHex(0x512608)
 g.userData.billow=t=>{
  for(let i=0;i<v.count;i++){
   const u=sail.attributes.uv.getX(i),h=sail.attributes.uv.getY(i)
   v.setZ(i,-.04-(.64+.12*Math.sin(t*2+h*3))*Math.sin(u*PI)*(1-h)-.35*u)
  }
  v.needsUpdate=true
  sail.computeVertexNormals()
  flag.rotation.x=.27*Math.sin(t*4)
 }
 const lamp=new T.PointLight(0xff9b31,10,5)
 lamp.position.set(0,1.63,1.44);g.add(lamp)
 return g
}
export function landscape(scene){
 const shores=biomes.map(zone=>{
 const shore=group(scene)
 const cliffs=group(shore)
 if(zone.coast==='open'||zone.coast==='roots')return shore
 if(zone.coast==='harbour'){
 for(let j=0;j<14;j++){
  const x=31+rand()*16,z=-38+rand()*10,h=2+rand()*4
  rock(cliffs,x,-1,z,4,h,4,0x203959)
  obstacle(0,'rock',x,z,4,4,-1-h,h-1)
 }
 obstacle(0,'pier',31.7,-33,14.42,1.82,-.86,1.55)
 obstacle(0,'pier',36,-33,1.98,1.98,-1,16)
 for(let j=0;j<21;j++){
  mesh(cliffs,new T.BoxGeometry(1.35,.18,3.6),0x8d502f,18+j*1.37,1.2,-33)
  for(const z of [-34.5,-31.5])pillar(cliffs,18+j*1.37,0,z,.14,.19,3.7,0x51352b)
 }
 const x=36,z=-33
 pillar(cliffs,x,8,z,1,1.9,11,0xffd29a)
 pillar(cliffs,x,13.6,z,1.6,1.6,.55,0x603b3b)
 pillar(cliffs,x,16,z,0,1.6,1.6,0xc94731)
 mesh(shore,new T.CylinderGeometry(.95,.95,1.4),0xffea8b,x,14.6,z,false)
 glow(shore,x,14.6,z+1.2,11,0xffc14c)
 for(const y of [5.7,10.1])pillar(cliffs,x,y,z,1.94-.078*(y-2),2-.078*(y-2),1.08,0xbf3727)
 for(let i=0;i<8;i++)pillar(cliffs,x+Math.sin(i*PI/4),14.6,z+Math.cos(i*PI/4),.054,.054,1.7,0x51332f)
 for(let i=0;i<40;i++){
  const xx=-46+i*.68,zz=-55-rand()*8
  rock(cliffs,xx,0,zz,5,3,5,0x192945)
  obstacle(0,'island',xx,zz,5,5,-3,3)
  pillar(cliffs,xx,3,zz,1.65,1.65,2.5,0x635147)
  pillar(cliffs,xx,5,zz,0,2.1,1.9,0x702c27)
  mesh(shore,new T.BoxGeometry(.55,.7,.24),0xffca57,xx,3.3,zz+1.58,false)
 }
 }else if(zone.coast==='islands'){
 for(let i=0;i<18;i++){
  const a=i*2.39,x=65*Math.sin(a),z=65*Math.cos(a)
  rock(cliffs,x,-1,z,7,6,8,0x184d49)
  obstacle(1,'island',x,z,7,8,-7,5)
  for(let j=0;j<8;j++)rock(cliffs,x+rand()*8-4,5,z+rand()*6-3,3,rand()*7+3,3,0x136047)
 }
 }
 combine(cliffs)
 return shore
 })
 return stage=>shores.forEach((shore,i)=>shore.visible=i===stage)
}
export function reef(scene){
 const bed=group(scene,0,-15,0)
 const landscape=seabed(bed)
 const life=marineLife(bed)
 const ruin=group(bed,0,0,-23)
 const core=mesh(ruin,new T.OctahedronGeometry(1.22),0xffe998,0,3,0,false)
 glow(ruin,0,3,0,10,0xffcb47)
 const moveSchool=school(bed)
 const animals=wildlife(bed)
 const points=new T.BufferGeometry()
 points.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:9000},()=>rand()*86-43),3))
 const dust=new T.Points(points,new T.PointsMaterial({color:0x96ffe5,size:.075,transparent:true,opacity:.62}))
 bed.add(dust)
 return (t,stage,active,player)=>{
 bed.visible=active
 if(!active)return
 const zone=biomes[stage]
 landscape(t,zone)
 bed.position.y=-zone.depth-3

 life(t,zone,player)
 animals(t,zone,player)
 moveSchool(t,zone,player)
 core.rotation.y=t
 dust.position.y=Math.sin(t*.35)*1.6

 }
}
