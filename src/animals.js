import * as T from 'three'
import {mesh,group} from './world.js'
import {biomes} from './biomes.js'
const {sin,cos,PI}=Math
const info={
 小丑鱼:'橙色身体带有白色横纹，受惊时会退回礁缝。',绿海龟:'用前鳍划水，滑翔时会缓慢改变深度。',
 草海龙:'细长的管状吻和叶片状附肢，让它隐没在海带之间。',沙丁鱼:'银色侧线、深色背部和分叉尾鳍。靠近时鱼群会散开再聚合。',
 射水鱼:'银白色体侧有深色斑带，常在红树林的水面附近巡游。',海马:'卷曲的尾巴可以抓住水草或树根。',
 蝠鲼:'宽大的胸鳍像翅膀一样起伏，头鳍引导水流。',座头鲸:'长胸鳍与水平尾叶是辨识线索。靠近时可听见鲸歌。',
 太平洋黄金水母:'琥珀色的伞盖有节律地收缩，细长触须随流漂动。',灯笼鱼:'腹侧发光器在暗水中勾出身体轮廓。'
}
let signal=0
export function ping(){
 signal=1
}
const seen=new Set(JSON.parse(localStorage.getItem('tide-log')||'[]'))
const book=document.createElement('dialog')
const toggle=document.createElement('button')
toggle.id='journal'
document.querySelector('#game').append(toggle,book)
function plate(canvas){
 const name=canvas.dataset.name
 const c=canvas.getContext('2d')
 c.translate(90,55)
 function oval(x,y,w,h,color,angle=0){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,2*PI);c.fill()
 }
 function line(points,color,width){
  c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.lineCap='round'
  for(const [x,y] of points)c.lineTo(x,y)
  c.stroke()
 }
 const silver='#b4d6d9',gold='#ffb343',teal='#53c4bc',navy='#234365'
 if(name==='太平洋黄金水母'){
  for(let j=-6;j<=6;j++)line(Array.from({length:28},(_,i)=>[j*5+sin(i*.29+j)*5,i*2.3-16]),gold,1.6)
  oval(0,-19,39,25,gold);oval(-3,-22,31,17,'#ffe192')
 }else if(name==='海马'||name==='草海龙'){
  line([[-32,-24],[-8,-34],[4,-29],[0,-14],[-10,-3],[-5,12],[17,24],[26,36],[19,43],[11,39]],gold,7)
  oval(-6,-28,11,10,gold);oval(-7,-29,3,3,navy);oval(-6,2,11,16,gold)
  if(name==='草海龙')for(let i=0;i<7;i++)oval(i*4+3,i*8-20,5,11,'#abc963',.83)
 }else if(name==='绿海龟'){
  for(const s of [-1,1])for(const x of [-28,30])oval(x,s*24,10,26,teal,-s*.8)
  oval(-48,0,18,12,teal);oval(0,0,43,30,'#7b933c')
  for(let i=-1;i<=1;i++)oval(i*22,0,9,18,'#b4c56c')
 }else if(name==='蝠鲼'){
  line([[0,0],[76,0]],silver,2)
  for(const s of [-1,1]){
   line([[-31,9*s],[-48,14*s]],silver,5)
   oval(0,s*18,12,37,'#6994b8',-.88*s)
  }
  oval(-6,0,34,17,navy)
 }else{
  const whale=name==='座头鲸',clown=name==='小丑鱼'
  const color=clown?'#f78621':whale?'#6089a6':silver
  for(const s of [-1,1])oval(57,s*8,19,5,color,.62*s)
  oval(-7,0,59,whale||clown?22:14,color)
  if(whale)oval(-9,13,32,6,silver,.62)
  if(clown||name==='射水鱼')for(let i=-1;i<2;i++)oval(i*29-7,0,5,clown?17:12,clown?'white':navy,-.15)
  if(name==='灯笼鱼')for(let i=0;i<9;i++)oval(i*9-30,8,3,3,teal)
  oval(-47,-4,4,4,'#051f33')
 }
}
function refresh(){
 toggle.textContent='生物图鉴  '+seen.size+'/'+Object.keys(info).length+' · B'
 book.innerHTML='<button id="closeBook">关闭 ×</button><h2>海洋生物图鉴</h2><p>潜游靠近生物，自动记录观察。</p>'+biomes.map(zone=>'<h3>'+zone.name+'</h3>'+zone.species.map(name=>seen.has(name)?'<p><canvas width="180" height="110" data-name="'+name+'"></canvas><b>'+name+'</b>　'+info[name]+'</p>':'<p>◇　尚未发现</p>').join('')).join('')
 book.querySelectorAll('canvas').forEach(plate)
 book.querySelector('button').onclick=()=>book.close()
}
refresh()
toggle.onclick=()=>book.open?book.close():book.showModal()
export function paused(){return book.open}
export function discover(name){
 if(seen.has(name))return
 seen.add(name);localStorage.setItem('tide-log',JSON.stringify([...seen]))
 refresh()
 window.dispatchEvent(new CustomEvent('discovery',{detail:name}))
}
function oval(g,x,y,z,a,b,c,color){
 const m=mesh(g,new T.SphereGeometry(1,20,14),color,x,y,z)
 m.material.flatShading=false
 m.scale.set(a,b,c)
 return m
}
function whale(g){
 const blue=0x244668
 oval(g,0,0,-1.25,1.63,1.44,4.85,blue)
 oval(g,0,-.63,-2,1.47,.94,3.92,0xb2ced2)
 const tail=group(g,0,0,2)
 oval(tail,0,0,1,.87,.76,2.68,blue)
 const fins=[]
 for(const s of [-1,1]){
  const fluke=oval(tail,s*1.12,0,3.83,1.65,.16,.67,blue)
  fluke.rotation.y=-s*.33
  const fin=oval(g,s*2.64,-.45,-.4,.47,.22,2.18,0x91b4bf)
  fin.rotation.y=s*.71;fins.push(fin)
  oval(g,s*1.43,.04,-3.01,.15,.13,.14,0x06101a)
  for(let j=0;j<10;j++)oval(g,s*(.25+.09*j),.57+.043*j,-5.45+.21*j,.075,.085,.094,0x608398)
 }
 return (t,player)=>{
  const a=t*.137
  g.position.set(12*sin(a),12+sin(a*2)*2,-32+5*cos(a))
  g.position.lerp(player,.32*signal)
  g.rotation.y=Math.atan2(-12*cos(a),5*sin(a))
  const proximity=1-T.MathUtils.smoothstep(player.distanceTo(g.position),4,13)
  g.position.y+=proximity*2.7
  g.rotation.z=.23*proximity
  tail.rotation.x=(.25+.1*proximity)*sin(1.7*t)
  fins.forEach((f,i)=>f.rotation.z=(i?1:-1)*.28*sin(t))
  if(player.distanceTo(g.position)<17)discover('座头鲸')
 }
}
function dragon(g,leafy){
 const path=[[.22,.27,0],[.08,.31,0],[-.05,.16,0],[.05,-.08,0],[-.12,-.21,0],[-.29,-.33,0]]
 if(!leafy)path.push([-.24,-.41,0],[-.16,-.37,0])
 const line=new T.CatmullRomCurve3(path.map(v=>new T.Vector3(...v)))
 mesh(g,new T.TubeGeometry(line,32,.032,7,false),0xffac32)
 oval(g,.08,.29,0,.073,.054,.052,0xffb73c)
 oval(g,.094,.304,.042,.017,.017,.018,0x14152a)
 oval(g,.014,0,0,.065,.15,.065,0xe3852c)
 if(leafy)for(let i=0;i<10;i++){
  const p=line.getPoint(.19+i*.078)
  oval(g,p.x-.045,p.y+.035,0,.029,.082,.017,i%2?0xf1b737:0x8fb94e).rotation.z=.78
 }
 g.scale.setScalar(leafy?.54:.29)
}
function turtle(g){
 oval(g,0,0,0,.44,.22,.62,0x567637)
 oval(g,0,-.08,-.66,.131,.12,.21,0x91b169)
 const fins=[]
 for(const s of [-1,1]){
  fins.push(oval(g,s*.57,0,-.16,.41,.044,.135,0x76a365))
  oval(g,s*.32,0,.49,.18,.044,.095,0x76a365)
 }
 for(let i=-2;i<=2;i++)oval(g,0,.195-i*i*.012,.164*i,.25,.035,.08,0x93a854)
 return t=>fins.forEach((m,i)=>m.rotation.z=(i?1:-1)*.54*sin(t*2))
}

export function wildlife(bed){
 const whaleGroup=group(bed),swim=whale(whaleGroup)
 const shell=group(bed),flap=turtle(shell)
 const dragons=Array.from({length:10},(_,i)=>{
  const g=group(bed)
  dragon(g,i<5)
  return g
 })
 const p=new T.Vector3()
 return (t,zone,player)=>{
  signal*=.985
  p.copy(player);p.y+=zone.depth+3
  whaleGroup.visible=zone.terrain==='wreck'
  if(whaleGroup.visible)swim(t,p)
  shell.visible=zone.terrain==='garden'
  if(shell.visible){
   shell.position.set(4*sin(.32*t),6+sin(t*.72),-26+3*cos(.32*t))
   shell.rotation.y=.32*t-PI/2;flap(t)
   if(shell.position.distanceTo(p)<8)discover('绿海龟')
  }
  dragons.forEach((m,i)=>{
   const leaf=i<5
   m.visible=zone.terrain===(leaf?'kelp':'mangrove')
   if(!m.visible)return
   const [x,y,z]=zone.way[i%3]
   m.position.set(x+1.05*cos(t*.47+i*3),zone.depth+3-y+.43*sin(t+i),z+.8*sin(t*.47+i))
   m.rotation.z=.18*sin(t*2+i)
   if(m.position.distanceTo(p)<3.1)discover(leaf?'草海龙':'海马')
  })
 }
}

export function school(bed){
 const fish=new T.PlaneGeometry(1,1,20,10)
 const v=fish.attributes.position
 for(let i=0;i<v.count;i++){
  const u=fish.attributes.uv.getX(i),a=fish.attributes.uv.getY(i)*2*PI
  const r=Math.pow(Math.sin(PI*u),.67)*(.65+.7*u)
  v.setXYZ(i,u-.46,.145*r*sin(a),.09*r*cos(a))
 }
 fish.computeVertexNormals()
 const geo=fish.toNonIndexed()
 const data=[...geo.attributes.position.array]
 for(const s of [-1,1])data.push(-.4,0,0,-.73,s*.195,0,-.64,0,0)
 data.push(-.13,.1,0,.14,.12,0,-.1,.235,0)
 const shape=new T.BufferGeometry()
 shape.setAttribute('position',new T.Float32BufferAttribute(data,3))
 shape.computeVertexNormals()
 const kind={value:0},clock={value:0}
 const material=new T.MeshBasicMaterial({side:T.DoubleSide})
 material.onBeforeCompile=shader=>{
  shader.uniforms.kind=kind;shader.uniforms.clock=clock
  shader.vertexShader='varying vec3 local;uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   local=position;vec3 transformed=position;
   transformed.z+=.14*max(0.,-position.x)*sin(clock*12.+instanceMatrix[3].x*2.);
  `)
  shader.fragmentShader='varying vec3 local;uniform float kind;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   vec3 paint=mix(vec3(.78,.97,1.),vec3(.018,.14,.24),smoothstep(-.04,.1,local.y));
   if(kind<.5)paint=mix(vec3(1.,.17,.012),vec3(1.),1.-smoothstep(.08,.14,abs(sin(9.*local.x+.3))));
   if(kind>1.5&&kind<2.5)paint*=1.-.9*step(.36,sin(local.x*23.))*step(-.025,local.y);
   if(kind>2.5)paint=mix(vec3(.013,.035,.13),vec3(.08,1.,.89),step(.65,sin(local.x*42.))*step(local.y,-.06));
   if(length(local.xy-vec2(.345,.026))<.044)paint=vec3(.006);
   diffuseColor.rgb=paint;
  `)
 }
 const shoal=new T.InstancedMesh(shape,material,215)
 shoal.frustumCulled=false;bed.add(shoal)
 const obj=new T.Object3D(),delta=new T.Vector3()
 return (t,zone,player)=>{
  kind.value=({garden:0,kelp:1,mangrove:2,wreck:1,canyon:3})[zone.terrain]
  clock.value=t;shoal.count=zone.fish
  const name=['小丑鱼','沙丁鱼','射水鱼','灯笼鱼'][kind.value]
  for(let i=0;i<zone.fish;i++){
   const [x,y,z]=zone.way[i%3]
   const a=t*.54+sin(i)*.87
   const size=[.116,.23,.24,.15][kind.value]
   const radius=kind.value===0?1.35:3.4
   obj.position.set(x+radius*sin(a)+cos(i*3)*1.4,zone.depth+3-y+sin(i*7+t*.67)*1.05,z+radius*cos(a)+sin(i*13)*1.5)
   delta.copy(obj.position).sub(player);delta.y-=zone.depth+3
   const distance=delta.length()
   if(distance<3.6)discover(name)
   const avoid=1.6+signal*4
   if(distance<avoid)obj.position.addScaledVector(delta.normalize(),avoid-distance)
   obj.rotation.y=a+.12*sin(i+t*4)
   obj.scale.set(size,kind.value===0?size*1.54:size,size)
   obj.updateMatrix();shoal.setMatrixAt(i,obj.matrix)
  }
  shoal.instanceMatrix.needsUpdate=true
 }
}
