import {discover} from './animals.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {group,mesh,glow} from './world.js'

const {sin,cos,PI,random}=Math
function shafts(parent){
 const rays=group(parent)
 const beam=new T.PlaneGeometry(1,1)
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 st;
   void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 st;
   void main(){
    float x=st.x-.5;
    float alpha=exp(-x*x*32.)*sin(3.14159*st.y)*st.y;
    gl_FragColor=vec4(.24,.72,.83,alpha*.22);
   }`
 })
 for(let i=0;i<25;i++){
  const shaft=new T.Mesh(beam,material)
  shaft.position.set((i%5-2)*6+random()*3,.5,-12-random()*23)
  shaft.scale.x=.65+random()*4
  rays.add(shaft)
 }
 return (t,zone,player)=>{
  rays.children.forEach((shaft,i)=>{
   shaft.scale.y=zone.depth+3
   shaft.position.y=shaft.scale.y*.5
   shaft.rotation.z=.29+sin(t*.36+i)*.036
  })
 }
}
const vector=(...p)=>new T.Vector3(...p)
function thread(points,radius){
 return new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length*2,radius,5,false)
}

function manta(parent){
 const body=group(parent)
 const wing=new T.PlaneGeometry(2,1,50,18)
 const pos=wing.attributes.position, colors=[]
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i), edge=Math.abs(x), v=pos.getY(i)+.5
  const span=1-edge**1.3
  pos.setXYZ(i,x*3.35,0,.84*edge+(v-.47)*span*2.65)
  const mark=Math.abs(v-.22-edge*.23)<.055&&edge<.61&&edge>.13
  const c=new T.Color(mark?0xd1fff7:edge>.91?0x5ca5bb:0x102846)
  if(random()<.09)c.lerp(new T.Color(0x90dcec),.48)
  colors.push(...c.toArray())
 }
 wing.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 const sheet=mesh(body,wing,0xffffff)
 sheet.material.vertexColors=true
 sheet.material.side=T.DoubleSide
 sheet.material.flatShading=false
 const chest=mesh(body,new T.SphereGeometry(1,24,14),0x183454)
 chest.scale.set(.57,.24,1.34)
 for(const sign of [-1,1]){
  mesh(body,thread([vector(sign*.41,0,-.78),vector(sign*.54,.06,-1.21),vector(sign*.49,.18,-1.63)],.105),0x427785)
  mesh(body,new T.SphereGeometry(.071),0xb2f7ea,sign*.52,.12,-1.05,false)
 }
 mesh(body,thread([vector(0,0,1),vector(0,-.1,2),vector(.2,0,3.35)],.032),0x183454)
 return (t,i,zone,player)=>{
  body.visible=i<zone.rays
  if(!body.visible)return
  const a=t*.23+i*2.48
  body.position.set(7*sin(a),zone.depth*(.52-.06*i)+2+sin(a*2),-22+4*cos(a))
  if(body.getWorldPosition(new T.Vector3()).distanceTo(player)<13)discover('蝠鲼')
  body.rotation.y=Math.atan2(-7*cos(a),4*sin(a))
  body.rotation.z=-.19*sin(a)
  body.scale.setScalar(i===0?1:.68)
  for(let j=0;j<pos.count;j++){
   const r=Math.abs(pos.getX(j))/3.35
   pos.setY(j,.94*r**1.64*sin(t*2.1-r*1.8+i-pos.getZ(j)*.49)+.1*(1-r))
  }
  pos.needsUpdate=true
  wing.computeVertexNormals()
 }
}

function jellyfish(parent){
 const bell=new T.SphereGeometry(1,44,22,0,2*PI,0,PI*.55)
 const p=bell.attributes.position
 const colors=[]
 for(let i=0;i<p.count;i++){
  const a=Math.atan2(p.getZ(i),p.getX(i)),y=p.getY(i)
  const rim=sin(20*a)*.045*(1-y)**4
  p.setY(i,y*.78+rim)
  const c=new T.Color(0xff8722).lerp(new T.Color(0xffef9c),Math.max(0,cos(16*a))**6*.65+Math.max(0,.2-y))
  colors.push(...c.toArray())
 }
 bell.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 const strands=[]
 for(let j=0;j<24;j++){
  const a=j*PI/12
  const path=[]
  for(let k=0;k<=14;k++){
   const u=k/14,r=(j%3?.84:.38)*(1-.46*u)+.07*sin(u*13+j)
   path.push(vector(r*sin(a)+u*.24*sin(u*9+j),-.05-u*(1.7+randomLength(j)),r*cos(a)+.13*sin(u*8)))
  }
  strands.push(thread(path,j%3?.012:.055))
 }
 function randomLength(index){return 1.32*(1+sin(index*17))*.5}
 const tentacles=mergeGeometries(strands)
 const pulse={value:0}
 const fiber=new T.MeshBasicMaterial({color:0xffba51,transparent:true,opacity:.73,depthWrite:false})
 fiber.onBeforeCompile=shader=>{
  shader.uniforms.pulse=pulse
  shader.vertexShader='uniform float pulse;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   'vec3 transformed=position; transformed.xz+=position.y*.13*vec2(sin(pulse+position.y*1.6+position.z),cos(pulse*.75+position.y));')
 }
 const amber=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.76,side:T.DoubleSide,depthWrite:false})
 const bodies=Array.from({length:24},(_,i)=>{
  const g=group(parent)
  const cap=new T.Mesh(bell,amber)
  g.add(cap,new T.Mesh(tentacles,fiber))
  glow(g,0,.15,0,4.5,0xff9321)
  const heart=mesh(g,new T.SphereGeometry(.52,16,10),0xffcb59,0,.1,0,false)
  heart.scale.y=.53
  g.scale.setScalar(i<2?.35:.16+random()*.18)
  return {g,cap}
 })
 return (t,zone,player)=>{
  pulse.value=t*1.5
  bodies.forEach(({g,cap},i)=>{
   g.visible=i<zone.jellies
   if(!g.visible)return
   const a=t*.32+i*3.7,breathe=sin(t*2.34+i*4)
   const x=(i%2?1:-1)*(i<2?3.45:2+((i*3.71)%8))
   g.position.set(x+.82*sin(a),i<2?zone.depth*.49+sin(a)+i*1.7:3+(i*7.21)%(zone.depth-2)+sin(a),i<2?-17-3*i:-12-i*.84+2*cos(a))
   if(g.getWorldPosition(new T.Vector3()).distanceTo(player)<9)discover('太平洋黄金水母')
   g.rotation.z=.19*sin(a)
   cap.scale.set(1+.11*breathe,1-.13*breathe,1+.11*breathe)
  })
 }
}

function coral(parent){
 const pieces=[]
 function bud(start,direction,length,radius,level){
  const end=start.clone().addScaledVector(direction,length)
  const stem=new T.CylinderGeometry(radius*.66,radius,length,6)
  stem.applyQuaternion(new T.Quaternion().setFromUnitVectors(vector(0,1,0),direction))
  stem.translate(...start.clone().lerp(end,.5).toArray())
  pieces.push(stem.toNonIndexed())
  if(!level){
   pieces.push(new T.IcosahedronGeometry(radius*.88,0).translate(...end.toArray()))
   return
  }
  for(const side of [-1,1]){
   const axis=direction.clone().add(vector(side*(.39+random()*.52),.19,random()-.5)).normalize()
   bud(end,axis,length*.77,radius*.73,level-1)
  }
 }
 for(let i=-1;i<=1;i++)bud(vector(0,0,0),vector(.64*i,1,i*.23).normalize(),.59,.122,4)
 const shape=mergeGeometries(pieces)
 const values=[]
 for(let i=0;i<shape.attributes.position.count;i++){
  const y=shape.attributes.position.getY(i)
  values.push(.43+.61*y,.25+.59*y,.38+.66*y)
 }
 shape.setAttribute('color',new T.Float32BufferAttribute(values,3))
 const colony=new T.InstancedMesh(shape,new T.MeshStandardMaterial({vertexColors:true}),132)
 parent.add(colony)
 const obj=new T.Object3D()
 for(let i=0;i<132;i++){
  const x=(i%2?1:-1)*(i<18?3.1+random()*3:6+random()*27)
  obj.position.set(x,0,i<18?-13-i*.82:-44+random()*62)
  obj.rotation.y=random()*PI
  obj.scale.setScalar(.5+random()*1.4)
  obj.updateMatrix();colony.setMatrixAt(i,obj.matrix)
 }
 let current
 return zone=>{
  if(zone===current)return
  current=zone
  colony.count=zone.colonies
  for(let i=0;i<colony.count;i++)colony.setColorAt(i,new T.Color(zone.coral[i%3]))
  if(colony.instanceColor)colony.instanceColor.needsUpdate=true
 }
}

export function marineLife(bed){
 const rays=Array.from({length:5},()=>manta(bed))
 const jellies=jellyfish(bed)
 const garden=coral(bed)
 const light=shafts(bed)
 return (t,zone,player)=>{
  rays.forEach((update,i)=>update(t,i,zone,player))
  jellies(t,zone,player)
  garden(zone)
  light(t,zone)
 }
}
