import {obstacle} from './collision.js'
import {biomes} from './biomes.js'
import * as T from 'three'
const {sin,cos,random,PI}=Math
const tau=PI*2

export function ground(x,z){
 const bank=T.MathUtils.smoothstep(Math.abs(x),7,23)
 const dunes=.52*sin(.39*x+.12*z)+.34*cos(.68*z+.13*x)+.22*sin(1.05*x-.84*z)
 return -.24+dunes*(.33+bank)+bank*(2.6+1.8*sin(x*.45+z*.17))
}

function field(g,geometry,count,place){
 const mat=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.87,vertexColors:!!geometry.attributes.color})
 const set=new T.InstancedMesh(geometry,mat,count)
 g.add(set)
 for(let i=0;i<count;i++){
  const obj=new T.Object3D()
  const color=place(obj,i)
  obj.updateMatrix()
  set.setMatrixAt(i,obj.matrix)
  set.setColorAt(i,new T.Color(color))
 }
 return set
}
function sculpt(geometry,fn){
 const p=geometry.attributes.position
 const colors=[]
 for(let i=0;i<p.count;i++){
  const [x,y,z,shade]=fn(p.getX(i),p.getY(i),p.getZ(i))
  p.setXYZ(i,x,y,z)
  colors.push(shade,shade,shade)
 }
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geometry.computeVertexNormals()
 return geometry
}

function ledge(seed){
 return sculpt(new T.SphereGeometry(1,42,30),(x,y,z)=>{
  const layer=.12*sin(y*18+1.7*x+seed)+.08*cos(z*11-3*x)+.044*sin(x*27+y*8+z*19)
  const bulge=1+layer+.13*cos(seed+z*4+x*7)+.14*y
  return [x*bulge,y+.09*sin(6*x+z*2)+.034*sin(18*z+5*x),z*bulge,.71+.29*y+layer]
 })
}
function lettuce(){
 return sculpt(new T.PlaneGeometry(1,1,54,12),(u,v)=>{
  const a=(u+.5)*tau,r=v+.52
  const flutes=sin(a*9)+.53*sin(17*a)+.28*cos(32*a)
  const width=r*(1+.09*flutes)
  return [width*sin(a),r*r*(.36+.157*flutes)+.035*sin(r*37),width*cos(a),.32+r*.8+.14*cos(r*48)]
 })
}
function sponge(){
 const profile=[[.1,0],[.14,.52],[.19,.85],[.2,.98],[.195,1],[.154,1],[.14,.96],[.11,.74],[.01,.64]]
 return sculpt(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),30),(x,y,z)=>{
  const r=1+.043*cos(Math.atan2(z,x)*13)+.028*sin(y*48)
  return [x*r+.26*y*y,y+.045*sin(12*z)*y,z*r,.33+.73*y]
 })
}
function blade(){
 return sculpt(new T.PlaneGeometry(1,1,5,38),(u,v)=>{
  const y=v+.5,edge=sin(PI*y)**.59
  return [.076*sin(y*9)+u*edge*(.112+.025*cos(y*47)),y,.054*cos(13*y)+u*.04*sin(y*22),.25+.7*y+.25*(1-Math.abs(u)*2)]
 })
}
export function seabed(bed){
 const sand=sculpt(new T.PlaneGeometry(156,156,368,368),(x,v)=>{
  const z=-v, ripple=sin(x*6+2*sin(z*.9)+.7*sin(2*x+z))
  return [x,ground(x,z)+.046*ripple,z,.74+.09*ripple+.13*sin(z*.72+x*.26)]
 })
 const floor=new T.Mesh(sand,new T.MeshStandardMaterial({vertexColors:true,roughness:1}))
 bed.add(floor)
 const flow={value:0}
 floor.material.onBeforeCompile=shader=>{
  shader.uniforms.flow=flow
  shader.vertexShader='varying vec3 reefPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nreefPoint=position;')
  shader.fragmentShader='varying vec3 reefPoint;uniform float flow;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 q=reefPoint.xz;
   float bands=sin(q.x*2.1+sin(q.y*2.+flow))+sin(q.y*2.6+cos(q.x+flow*.71))+sin(q.x*1.3+q.y*1.2+flow);
   diffuseColor.rgb*=.76+.17*sin(q.x*.5+flow*.4)+.07*bands;
   diffuseColor.rgb+=vec3(.032,.102,.096)*pow(1.-min(abs(bands)*.73,1.),5.);
  `)
 }
 const garden=new T.Group(),canyon=new T.Group(),kelp=new T.Group(),grass=new T.Group()
 bed.add(garden,canyon,kelp,grass)
 for(let variant=0;variant<3;variant++){
  const stone=ledge(variant*2.3)
  field(bed,stone,42,(o,i)=>{
   const x=(i%2?1:-1)*(3+random()*32),z=random()*59-49,s=.44+random()*2.25
   o.position.set(x,ground(x,z)-.15,z)
   o.rotation.y=random()*tau
   o.scale.set(s*1.3,s*(Math.abs(x)<9?.36:1.22),s)
   biomes.forEach((zone,stage)=>{
    const y=o.position.y-zone.depth-3
    obstacle(stage,'rock',x,z,o.scale.x*1.14,o.scale.z*1.14,y-o.scale.y*1.08,y+o.scale.y*1.08,-o.rotation.y)
   })
   return [0x356369,0x2a535b,0x4c7a77][variant]
  })
  field(canyon,stone,13,(o,i)=>{
   const x=(i%2?1:-1)*(15+random()*8),z=-46+random()*52
   o.position.set(x,0,z);o.scale.set(5,9+random()*16,5)
   const y=-biomes[4].depth-3
   obstacle(4,'cliff',x,z,5.85,5.85,y-o.scale.y*1.09,y+o.scale.y*1.09)
   return 0x46477d
  })
 }
 const plate=lettuce(),tube=sponge()
 field(garden,plate,300,(o,i)=>{
  const k=Math.floor(i/6),a=i*2.399
  const x=(k%2?1:-1)*(3.4+5*(1+sin(k*74))),z=-12-k*.59
  o.position.set(x+.35*cos(a),ground(x,z)+.12+i%6*.18,z+.35*sin(a))
  o.rotation.set(.23*sin(a),a,.26*cos(a))
  o.scale.setScalar(.48+random()*.68)
  return [0xff8162,0xffbb54,0x88cdbb,0xef86af][k%4]
 })
 field(garden,tube,230,(o,i)=>{
  const k=Math.floor(i/7),x=sin(k*4.6)*10,z=-12-k*.96
  o.position.set(x+random()*.6,ground(x,z)-.13,z+random()*.6)
  o.rotation.y=random()*tau;o.scale.setScalar(.53+random()*1.19)
  return k%2?0xffaf35:0xdb6493
 })
 const leaf=blade()
 function plants(parent,count,tall){
  const set=field(parent,leaf,count,(o,i)=>{
   const x=(i%2?1:-1)*((tall?6:1.75)+random()*15),z=random()*49-48
   o.position.set(x,ground(x,z)-.1,z)
   o.rotation.y=random()*tau
   const h=tall?5+random()*10:.37+random()*1.12
   o.scale.set(h*.67,h,h*.7)
   return [0x1e9776,0x79b854,0x39998a][i%3]
  })
  set.material.onBeforeCompile=shader=>{
   shader.uniforms.flow=flow
   shader.vertexShader='uniform float flow;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    transformed.x+=.061*position.y*position.y*sin(flow+position.y*4.+instanceMatrix[3].z);
   `)
  }
 }
 plants(kelp,268,true)
 plants(grass,1250,false)
 const sandColors={garden:0x8cbba2,kelp:0x539784,mangrove:0x938565,wreck:0x537e98,canyon:0x273960}
 return (t,zone)=>{
  flow.value=t*.39
  floor.material.color.setHex(sandColors[zone.terrain])
  kelp.visible=zone.terrain==='kelp'
  canyon.visible=zone.terrain==='canyon'
  garden.visible=zone.terrain==='garden'
  grass.visible=garden.visible||kelp.visible||zone.terrain==='mangrove'
 }
}
