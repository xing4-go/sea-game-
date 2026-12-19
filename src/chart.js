import {banks} from './seabed.js'
import {mangroves} from './trail.js'
const tau=Math.PI*2
const gold='#ffda7b',ivory='#fff5cd',mint='#8beada'
export function createChart(){
 const compass=document.querySelector('.compass')
 const canvas=document.createElement('canvas')
 canvas.id='chart'
 canvas.width=canvas.height=420
 canvas.setAttribute('aria-label','航向小地图，金色标记为目标，白色箭头为自己')
 compass.prepend(canvas)
 const c=canvas.getContext('2d')
 c.setTransform(2.5,0,0,2.5,210,210)
 const water=c.createRadialGradient(0,0,4,0,0,82)
 water.addColorStop(0,'#113d50eb')
 water.addColorStop(1,'#04172eef')
 function circle(x,y,r,fill,stroke){
  c.beginPath();c.arc(x,y,r,0,tau)
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.stroke()}
 }
 function line(coords,color,width=1){
  c.beginPath()
  coords.forEach(([x,y])=>c.lineTo(x,y))
  c.lineWidth=width;c.strokeStyle=color;c.stroke();c.lineWidth=1
 }
 function star(x,y,r){
  c.beginPath()
  for(let i=0;i<8;i++){
   const a=i*tau/8,size=i%2?r*.33:r
   c.lineTo(x+size*Math.cos(a),y+size*Math.sin(a))
  }
  c.fillStyle=gold;c.fill()
 }
 return ({pos,heading,stage,phase,stars,route,target,depth})=>{
  const dive=phase==='dive'||phase==='return'
  const scale=dive?5.4:1.62
  const angle=heading,cs=Math.cos(angle),sn=Math.sin(angle)
  function point({x,z}){
   const dx=x-pos.x,dz=z-pos.z
   return [scale*(dx*cs+dz*sn),scale*(dz*cs-dx*sn)]
  }
  c.clearRect(-84,-84,168,168)
  circle(0,0,81,water,'#edd396aa')
  circle(0,0,73,null,'#c5e1de45')
  circle(0,0,36,null,'#c5e1de32')
  c.save()
  circle(0,0,72);c.clip()
  c.save()
  c.rotate(-heading);c.scale(scale,scale);c.translate(-pos.x,-pos.z)
  c.lineWidth=1/scale
  c.strokeStyle='#84b9c334'
  c.strokeRect(-52,-53,104,91)
  if(!dive&&stage===0){
   line([[18,-33],[40,-33]],'#e1c5969f',3)
   circle(38,-33,9,'#578283')
   circle(36,-33,2.3,ivory)
   line([[-46,-56],[-19,-56]],'#53827e',7)
  }
  if(!dive&&stage===1)for(let i=0;i<18;i++)circle(65*Math.sin(i*2.39),65*Math.cos(i*2.39),7,'#38776c')
  if(dive)for(const bank of banks){
   if(bank.canyon&&stage!==4)continue
   if(Math.hypot(pos.x-bank.x,pos.z-bank.z)<14+bank.r)circle(bank.x,bank.z,bank.r,bank.canyon?'#5c5381':'#2d5964')
  }
  if(stage===2)for(const tree of mangroves)circle(tree.x,tree.z,2.55,'#3c816e')
  if(dive&&stage===3)line([[-4,-41],[-4,-25]],'#bd966e',4)
  c.restore()
  if(phase==='sail'){
   for(const s of stars)if(s.visible)star(...point(s.position),4.1)
  }else if(phase==='dive'){
   const path=route.map(point)
   line(path,'#f6d79580',1.2)
   path.forEach(([x,y],i)=>circle(x,y,i===path.length-1?3:1.85,i===path.length-1?mint:gold))
  }
  c.restore()
  for(let i=0;i<36;i++){
   const a=i*tau/36-heading
   const s=Math.sin(a),b=-Math.cos(a)
   line([[74*s,74*b],[78*s,78*b]],i%9?'#cbdac560':gold)
  }
  c.font='bold 11px Georgia'
  c.textAlign='center';c.textBaseline='middle'
  const nx=-sn*67,ny=-cs*67
  circle(nx,ny,7,'#092236')
  c.fillStyle=ivory;c.fillText('N',nx,ny)
  if(phase!=='return'){
   let [x,y]=point(target)
   const distance=Math.hypot(x,y)
   const shrink=distance>.1?Math.min(62,Math.max(13,distance))/distance:1
   x*=shrink;y*=shrink
   line([[0,0],[x,y]],'#ffe19785')
   circle(x,y,5.5,'#f7ce5244',gold)
   if(distance>71||phase==='gate')star(x,y,4)
  }
  c.beginPath()
  c.moveTo(0,-8);c.lineTo(5.5,6);c.lineTo(0,3.5);c.lineTo(-5.5,6);c.closePath()
  c.fillStyle=ivory;c.fill();c.strokeStyle='#062234';c.stroke()
  const dist=Math.hypot(target.x-pos.x,target.z-pos.z,dive?depth+target.y:0)
  const vertical=dive?-target.y-depth:0
  const cue=Math.abs(vertical)>.8?(vertical>0?' ↓ ':' ↑ ')+Math.round(Math.abs(vertical))+' m':''
  const label=phase==='gate'?'旋涡':dive?(route.length>1?'星珠':'晶石'):'星光'
  document.getElementById('distance').textContent=phase==='return'?'↑ 上浮 '+Math.ceil(depth)+' m':label+' '+Math.round(dist)+' m'+cue
 }
}
