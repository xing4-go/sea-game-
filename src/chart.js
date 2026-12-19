import {ground} from './seabed.js'
import {biomes} from './biomes.js'
import {obstaclesAt} from './collision.js'
const tau=Math.PI*2
const gold='#ffda7b',ivory='#fff5cd',mint='#8beada'

// All chapters share the same relief. Their sea levels differ by whole metres,
// so the one-metre contour lines and shading can use the same raster.
const extent=110
function relief(){
 const tile=document.createElement('canvas')
 const size=tile.width=tile.height=660
 const context=tile.getContext('2d')
 const pixels=context.createImageData(size,size)
 const stride=2*extent/size
 const previousRow=new Float32Array(size)
 for(let row=0;row<size;row++){
  let left=0
  for(let col=0;col<size;col++){
   const h=ground((col+.5)*stride-extent,(row+.5)*stride-extent)
   const above=previousRow[col]
   const slope=(h-left+h-above)/stride
   const line=Math.floor(h)!==Math.floor(left)||Math.floor(h)!==Math.floor(above)
   const light=Math.max(0,Math.min(1,(h+.45)/6+.12*slope))
   const i=(row*size+col)*4
   pixels.data[i]=17+light*40
   pixels.data[i+1]=71+light*87
   pixels.data[i+2]=93+light*56
   pixels.data[i+3]=100+light*95
   if(line){
    pixels.data[i]=117
    pixels.data[i+1]=201
    pixels.data[i+2]=192
    pixels.data[i+3]=103
   }
   previousRow[col]=left=h
  }
 }
 context.putImageData(pixels,0,0)
 // The surface view spans three times as far. Prefilter it once to avoid
 // subpixel contour shimmer during heading changes.
 const wide=document.createElement('canvas')
 wide.width=wide.height=size/2
 const overview=wide.getContext('2d')
 overview.imageSmoothingQuality='high'
 overview.drawImage(tile,0,0,wide.width,wide.height)
 return {wide,tile}
}

function drawObstacles(c,scale,pos,stage,depth,dive){
 const other=new Path2D(),solid=new Path2D()
 const range=73/scale
 for(const obstacle of obstaclesAt(stage,depth,dive)){
  const {kind,x,z,rx,rz,angle=0,active}=obstacle
  const reach=range+rx+rz
  if(Math.abs(x-pos.x)>reach||Math.abs(z-pos.z)>reach)continue
  const path=active?solid:other
  if(kind==='pier'||kind==='wreck'){
   const dx=Math.cos(angle)*rx,dz=Math.sin(angle)*rx
   const vx=-Math.sin(angle)*rz,vz=Math.cos(angle)*rz
   path.moveTo(x-dx-vx,z-dz-vz)
   path.lineTo(x+dx-vx,z+dz-vz)
   path.lineTo(x+dx+vx,z+dz+vz)
   path.lineTo(x-dx+vx,z-dz+vz)
  }else{
   path.moveTo(x+rx*Math.cos(angle),z+rx*Math.sin(angle))
   path.ellipse(x,z,rx,rz,angle,0,tau)
  }
  path.closePath()
 }
 // Fill once per layer so adjacent root segments never stack opacity.
 c.fillStyle='#6599a455'
 c.fill(other)
 c.strokeStyle='#ffbf94'
 c.lineWidth=1.8/scale
 c.lineJoin='round'
 c.stroke(solid)
 c.fillStyle='#a95241'
 c.fill(solid)
}

export function createChart(){
 const compass=document.querySelector('.compass')
 const canvas=document.createElement('canvas')
 canvas.id='chart'
 canvas.width=canvas.height=420
 canvas.setAttribute('aria-label','航向小地图，白色为自己，金色为目标，橙红为同层障碍，灰蓝为异层地形，等深线间距一米')
 compass.prepend(canvas)
 const terrain=relief()
 const distance=document.getElementById('distance')
 const sounding=document.createElement('span')
 sounding.style.cssText='display:block;font:12px/1.5 sans-serif;color:#c8f3eb;white-space:nowrap'
 const destination=document.createTextNode('')
 distance.replaceChildren(destination,sounding)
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
  c.drawImage(dive?terrain.tile:terrain.wide,-extent,-extent,extent*2,extent*2)
  c.lineWidth=1/scale
  c.strokeStyle='#84b9c396'
  c.strokeRect(-52,-53,104,91)
  drawObstacles(c,scale,pos,stage,depth,dive)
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
  const text=phase==='return'?'↑ 上浮 '+Math.ceil(depth)+' m':label+' '+Math.round(dist)+' m'+cue
  if(destination.data!==text)destination.data=text
  const clearance=Math.max(0,biomes[stage].depth+3-ground(pos.x,pos.z)-depth)
  const reading=(dive?'距底 ':'水深 ')+clearance.toFixed(1)+' m'
  if(sounding.textContent!==reading){
   sounding.textContent=reading
   sounding.style.color=clearance<1.5?'#ffad83':'#c8f3eb'
  }
 }
}
