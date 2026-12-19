import {Vector3,MathUtils} from 'three'
import {biomes} from './biomes.js'

const solids=biomes.map(()=>[])
const clamp=MathUtils.clamp
const boat=[[-1.48,.56],[-.83,.91],[0,1.04],[.83,.91],[1.48,.56]]
const diver=[[-1.24,.27],[-.81,.31],[-.44,.35],[0,.39],[.47,.41],[.82,.27]]

// Geometry and chart share one world-space registry. Positive y is up.
export function obstacle(stage,kind,x,z,rx,rz,low,high,angle=0){
 const a={kind,x,z,rx,rz,low,high,angle,c:Math.cos(angle),s:Math.sin(angle)}
 a.extent=Math.hypot(rx,rz)
 a.box=kind==='pier'||kind==='wreck'
 solids[stage].push(a)
 return a
}
export function branch(stage,kind,start,end,r){
 const axis=end.clone().sub(start)
 const dx=axis.x,dz=axis.z
 const a=obstacle(stage,kind,(start.x+end.x)/2,(start.z+end.z)/2,
  Math.hypot(dx,dz)/2+r,r,Math.min(start.y,end.y)-r,Math.max(start.y,end.y)+r,Math.atan2(dz,dx))
 a.segment={start,axis,lengthSq:axis.lengthSq(),r}
}

export function* obstaclesAt(stage,depth,dive){
 const y=-depth
 for(const a of solids[stage]){
  if(!dive&&a.high<-.9)continue
  const margin=dive?.39:1.04
  const active=y>=a.low-margin&&y<=a.high+margin
  if(!active&&a.segment)continue
  let factor=1
  if(active&&!a.box&&!a.segment){
   const v=clamp((2*y-a.low-a.high)/(a.high-a.low),-1,1)
   factor=Math.max(.17,Math.sqrt(1-v*v))
  }
  yield {kind:a.kind,x:a.x,z:a.z,rx:a.rx*factor,rz:a.rz*factor,angle:a.angle,active}
 }
}

const normal=new Vector3()
const point=new Vector3()
const velocity=new Vector3()

// Return penetration and write a unit separation normal. Roots use the actual
// curved model's centreline. A submerged player can swim above and below beams.
function penetration(p,r,a){
 if(a.segment){
  const {axis,start,lengthSq,r:radius}=a.segment
  normal.subVectors(p,start)
  const t=clamp(normal.dot(axis)/lengthSq,0,1)
  normal.addScaledVector(axis,-t)
  const length=normal.length()
  if(length<.00001)normal.set(1,0,0)
  else normal.multiplyScalar(1/length)
  return radius+r-length
 }
 const dx=p.x-a.x,dz=p.z-a.z
 const x=dx*a.c+dz*a.s,z=-dx*a.s+dz*a.c
 const y=p.y-(a.low+a.high)*.5,ry=(a.high-a.low)*.5
 let overlap
 if(a.box){
  normal.set(x-clamp(x,-a.rx,a.rx),y-clamp(y,-ry,ry),z-clamp(z,-a.rz,a.rz))
  const len=normal.length()
  if(len>=r)return 0
  if(len<.00001){
   const fx=a.rx-Math.abs(x),fy=ry-Math.abs(y),fz=a.rz-Math.abs(z)
   const near=Math.min(fx,fy,fz)
   if(near===fx)normal.set(Math.sign(x)||1,0,0)
   else if(near===fy)normal.set(0,Math.sign(y)||1,0)
   else normal.set(0,0,Math.sign(z)||1)
   overlap=near+r
  }else{
   normal.multiplyScalar(1/len)
   overlap=r-len
  }
 }else{
  const u=a.rx+r,v=ry+r,w=a.rz+r
  const f=x*x/(u*u)+y*y/(v*v)+z*z/(w*w)
  if(f>=1)return 0
  normal.set(x/(u*u),y/(v*v),z/(w*w))
  const len=normal.length()
  if(!len)normal.set(1,0,0)
  else normal.multiplyScalar(1/len)
  overlap=len?(1-f)/(len*(1+Math.sqrt(f))):u
 }
 const nx=normal.x,nz=normal.z
 normal.x=nx*a.c-nz*a.s
 normal.z=nx*a.s+nz*a.c
 return overlap
}

export function moveBody({pos,vel,depth,verticalSpeed,heading,oldHeading,stage,dive,dt,ground,tilt=0,oldTilt=0}){
 const maxDepth=biomes[stage].depth+1
 const probes=dive?diver:boat
 const nearby=solids[stage].filter(a=>Math.abs(a.x-pos.x)<a.extent+4&&Math.abs(a.z-pos.z)<a.extent+4&&
  -depth>=a.low-2&&-depth<=a.high+2)
 const turn=Math.atan2(Math.sin(heading-oldHeading),Math.cos(heading-oldHeading))
 velocity.set(vel.x,dive?-verticalSpeed:0,vel.z)
 const steps=Math.max(1,Math.ceil((velocity.length()*dt+Math.abs(turn)*2+Math.abs(tilt-oldTilt)*1.3)/.14))
 const center=new Vector3(pos.x,-depth,pos.z)
 const impact={strength:0,side:0,kind:''}
 function separate(amount,kind){
  if(!dive){
   const lateral=Math.hypot(normal.x,normal.z)
   if(lateral<.001)return
   normal.set(normal.x/lateral,0,normal.z/lateral)
   amount/=Math.max(.35,lateral)
  }
  center.addScaledVector(normal,amount+.0001)
  const closing=-velocity.dot(normal)
  if(closing<=0)return
  if(closing>impact.strength){
   impact.strength=closing
   impact.kind=kind
   impact.side=normal.x*Math.cos(heading)+normal.z*Math.sin(heading)
  }
  // Damp only the incoming component so glancing contact slides along the wall.
  velocity.addScaledVector(normal,closing*(closing>1.3?1.12:1))
 }
 for(let i=1;i<=steps;i++){
  const angle=oldHeading+turn*i/steps
  const pitch=oldTilt+(tilt-oldTilt)*i/steps
  const sx=Math.sin(angle)*Math.cos(pitch),cz=Math.cos(angle)*Math.cos(pitch),sy=Math.sin(pitch)
  center.addScaledVector(velocity,dt/steps)
  for(let pass=0;pass<4;pass++){
   let changed=false
   for(const [offset,r] of probes){
    point.set(center.x+offset*sx,center.y+offset*sy,center.z-offset*cz)
    if(dive){
     const floor=ground(point.x,point.z)-maxDepth-2
     if(point.y<floor+r+.05){
      normal.set(0,1,0)
      separate(floor+r+.05-point.y,'sand')
      changed=true
     }
    }
    for(const a of nearby){
     point.set(center.x+offset*sx,center.y+offset*sy,center.z-offset*cz)
     if(point.y+r<a.low||point.y-r>a.high||Math.abs(point.x-a.x)>a.extent+r||Math.abs(point.z-a.z)>a.extent+r)continue
     const amount=penetration(point,r,a)
     if(amount>0){
      separate(amount,a.kind)
      changed=true
     }
    }
   }
   center.x=clamp(center.x,-52,52)
   center.z=clamp(center.z,-53,38)
   center.y=dive?clamp(center.y,-maxDepth,0):0
   if(!changed)break
  }
 }
 pos.set(center.x,0,center.z)
 vel.set(velocity.x,0,velocity.z)
 return {depth:-center.y,verticalSpeed:-velocity.y,impact}
}
