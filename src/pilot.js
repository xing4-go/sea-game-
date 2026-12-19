import {obstaclesAt} from './collision.js'

// Build a one-metre occupancy grid only on a stalled approach. Allow enough
// clearance to turn the bow, not just pass the centre point.
function detour(stage,depth,dive,pos,target){
 const width=105,size=width*92
 const mask=new Uint8Array(size)
 const index=(x,z)=>Math.round(z+53)*width+Math.round(x+52)
 const point=i=>({x:i%width-52,z:Math.floor(i/width)-53})
 const clearance=dive?1.65:2.6
 for(const a of obstaclesAt(stage,depth,dive)){
  if(!a.active)continue
  const reach=Math.ceil(Math.max(a.rx,a.rz)+clearance+1)
  const c=Math.cos(a.angle),s=Math.sin(a.angle)
  const box=a.kind==='pier'||a.kind==='wreck'
  for(let z=Math.max(-53,Math.floor(a.z)-reach);z<=Math.min(38,a.z+reach);z++){
   for(let x=Math.max(-52,Math.floor(a.x)-reach);x<=Math.min(52,a.x+reach);x++){
    const u=(x-a.x)*c+(z-a.z)*s,v=(z-a.z)*c-(x-a.x)*s
    const blocked=box?Math.abs(u)<a.rx+clearance&&Math.abs(v)<a.rz+clearance:
     (u/(a.rx+clearance))**2+(v/(a.rz+clearance))**2<1
    if(blocked)mask[index(x,z)]=1
   }
  }
 }
 // Search backwards so the vessel can retreat to the nearest reachable water.
 const start=index(target.x,target.z)
 const queue=[start],parent=new Int32Array(size).fill(-1)
 parent[start]=start
 let best=start,score=Infinity
 for(let n=0;n<queue.length;n++){
  const i=queue[n],p=point(i)
  const dist=(p.x-pos.x)**2+(p.z-pos.z)**2
  if(dist<score){best=i;score=dist}
  if(dist<.5)break
  for(const next of [i-1,i+1,i-width,i+width]){
   if(next<0||next>=size||mask[next]||parent[next]!==-1||Math.abs(next%width-i%width)>1)continue
   parent[next]=i
   queue.push(next)
  }
 }
 const path=[]
 for(let i=best;i!==start;i=parent[i])path.push(point(i))
 path.push(point(start))
 const result=[]
 for(let i=0;i<path.length-1;){
  const p=path[i]
  result.push(p)
  let j=i+1
  for(;j<path.length;j++){
   const q=path[j],count=2*Math.ceil(Math.hypot(q.x-p.x,q.z-p.z))
   let clear=true
   for(let k=1;k<=count;k++){
    if(mask[index(p.x+(q.x-p.x)*k/count,p.z+(q.z-p.z)*k/count)]){clear=false;break}
   }
   if(!clear)break
  }
  i=Math.max(i+1,j-1)
 }
 return result
}

export function pilot(){
 let waypoint=null,path=[],best=Infinity,stall=0,ascend=false
 return (stage,dive,pos,depth,target,dt)=>{
  if(target!==waypoint){
   waypoint=target;path=[];stall=0;best=Infinity;ascend=false
  }
  if(!target)return null
  const range=p=>Math.hypot(p.x-pos.x,p.z-pos.z)
  while(path.length&&range(path[0])<1.05){path.shift();best=Infinity}
  const dist=range(path[0]??target)
  if(dist<best-.26||dist<1.2){best=dist;stall=0}
  else stall+=dt
  if(stall>2.25){
   ascend=dive&&stage!==2
   path=detour(stage,ascend?4:depth,dive,pos,target)
   stall=0;best=Infinity
  }
  if(ascend&&range(target)<1.5)ascend=false
  const aim=path[0]??target
  return {x:aim.x,z:aim.z,y:ascend?-4:target.y}
 }
}
