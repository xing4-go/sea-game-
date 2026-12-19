import {pilot} from './pilot.js'
import {moveBody} from './collision.js'
import {ground} from './seabed.js'
import {createChart} from './chart.js'
import {protectView} from './sightline.js'
import {paintObjects} from './impasto.js'
import {diver,buoyancy} from './motion.js'
import {trail,pearlCount} from './trail.js'
import {paused,ping} from './animals.js'
import * as T from 'three'
import {biomes} from './biomes.js'
import { ocean, wave } from './paint.js'
import { boat, landscape, reef, mesh, group, glow } from './world.js'

const $=id=>document.getElementById(id)
const renderer=new T.WebGLRenderer({antialias:true})
$('game').prepend(renderer.domElement)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(61,1,.08,500)
scene.background=new T.Color(0x072a50)
scene.fog=new T.FogExp2(0x608ac0,.008)
const sun=new T.DirectionalLight(0xffe2b3,2.3)
sun.position.set(8,17,7)
scene.add(new T.HemisphereLight(0xe3fbff,0x45799e,2),sun)
const updateWater=ocean(scene)
const showCoast=landscape(scene)

const updateReef=reef(scene),ship=boat(scene)
const swimmer=diver(scene)
const floatShip=buoyancy(scene,ship)
let swimHeading=0,surge=0,lastImpact=-10,knock=0
const route=trail(scene)
paintObjects(scene)
const protect=protectView(scene,ship,swimmer,renderer)
const drawChart=createChart()
const guide=pilot()
let step=0,heading=0,turn=0,verticalSpeed=0
const beam=new T.PointLight(0x85ffed,32,10)
swimmer.add(beam)
const stars=[]
for(let i=0;i<10;i++){
 const star=group(scene)
 for(let j=0;j<4;j++){
 const ray=mesh(star,new T.OctahedronGeometry(1),j<2?0xfff7a0:0xffbf39,0,0,0,false)
 ray.scale.set(.125,[1,.73,.46,.46][j],.125)
 ray.rotation.z=[0,1.57,.785,-.785][j]
 }
 glow(star,0,0,0,5,0xffbc28)
 stars.push(star)
}
const gate=group(scene,0,.1,-12)
for(let j=0;j<38;j++){
 const radius=3.6*(1-j/38)
 mesh(gate,new T.SphereGeometry(.064+.058*j/38,10,8),0xffde66,radius*Math.sin(j*.35),.4+j*.022,radius*Math.cos(j*.35),false)
}
glow(gate,0,1,0,9,0xffc855)
const veil=document.createElement('div')
veil.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:1;background:linear-gradient(#d5fff9,#45bccc 47%,#055e83)'
$('game').append(veil)
const pulse=mesh(scene,new T.SphereGeometry(1,32,24),0x8fffea,0,0,0,false)
pulse.material.transparent=true
pulse.material.wireframe=true
pulse.material.depthWrite=false
let echo=-10
const bubbles=new T.Group()
scene.add(bubbles)
for(let i=0;i<38;i++){
 const bubble=mesh(bubbles,new T.SphereGeometry(.035+(i%6)*.011,9,6),0xccffff,0,0,0,false)
 bubble.material.transparent=true
 bubble.material.depthWrite=false
}
let tilt=0,bodyTilt=0,arrival=0
const pos=new T.Vector3(),vel=new T.Vector3(),keys=new Set()
let stage=0,phase='sail',yaw=0,pitch=0,depth=0,auto=false,started=false
let audio,muted=false,toastTimer,drag
function note(freq){
 if(!audio||muted)return
 const osc=audio.createOscillator(),gain=audio.createGain()
 osc.frequency.value=freq
 gain.gain.setValueAtTime(.09,audio.currentTime)
 gain.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+1.6)
 osc.connect(gain).connect(audio.destination);osc.start();osc.stop(audio.currentTime+1.7)
}
function tell(message){
 $('toast').textContent=message;$('toast').classList.add('show')
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2250)
}
window.addEventListener('discovery',({detail})=>{
 tell('图鉴新增 · '+detail)
 note(660)
 if(detail==='座头鲸'){note(98);note(103)}
})
function chapter(){
 step=0;heading=0;swimHeading=0;bodyTilt=0;turn=0;verticalSpeed=0;surge=0;knock=0
 
 showCoast(stage)
 sun.color.setHex(biomes[stage].light)
 phase='sail';depth=0;yaw=0;pitch=0;auto=false
 pos.set(0,0,8);vel.setScalar(0)
 stars.forEach((star,i)=>{
 const angle=i*.59
 star.visible=true
 star.position.set(i===0?2.4:Math.sin(angle)*(stage===2?6:15+stage*3),1,1-(1-Math.cos(angle))*17-i*.66)
 })
 $('chapterName').textContent=biomes[stage].name
 $('chapterNo').textContent='CHAPTER '+['I','II','III','IV','V'][stage]
}
chapter()
$('start').onclick=()=>{
 started=true;$('intro').hidden=true
 audio=new AudioContext();note(392)
}
$('sound').onclick=()=>{muted=!muted;$('sound').textContent=muted?'×':'♫';note(523)}
$('restart').onclick=()=>{stage=0;chapter();$('end').hidden=true;started=true}
function navigate(){if(started)auto=!auto}
$('action').onclick=navigate
function press(key){
 if(key==='b'){$('journal').click();return}
 if(paused())return
 if(!started)return
 if(key==='r'&&(phase==='dive'||phase==='return')&&elapsed-echo>3){
  ping();echo=elapsed;pulse.position.copy(swimmer.position)
  note(330);if(stage===3)note(88)
  return
 }
 if(key==='f'||key==='enter'){navigate();return}
 if(['w','a','s','d',' ','shift'].includes(key)){
 auto=false;keys.add(key)
 if(key==='shift'&&phase==='sail')tell('集齐 10 颗星光后开启潜水旋涡')
 }
}
onkeydown=e=>{if(!e.repeat){if(e.key===' '||e.key==='Enter')e.preventDefault();press(e.key.toLowerCase())}}
onkeyup=e=>keys.delete(e.key.toLowerCase())
onblur=()=>{keys.clear();drag=null}
for(const btn of document.querySelectorAll('[data-key]')){
 btn.onpointerdown=e=>{btn.setPointerCapture(e.pointerId);press(btn.dataset.key)}
 btn.onlostpointercapture=()=>keys.delete(btn.dataset.key)
}
const canvas=renderer.domElement
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];auto=false}
canvas.onlostpointercapture=()=>drag=null
canvas.onpointermove=e=>{
 if(!drag)return
 heading+=(e.clientX-drag[0])*.005
 pitch=T.MathUtils.clamp(pitch+(e.clientY-drag[1])*.004,-.38,.48)
 drag=[e.clientX,e.clientY]
}
function resize(){
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
 renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight)
}
onresize=resize;resize()
const distance=m=>Math.hypot(m.x-pos.x,m.z-pos.z)
const rot=a=>Math.atan2(Math.sin(a),Math.cos(a))
const held=k=>Number(keys.has(k))
let elapsed=0,prev=performance.now()
function frame(now){
 const dt=T.MathUtils.clamp((now-prev)/1000,0,.08)
 prev=now
 if(paused()){requestAnimationFrame(frame);return}
 elapsed+=dt
 const t=elapsed,limit=biomes[stage].depth
 const remaining=stars.filter(s=>s.visible)
 const nearest=remaining.sort((a,b)=>distance(a.position)-distance(b.position))[0]
 const inWater=phase==='dive'||phase==='return'
 const path=route(stage,step,inWater,t)
 const goal=path[0]
 const target=inWater?goal:(nearest?.position??gate.position)
 let d=distance(target)
 const aim=guide(stage,inWater,pos,depth,auto&&phase!=='return'?target:null,dt)??target
 const bearing=Math.atan2(aim.x-pos.x,pos.z-aim.z)
 if(started){
 const dive=inWater
 const oldHeading=swimHeading
 const steer=held('d')-held('a')
 let throttle=held('w')-held('s')
 const error=rot(bearing-heading)
 if(auto){
  const maxTurn=dt*(dive?1.56:2.65)
  if(distance(aim)>.52&&phase!=='return')heading+=T.MathUtils.clamp(error,-maxTurn,maxTurn)
  pitch*=Math.exp(-dt*4)
  throttle=phase==='return'?0:Math.min(1,distance(aim)*.52)*Math.max(0,Math.cos(error))
 }else{
  turn+=(steer*(dive?2.45:1.83)-turn)*(1-Math.exp(-dt*7))
  heading+=turn*dt
 }
 if(auto)turn=0
 if(dive&&throttle<0)throttle=0
 const speed=(dive?(auto?3.4:4.8):10.5)*(1-.53*Math.min(1,Math.abs(turn)/1.8))
 const forwardSpeed=vel.x*Math.sin(heading)-vel.z*Math.cos(heading)
 const accel=1-Math.exp(-dt*(dive?7:throttle>0?1.42:3.25))
 let cruise=T.MathUtils.lerp(forwardSpeed,speed*throttle,accel)
 if(!dive&&throttle>0)cruise=T.MathUtils.clamp(cruise+surge*dt,0,12.8)
 vel.set(Math.sin(heading)*cruise,0,-Math.cos(heading)*cruise)
 if(dive){
  let vertical=held('shift')-held(' ')
  if(auto)vertical=phase==='return'?-1:T.MathUtils.clamp((-aim.y-depth)*.72,-1,1)
  else if(depth<4&&!vertical&&phase==='dive')vertical=1
  verticalSpeed+=(vertical*(auto?2.85:3.65)-verticalSpeed)*(1-Math.exp(-dt*6))
 }
 const oldTilt=bodyTilt
 bodyTilt+=(-Math.atan2(verticalSpeed,Math.max(1.2,vel.length()))-bodyTilt)*(1-Math.exp(-dt*5))
 const result=moveBody({pos,vel,depth,verticalSpeed,heading,oldHeading,stage,dive,dt,ground,oldTilt,tilt:bodyTilt})
 swimHeading=heading
 depth=result.depth
 verticalSpeed=result.verticalSpeed
 d=distance(target)
 const hit=result.impact
 if(hit.strength>1.2&&t-lastImpact>.65){
  lastImpact=t
  knock=hit.side*Math.min(1,hit.strength/5)
  if(!dive)ship.userData.impact=Math.min(1,hit.strength/7)
  note(dive?147:92)
  const names={rock:'礁石',cliff:'岩壁',root:'树根',mast:'桅杆',wreck:'沉船',pier:'码头',island:'岸礁',sand:'海床'}
  tell('触碰'+names[hit.kind]+' · 转向绕行')
 }
 if(phase==='sail'&&nearest&&d<2.7){
 nearest.visible=false
 note(392*Math.pow(2,(10-remaining.length)/10))
 if(remaining.length===1){
 phase='gate';tell('星光集齐 · 潜水旋涡已开启')
 }
 }else if(phase==='gate'&&d<3.9){
 phase='dive';depth=.05;ship.position.set(pos.x,ship.position.y,pos.z);vel.setScalar(0)
 tell('循着星珠潜游');note(196)
 }else if(dive){
 if(phase==='dive'&&step<pearlCount&&Math.hypot(d,target.y+depth)<1.68){
  step++;note(440+(step%6)*55)
  if(step===pearlCount)tell('星珠集齐 · 前往晶石')
 }else if(phase==='dive'&&step===pearlCount&&d<3.25&&Math.abs(depth-limit)<3){
 phase='return';step=pearlCount+1;tell('遗迹已唤醒 · 上浮返回海面');note(784)
 }else if(phase==='return'&&depth<=0){
 if(stage===biomes.length-1){
 started=false;auto=false;$('end').hidden=false;keys.clear()
 }else{
 stage++;arrival=1;chapter();tell('解锁新海域 · '+biomes[stage].name)
 }
 }
 }
 }
 const zone=biomes[stage]
 const swim=phase==='dive'||phase==='return'
 yaw+=rot(heading-yaw)*(1-Math.exp(-dt*(swim?3.7:3.8)))
 if(!swim){ship.position.set(pos.x,ship.position.y,pos.z);ship.rotation.y=-heading}
 surge=floatShip(dt,t,zone.swell,swim?0:vel.length(),turn)
 ship.userData.billow(t)
  swimmer.visible=swim;swimmer.position.set(pos.x,-depth,pos.z)
 swimmer.rotation.y=-heading
 swimmer.rotation.x=bodyTilt
 pulse.visible=swim&&t-echo<1.7
 if(pulse.visible){
  pulse.scale.setScalar((t-echo)*6)
  pulse.material.opacity=.19*(1-(t-echo)/1.7)
 }
 bubbles.visible=swim
 if(swim){
  bubbles.position.copy(swimmer.position)
  bubbles.children.forEach((bubble,i)=>{
   const rise=(t*(1.2+i%4*.27)+i*.87)%5
   bubble.position.set(.55*Math.sin(i*7+rise)+.09*rise,rise,.52*Math.cos(i*3)+rise*.23)
   bubble.material.opacity=Math.min(.48,(5-rise)*.2,Math.max(0,depth-rise))
  })
 }
 swimmer.userData.animate(dt,vel.length()+Math.abs(verticalSpeed))
 knock*=Math.exp(-dt*5)
 if(swim)swimmer.rotation.z+=knock*.38
 stars.forEach((m,i)=>{
 m.position.y=1.65+wave(m.position.x,m.position.z,t,zone.swell)*.63+Math.sin(t*2+i)*.22;m.rotation.y=-yaw;m.rotation.z=.16*Math.sin(t+i)
 })
 gate.visible=phase==='gate';gate.rotation.y=t
 const blend=T.MathUtils.smoothstep(depth,0,6)
 const radius=(innerWidth<700?13:10)-blend*4.8
 const height=4.55-2.62*blend
 camera.position.set(pos.x-Math.sin(yaw)*radius,height-depth,pos.z+Math.cos(yaw)*radius)
 camera.rotation.order='YXZ';camera.rotation.y=-yaw
 tilt+=(blend*(phase==='dive'?T.MathUtils.clamp(.075+Math.atan2(-target.y-depth,d+5)*.36,-.12,.27):-.09)-tilt)*(1-Math.exp(-dt*2.4))
 camera.rotation.x=-.174-pitch-tilt
 const line=wave(camera.position.x,camera.position.z,t,zone.swell)-camera.position.y
 showCoast(line>0?-1:stage)
 const wet=T.MathUtils.smoothstep(line,-.68,.72)
 arrival=Math.max(0,arrival-dt*1.45)
 const surfacing=phase==='return'&&stage<biomes.length-1?1-T.MathUtils.smoothstep(depth,0,1.45):0
 veil.style.opacity=Math.max(arrival,surfacing,.89*Math.exp(-line*line*6))
 scene.fog.density=.006+wet*.037
 scene.fog.color.setHex(zone.sky).lerp(new T.Color(zone.fog),wet)
 scene.background.copy(scene.fog.color)
 updateWater(t,camera,zone,wet,ship,swim?0:vel.length());updateReef(t,stage,swim,swimmer.position)
 $('objective').textContent={sail:'寻找散落的星光',gate:'驶入金色旋涡',dive:step<pearlCount?'循星珠潜游':'唤醒海底遗迹',return:'返回海面'}[phase]
 $('hint').textContent={sail:'靠近星光即可收集，集齐后解锁下潜。',gate:'靠近旋涡中心，自动潜入水下。',dive:'目标深度 '+(-target.y).toFixed(1)+' 米 · '+(step<pearlCount?'跟随星珠 · R 声呐':'靠近发光晶石'),return:'按住空格上浮，完成本章。'}[phase]
 $('bar').style.width=(swim?Math.min(pearlCount,step)*100/pearlCount:(10-remaining.length)*10)+'%'
 $('count').textContent=swim?Math.min(pearlCount,step)+' / '+pearlCount:10-remaining.length+' / 10'
 $('progressText').textContent=swim?'星珠':'星光'
 $('depthLabel').textContent=swim?'水下':'海面'
 $('depth').innerHTML=depth.toFixed(1)+' <small>m</small>'
 protect(camera,swim)
 if(started)drawChart({pos,heading,stage,phase,stars,route:path,target,depth})
 $('action').hidden=!started
 $('action').textContent=auto?'停止领航  ·  F':'自动领航  ·  F'
 renderer.render(scene,camera)
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
import './overlay.css'
