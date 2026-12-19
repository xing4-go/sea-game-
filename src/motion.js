import * as T from 'three'
import {group,mesh} from './world.js'
import {wave} from './paint.js'

export function diver(scene){
 const root=group(scene)
 root.rotation.order='YXZ'
 function part(parent,x,y,z,w,h,l,color=0x10223b){
  const shape=mesh(parent,new T.SphereGeometry(1,18,12),color,x,y,z)
  shape.scale.set(w,h,l)
  shape.material.flatShading=false
  return shape
 }
 const gold=0xff992e, turquoise=0x44dbc7
 part(root,0,0,-.06,.246,.154,.437)
 part(root,0,.018,-.54,.161,.163,.184)
 part(root,0,.012,-.676,.168,.09,.086,turquoise)
 part(root,0,-.09,-.67,.074,.068,.08)
 part(root,0,.177,-.045,.121,.11,.321,0xc1d8e5)
 for(const z of [-.19,.085])part(root,0,.172,z,.125,.118,.035)
 part(root,0,.16,-.37,.06,.06,.06,gold)
 const hose=new T.CatmullRomCurve3([new T.Vector3(0,.18,-.37),new T.Vector3(.32,.17,-.45),new T.Vector3(.22,-.085,-.68),new T.Vector3(0,-.09,-.72)])
 mesh(root,new T.TubeGeometry(hose,20,.018,7,false),0x152337)
 const limbs=[-1,1].map(s=>{
  const shoulder=group(root,s*.21,0,-.29)
  part(shoulder,0,0,0,.093,.092,.112,gold)
  part(shoulder,0,0,-.154,.071,.07,.182)
  const elbow=group(shoulder,0,0,-.29)
  part(elbow,0,0,-.14,.059,.055,.17)
  part(elbow,0,0,-.29,.063,.04,.08,turquoise)
  const hip=group(root,s*.103,0,.24)
  part(hip,0,0,.19,.102,.096,.25)
  part(hip,0,0,.347,.097,.084,.04,gold)
  const knee=group(hip,0,0,.39)
  part(knee,0,0,.18,.076,.074,.228)
  const ankle=group(knee,0,0,.34)
  part(ankle,0,0,.08,.071,.062,.14)
  part(ankle,0,0,.255,.102,.021,.235,turquoise)
  part(ankle,0,.015,.225,.018,.018,.216)
  return {s,shoulder,elbow,hip,knee,ankle}
 })
 let beat=0
 root.userData.animate=(dt,speed)=>{
  beat+=dt*(2.2+Math.min(5,speed*1.5))
  for(const {s,shoulder,elbow,hip,knee,ankle} of limbs){
   hip.rotation.x=s*.34*Math.sin(beat)
   knee.rotation.x=-.32+s*.31*Math.sin(beat-.93)
   ankle.rotation.x=.23+s*.21*Math.sin(beat-1.5)
   shoulder.rotation.y=-s*(.55+.49*Math.sin(beat*.5))
   shoulder.rotation.x=-.28+.22*Math.cos(beat*.5)
   elbow.rotation.y=s*(.56+.38*Math.cos(beat*.5))
  }
  root.rotation.z=Math.sin(beat*.5)*.087
 }
 return root
}

// Apply hydrostatic spring forces at bow, stern and both gunwales in hull space.
export function buoyancy(scene,ship){
 const spray=Array.from({length:620},()=>({age:1,v:new T.Vector3(),p:new T.Vector3()}))
 const geom=new T.BufferGeometry()
 const xyz=new T.BufferAttribute(new Float32Array(spray.length*3),3)
 const life=new T.BufferAttribute(new Float32Array(spray.length),1)
 geom.setAttribute('position',xyz)
 geom.setAttribute('life',life)
 const drops=new T.Points(geom,new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:`attribute float life;varying float opacity;
   void main(){
    opacity=life;
    vec4 p=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(132.*life/max(.4,-p.z),1.,24.);
   }`,
  fragmentShader:`varying float opacity;
   void main(){
    float r=length(gl_PointCoord-.5);
    gl_FragColor=vec4(.87,.97,1.,opacity*(1.-smoothstep(.19,.5,r)));
   }`
 }))
 drops.frustumCulled=false
 scene.add(drops)
 let heave=0,pitch=0,roll=0,cursor=0,slam=0,previousBow=0
 ship.rotation.order='YXZ'
 return (dt,t,swell,speed,turn)=>{
  const {x,z}=ship.position,s=Math.sin(ship.rotation.y),c=Math.cos(ship.rotation.y)
  const water=(a,b)=>wave(x+a*c+b*s,z-a*s+b*c,t,swell)
  const bow=water(0,-1.78),stern=water(0,1.56)
  const left=water(-.84,0),right=water(.84,0)
  const approach=T.MathUtils.clamp((bow-previousBow)/Math.max(.008,dt)-heave-1.78*pitch,0,7)
  previousBow=bow
  const contact=T.MathUtils.smoothstep(bow-ship.position.y-1.78*ship.rotation.x,-.18,.34)
  const hit=contact*approach*Math.min(1,speed/6)
  if(ship.userData.impact){
   slam=ship.userData.impact
   pitch-=slam*.85
   roll+=slam*turn*.26
   ship.userData.impact=0
  }
  slam=Math.max(slam*Math.exp(-dt*4.6),Math.min(1,hit*.33))
  ship.userData.slam=slam
  const iterations=Math.max(1,Math.ceil(dt*90)),h=dt/iterations
  for(let j=0;j<iterations;j++){
   const submerged=(height,arm)=>Math.max(0,height-ship.position.y+.335+arm)
   const front=submerged(bow,-1.78*ship.rotation.x)
   const rear=submerged(stern,1.56*ship.rotation.x)
   const port=submerged(left,.84*ship.rotation.z)
   const starboard=submerged(right,-.84*ship.rotation.z)
   const support=front+rear+port+starboard
   heave+=(support*6.45-9.81-heave*3.2+hit*.82)*h
   pitch+=((front-rear)*11.2+hit*1.28-4.35*pitch-1.1*ship.rotation.x+speed*.072)*h
   roll+=((starboard-port)*13-roll*4.9-turn*speed*.14)*h
   ship.position.y+=heave*h
   ship.rotation.x=T.MathUtils.clamp(ship.rotation.x+pitch*h,-.5,.5)
   ship.rotation.z=T.MathUtils.clamp(ship.rotation.z+roll*h,-.46,.46)
  }
  const count=Math.floor(dt*(hit*340+slam*220+speed*4)+Math.random())
  for(let i=0;i<count;i++){
   const drop=spray[cursor++%spray.length],side=Math.random()<.5?-1:1
   const outward=side*(1.6+Math.random()*(2.5+slam*3)),along=speed*(.08+.55*Math.random())
   const sideOffset=side*(.38+Math.random()*.47)
   drop.age=0
   drop.p.set(x-1.55*s+sideOffset*c,Math.max(bow,ship.position.y+1.52*ship.rotation.x)+.075,z-1.55*c-sideOffset*s)
   drop.v.set(c*outward-s*along,1.4+Math.random()*(1.3+slam*4.2),-s*outward-c*along)
  }
  spray.forEach((drop,i)=>{
   if(drop.age>=.9)return
   const {p,v}=drop
   drop.age+=dt
   v.y-=9.81*dt;p.addScaledVector(v,dt)
   xyz.setXYZ(i,p.x,p.y,p.z)
   life.setX(i,Math.max(0,1-drop.age/.9))
  })
  xyz.needsUpdate=true;life.needsUpdate=true
  const grade=(bow-stern)/3.34
  return -Math.min(23,hit*4.6)-9.81*Math.sin(ship.rotation.x)-grade*6
 }
}
