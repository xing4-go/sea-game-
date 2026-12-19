import {obstacle,branch} from './collision.js'
import * as T from 'three'
import {mesh,group,glow} from './world.js'
import {biomes} from './biomes.js'
const V=T.Vector3
function rod(g,a,b,r,color){
 branch(3,'mast',g.localToWorld(a.clone()),g.localToWorld(b.clone()),r)
 const dir=b.clone().sub(a)
 const m=mesh(g,new T.CylinderGeometry(r*.8,r,dir.length(),18),color)
 m.position.lerpVectors(a,b,.5)
 m.quaternion.setFromUnitVectors(new V(0,1,0),dir.normalize())
 return m
}
function rootBranch(tree,points,radius){
 const curve=new T.CatmullRomCurve3(points)
 for(let i=0;i<8;i++){
  const a=curve.getPointAt(i/8).add(tree.position)
  const b=curve.getPointAt((i+1)/8).add(tree.position)
  branch(2,'root',a,b,radius*(1-.71*i/8)+.065)
 }
 const tube=new T.TubeGeometry(curve,32,1,14,false)
 const p=tube.attributes.position
 for(let i=0;i<=32;i++){
  const center=curve.getPointAt(i/32)
  for(let j=0;j<=14;j++){
   const n=i*15+j
   const r=radius*(1-.71*i/32)*(.98+.087*Math.cos(j*Math.PI*6/14+i*.15))
   const v=new V().fromBufferAttribute(p,n).sub(center).multiplyScalar(r).add(center)
   p.setXYZ(n,v.x,v.y,v.z)
  }
 }
 tube.computeVertexNormals()
 const root=mesh(tree,tube,0x77452e)
 root.material.flatShading=false
}
function wreck(g){
 const timber=0x624034
 g.rotation.z=-.19
 for(let i=-8;i<=8;i++){
  const width=3.4-.032*i*i
  const {x,y,z}=g.position
  obstacle(3,'wreck',x+.4,z+i,width+.22,.59,y-.32,y+4.19+.19*width)
  for(const side of [-1,1]){
   rod(g,new V(0,0,i),new V(side*width,4,i),.18,timber)
   if(i%3)continue
   for(let j=0;j<5;j++){
    const plank=mesh(g,new T.BoxGeometry(.18,.65,3.1),j%2?0x734a35:0x55352c,side*width*(j+1)*.16,.68*j+.65,i)
    plank.rotation.z=-side*.56
   }
  }
 }
 mesh(g,new T.BoxGeometry(4,.32,15),timber,0,2.7,0)
 for(const z of [-4,3]){
  rod(g,new V(0,2,z),new V(0,12,z),.19,timber)
  rod(g,new V(-4,9,z),new V(4,9,z),.12,timber)
  for(const s of [-1,1])rod(g,new V(0,11,z),new V(s*3,3,z+2),.035,0x302527)
 }
}

export function trail(scene){
 const routes=biomes.map(zone=>{
  const root=group(scene)
  if(zone.terrain==='wreck')wreck(group(root,-4,-zone.depth-3,-33))
  if(zone.terrain==='mangrove'){
   for(let i=0;i<20;i++){
    const tree=group(root,(i%2?1:-1)*(15.3+Math.random()*2.5),0,-14-i*1.65)

    rootBranch(tree,[new V(.4,5,0),new V(0,1,0),new V(-.4,-2,.2),new V(.3,-5,0)],.85)
    for(let j=0;j<6;j++){
     const x=Math.sin(j)*3.8,z=Math.cos(j)*3.8
     const mid=new V(.92*x,-3.2-Math.random()*2,z)
     rootBranch(tree,[new V(0,1.9-Math.random(),0),new V(.6*x,.1,.63*z),mid,new V(1.14*x,-8,1.22*z),new V(x*1.37,-14,z*1.28)],.35)
     rootBranch(tree,[mid,new V(x-.34*z,-6,z+.31*x),new V(x-.45*z,-10,z+.33*x),new V(x-.72*z,-14,z+.46*x)],.165)
     mesh(tree,new T.IcosahedronGeometry(2.8,1),0x306333,x*.5,4,z*.5)
    }
   }
  }
  const finish=new V(0,-zone.depth,-23)
  const path=new T.CatmullRomCurve3([new V(0,-3,-12),...zone.way.map(([x,y,z])=>new V(x,-y,z)),finish])
  const pearls=path.getSpacedPoints(pearlCount+1).slice(1,-1).map(position=>{
   const pearl=mesh(root,new T.SphereGeometry(.19,28,18),0xffed91,...position.toArray(),false)
   const spark=glow(pearl,0,0,0,1.68,0xffad26)
   return {pearl,spark}
  })
  return {root,pearls,finish}
 })
 return (stage,step,active,t)=>{
  routes.forEach(({root},i)=>root.visible=i===stage&&(active||biomes[i].terrain==='mangrove'))
  const {pearls,finish}=routes[stage]
  pearls.forEach(({pearl,spark},i)=>{
   pearl.visible=active&&i>=step
   const next=i===step
   pearl.scale.setScalar(next?1.35+.07*Math.sin(t*3):.88)
   pearl.material.color.setHex(next?0xfff7cc:0xffc954)
   spark.material.opacity=next?1:.58
  })
  return [...pearls.slice(step).map(({pearl})=>pearl.position),finish]
 }
}
export const pearlCount=15
