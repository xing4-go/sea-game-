import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from './rng.js'
import { ground, getUnderwaterRoute } from './routes.js'
import { avoidDiver, displaceDiver } from './encounters.js'
import { getObstacles, obstacleDistance } from './collision.js'

export const speciesNames = [
  ['鹦嘴鱼','蝴蝶鱼','隆头鱼'],
  ['海带鲈','豹纹鲨','海带岩鱼'],
  ['银鳞鲳','鳗鲶'],
  ['蓝鳍金枪鱼','飞鱼'],
  ['乌贼','鮟鱇鱼']
]
export const speciesInfo = {
  鹦嘴鱼:'在珊瑚枝间寻找蓝绿相间的鳞片和浅色的喙。它会低头啃食礁面的藻类。',
  蝴蝶鱼:'金黄色的扁圆身体上有一道过眼黑带。尾部的假眼斑容易让人看反它的游向。',
  隆头鱼:'鲜艳的纵纹一直延伸到尾柄，转弯时常借助胸鳍调整方向。',
  海带鲈:'橄榄色的背上散布浅色斑块。它会在海带的阴影中停留，随后突然向前冲刺。',
  豹纹鲨:'背部横跨深色鞍斑，体侧散布圆斑。贴近海底巡游时，尾鳍的长上叶左右摆动。',
  海带岩鱼:'褐色斑驳的体侧与高耸的棘状背鳍很容易藏进海带丛中。',
  银鳞鲳:'高而扁的银色身体在转向时闪光，细长的上下鳍尖像两笔弯月。',
  鳗鲶:'嘴边伸出细长触须，浅色条纹沿着柔软的身体延伸。幼鱼常结群沿水底移动。',
  蓝鳍金枪鱼:'深蓝色的背、镰刀状尾鳍和尾柄两侧的小离鳍，适合在开阔水域持续巡航。',
  飞鱼:'银蓝色的身体两侧长着宽大的胸鳍。水下收拢，离开水面后展开滑翔。',
  乌贼:'外套膜边缘的鳍像丝带一样起伏，靠近时可以看到头部前方成束的腕。',
  鮟鱇鱼:'头顶弯曲的吻触手末端亮着一小点冷光。灯下是一张长着细尖牙齿的大嘴。'
}
const names=speciesNames.flat()
const {sin,cos,PI,abs,pow,hypot,atan2}=Math
const {clamp,smoothstep}=T.MathUtils
// Length scale, body depth and half-beam, dorsal and ventral pigments, fin tint.
const traits=[
  [.44,.159,.092,0x0a8993,0x89f8b0,0xe6597f],
  [.225,.275,.066,0xff9417,0xffef70,0xf6a416],
  [.32,.116,.067,0x16a28f,0x79fac3,0xe13869],
  [.56,.166,.092,0x4f5933,0xe0cf87,0x967736],
  [1.65,.105,.096,0x777c79,0xe6dabe,0x746b65],
  [.35,.186,.104,0x703a20,0xf4b864,0xc67b33],
  [.37,.261,.064,0x6496ac,0xecffff,0x91bcd3],
  [.26,.078,.061,0x2e1d22,0x805335,0x5c4137],
  [1.89,.138,.093,0x062958,0xe2f1ff,0x184d79],
  [.36,.075,.053,0x155999,0xdcf7ff,0x6abed6],
  [.93,.139,.13,0xa84874,0xffb6ad,0xff9878],
  [.67,.247,.17,0x372a55,0x883d58,0x69395d]
]
const library=new Map()
function sculpt(id,school=false){
  const [size,depth,width,back,belly,fin]=traits[id]
  const parts=[], c=new T.Color(),d=new T.Color()
  function add(g,tint,glow=0){
    const p=g.attributes.position,colors=[],lights=[]
    for(let i=0;i<p.count;i++){
      if(typeof tint==='function')tint(p.getX(i),p.getY(i),p.getZ(i),i)
      else c.setHex(tint)
      colors.push(c.r,c.g,c.b)
      lights.push(glow)
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('glow',new T.Float32BufferAttribute(lights,1))
    g.scale(size,size,size)
    parts.push(g)
  }
  function orb(x,y,z,a,b,w,tint,glow=0){
    add(new T.SphereGeometry(1,school?7:12,school?5:8).scale(a,b,w).translate(x,y,z),tint,glow)
  }
  function curve(points,r,tint){
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),points.length*(school?2:3),r,school?4:5,false),tint)
  }
  function patch(points,tint=fin){
    const g=new T.BufferGeometry(),idx=[],uv=[]
    for(let i=0;i<points.length;i++){
      uv.push(i/points.length,0)
      if(i>1)idx.push(0,i-1,i)
    }
    g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g,tint)
  }
  const a=id===10?-.54:-.35,b=id===10?.13:.43
  function profile(t){
    if(id===10)return pow(sin(PI*t),.52)*(.77+.38*t)
    const broad=[1,6,11].includes(id)
    const thick=id===4||id===7
    return (.15*(1-t)+pow(sin(PI*t),broad?.76:.58)*(.48+.78*t))*
      (thick?.86+.48*t:1)
  }
  const nx=school?(size>1?44:34):52,ny=school?(size>1?20:16):28
  const skin=new T.PlaneGeometry(1,1,nx,ny),pos=skin.attributes.position
  for(let i=0;i<pos.count;i++){
    const t=(i%(nx+1))/nx,theta=-Math.floor(i/(nx+1))*2*PI/ny
    const r=profile(t)
    pos.setXYZ(i,a+(b-a)*t,sin(theta)*r*depth,cos(theta)*r*width)
  }
  skin.computeVertexNormals()
  add(skin,(x,y,z)=>{
    const h=y/depth
    c.setHex(belly).lerp(d.setHex(back),smoothstep(h,-.43,.59))
    function mark(color,k=1){c.lerp(d.setHex(color),k)}
    if(id===0){
      if(x>.2&&abs(h-.19*sin(x*27))<.14)mark(0xff7987)
      if(x<.23&&cos(x*68+sin(y*62))>.52)mark(0x268ab3,.66)
    }else if(id===1){
      if(abs(x-.279+.042*h)<.05||x<-.25)mark(0x181b32)
      const r=hypot(x+.135,y-.088)
      if(r<.082)mark(r<.058?0x192535:0xfff9cc)
    }else if(id===2){
      if(abs(h-.14*sin(x*10))<.19||abs(h+.54)<.091)mark(0xe9296a)
      if(h>.32&&h<.46)mark(0xffcd38)
    }else if(id===3||id===5){
      const pattern=sin(29*x+sin(17*y))*cos(49*y)+.38*cos(72*x+21*y)
      if(pattern>.48)mark(id===3?0xffefbc:0x391c19,.84)
      if(cos(x*33+h*1.7)>.43&&h>.1)mark(0x372c18,.55)
    }else if(id===4){
      if((cos(42*x+sin(h*2))>.32&&h>.42)||(cos(62*x+1.2)*cos(8*h)>.39&&h>-.52))mark(0x242634)
    }else if(id===7){
      if(abs(h-.21)<.12||abs(h+.34)<.094)mark(0xffeb96)
    }else if(id===10||id===11){
      if(cos(87*x)*sin(h*17)>.57)mark(id===10?0xffd183:0xbb87ac)
    }else if(abs(h)<.076)mark(0xe5faff)
    c.multiplyScalar(.95+.065*sin(107*x+sin(93*y)))
  })
  if(id===10){
    orb(.157,0,0,.123,.102,.118,0xb65a66)
    for(let i=0;i<10;i++){
      const q=PI*i*.2,y=sin(q)*.08,z=cos(q)*.08
      const end=i%5===0?.58:.4+.072*sin(i*4)
      curve([[.208,y,z],[.31,y*1.19,z*1.15],[end-.02,y*.91-.032,z],[end,y*.64,z*1.22]],.014,0xff997e)
    }
  }else{
    const fork=[.16,.21,.125,.161,.185,.14,.29,.055,.223,.139,.12,.122][id]
    for(const sign of [-1,1]){
      const h=sign*fork*(id===4&&sign>0?1.36:id===9&&sign<0?1.42:1)
      const tail=id===4&&sign>0?-.72:id===8?-.54:-.52
      patch([[-.318,0,0],[-.389,h*.36,0],[tail,h,0],[-.471,h*.39,0],[-.427,0,0]],id===8?0x3877a9:fin)
    }
    if(id===4||id===8){
      patch([[.119,.073,0],[-.014,.248,0],[-.004,.154,0],[-.105,.079,0]],id===8?0x37668c:fin)
      for(const sign of [-1,1]){
        patch([[-.112,sign*.063,0],[-.22,sign*.155,0],[-.205,sign*.056,0]])
        if(id===8)for(let k=0;k<6;k++){
          const x=-.203-k*.022,y=sign*(.067-k*.006)
          patch([[x,y-.016*sign,0],[x-.022,y+.026*sign,0],[x-.027,y-.016*sign,0]],0xffc440)
        }
      }
      if(id===4)for(const sign of [-1,1])for(let j=0;j<5;j++){
        const x=.151-.018*j
        curve([[x,.035,sign*.086],[x-.011,0,sign*.097],[x,-.033,sign*.088]],.003,0x3b3433)
      }
    }else{
      const h=id===6?.43:depth*1.29
      patch([[.15,depth*.72,0],[id===6?-.135:.107,h,0],[-.17,depth*1.14,0],[-.298,depth*.42,0],[-.19,0,0]])
      patch([[.04,-depth*.6,0],[-.177,-h*.93,0],[-.32,-depth*.44,0],[-.18,-.01,0]])
      if(id===3||id===5)for(let k=0;k<10;k++){
        const x=.17-k*.035
        patch([[x,depth*.8,0],[x-.038,h+(id===3?.014:.054)+.027*sin(k*.63),0],[x-.041,depth*.8,0]],0xddac64)
      }
    }
  }
  for(const s of [-1,1]){
    if(id===9){
      // A fan of fine rays across the long, swept gliding fin.
      for(let k=0;k<12;k++){
        const end=i=>[-.31+.24*(i/12)**1.6,.04+.04*sin(i*.23),s*(.23+.4*sin(i*.127))]
        patch([[.17,-.025,s*.029],end(k),end(k+1)],k%2?0x558dbe:0x80cae3)
      }
    }else if(id===10){
      const edge=k=>[-.53+.62*k/22,.021*sin(k*.89),s*(.016+.18*pow(sin(k*PI/22),.54))]
      for(let k=0;k<22;k++){
        const p=edge(k),q=edge(k+1)
        patch([[p[0],0,0],p,q,[q[0],0,0]],k%2?fin:0xe28391)
      }
    }else{
      const reach=id===4?.26:id===8?.212:width*1.78
      patch([[.185,-depth*.16,s*width*.63],[.073,-depth*.49,s*reach],[-.104,-depth*.68,s*reach*1.13],[.033,-depth*.52,s*width*.7]])
    }
    const x=id===10?.164:.286
    const w=id===10?.108:width*profile((x-a)/(b-a))*.96
    const r=id===4||id===8?.017:id===11||id===10?.049:.029
    const y=id===11?.093:depth*.19
    orb(x,y,s*w,r,r,r*.51,0xffca68)
    orb(x+.003,y,s*(w+r*.34),r*.71,r*.73,r*.32,0x081226)
    orb(x+.009,y+r*.31,s*(w+r*.61),r*.155,r*.155,r*.095,0xd3ffff,.5)
    if(id===7)for(let j=0;j<4;j++)curve([[.37,-.017,s*.017],[.433,-.039,s*(.036+.01*j)],[.407-.04*j,-.101,s*(.11+.018*j)]],.004,0xf6d5ad)
  }
  if(id===0){
    orb(.42,.002,0,.041,.041,.04,0xffefc7)
    orb(.417,-.036,0,.033,.022,.035,0xf7b58c)
  }
  if(id===11){
    curve([[.164,.17,0],[.143,.369,0],[.303,.467,0],[.46,.41,0],[.48,.325,0]],.011,0xcdb4d1)
    orb(.48,.305,0,.046,.061,.046,0xa1fff2,3)
    orb(.392,-.056,0,.082,.111,.115,0x210e29)
    for(const s of [-1,1])for(let k=-4;k<=4;k++){
      const z=k*.023,arc=Math.sqrt(1-(k/5)**2)
      const tooth=new T.ConeGeometry(.011,.094,6).rotateZ(s>0?PI-.15:.15)
      add(tooth.translate(.451-.03*(1-arc),-.056+s*.066*arc,z),0xffedca)
    }
  }
  const g=mergeGeometries(parts)
  for(const part of parts)part.dispose()
  return g
}

function form(id){
  if(!library.has(id))library.set(id,sculpt(id))
  return library.get(id)
}
function paint(id){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.46,metalness:.09})
  const beat={value:0},glide={value:1}
  mat.userData.animate=(t,flying=0)=>{
    beat.value=t*[6,8,9,5,3.4,6,7,10,4,12,5,3.7][id]
    glide.value=flying
  }
  mat.customProgramCacheKey=()=> 'expedition-species-'+id
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{beat,glide})
    shader.vertexShader='attribute float glow; varying float lampGlow; uniform float beat,glide;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      lampGlow=glow;
      float cycle=beat;
      #ifdef USE_INSTANCING
        cycle+=float(gl_InstanceID)*2.4;
      #endif
      vec3 localAnimal=position/${traits[id][0].toFixed(3)};
      float u=localAnimal.x;
      float tail=1.-smoothstep(-.55,.26,u);
      ${id===10?`
        transformed.y+=.018*sin(12.*u+cycle)*smoothstep(.08,.17,abs(localAnimal.z));
        transformed.z+=.027*sin(11.*u-cycle)*smoothstep(.25,.58,u);
      `:`
        transformed.z+=${(traits[id][0]*(id===7?.19:.109)).toFixed(4)}*tail*tail*sin(5.*u+cycle)*(1.-.8*glide);
      `}
      ${id===9?`
        float fold=(1.-glide)*smoothstep(.07,.23,abs(localAnimal.z));
        transformed.z*=1.-.84*fold;
        transformed.x-=.16*fold*abs(localAnimal.z);
        transformed.y+=.009*sin(cycle)*fold;
      `:''}
      ${id===11?'transformed.x+=.014*sin(cycle*.6)*smoothstep(.2,.43,localAnimal.y);':''}
    `)
    shader.fragmentShader='varying float lampGlow;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=lampGlow*vColor.rgb;
    `)
    if(id===11)shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #include <fog_fragment>
      // The lure emits its own light even with the submersible lamp off.
      float lure=smoothstep(1.,3.,lampGlow)*(1.-smoothstep(4.,10.,length(vViewPosition)));
      gl_FragColor.rgb=max(gl_FragColor.rgb,vec3(.31,.93,.82)*lure);
    `)
  }
  return mat
}

export function speciesModel(name){
  const id=names.indexOf(name)
  if(id<0)throw new RangeError('Unknown species: '+name)
  const group=new T.Group(),mat=paint(id)
  group.add(new T.Mesh(form(id).clone(),mat))
  group.name=name
  group.userData.animate=mat.userData.animate
  return group
}

// The abyss has eight alternating patrols per species along the dive.
// Other habitats have two, with more schools ranging over open water.
const rangeSize=96
const wrap=(x,eye)=>x+rangeSize*Math.round((eye-x)/rangeSize)
const populations=[2,3,2,2,.33,2,4,7,1.3,5,1.5,.8]
const speeds=[.55,.44,.84,.73,1.37,.48,.78,.47,3.36,1.94,.48,.28]
const benthic=new Set([0,4,5,7,11])
function homes(id,stage){
  const rng=seeded('species-homes-'+id)
  const {pearls}=getUnderwaterRoute(stage)
  const ranges=[]
  const big=id===4||id===8
  const schools=big?7:14
  for(let k=0;k<schools;k++){
    let x=(k%4-1.5)*24+rng()*17-8
    let z=(Math.floor(k/4)-1.5)*24+rng()*17-8
    let depth=.18+rng()*.64
    const deep=stage===4,trail=k<(deep?8:2)
    const radius=(big?6:id===9?4:deep&&trail?1.06:1.35)*(.83+rng()*.92)
    if(trail){
      const fraction=deep?(k+(id===10?.27:.61))/8:k*.44+.09+speciesNames[stage].indexOf(names[id])*.15
      const index=Math.min(pearls.length-2,Math.floor(fraction*pearls.length))
      const p=pearls[index],neighbor=pearls[index+1]
      const side=(k+id)%2?1:-1,angle=atan2(neighbor.z-p.z,neighbor.x-p.x)
      const distance=deep?3.86+radius*.23:radius*.75+3.2
      x=p.x+side*sin(angle)*distance
      z=p.z-side*cos(angle)*distance
      depth=-p.y
    }
    const phase=rng()*PI*2, rate=speeds[id]/radius
    const units=[]
    for(let i=0;i<Math.ceil(populations[id]*4.5);i++){
      const width=i===0?0:(.52+traits[id][0])*(.35+Math.sqrt(i)*.56)
      const phi=i*2.4+phase
      units.push({x:width*cos(phi),z:width*sin(phi),y:width*(rng()-.5)*.55,
        size:.76+rng()*.34,phase:rng()*PI*2,object:new T.Object3D(),fade:0})
    }
    ranges.push({x,z,depth,trail,radius,rate,phase,units})
  }
  return ranges
}

// Work in world space, including the sloping sections between pearls.
// Distances outside this small corridor don't influence open-water patrols.
function trailField(stage){
  const {start,pearls,finish}=getUnderwaterRoute(stage)
  const path=[start,...pearls,finish]
  const bounds=new T.Box3().setFromPoints(path).expandByScalar(6)
  const segments=path.slice(1).map((end,i)=>{
    const start=path[i], axis=end.clone().sub(start)
    return {start,axis,invLength:1/Math.max(.001,axis.lengthSq())}
  })
  const point=new T.Vector3(),delta=new T.Vector3(),out=new T.Vector3()
  return (p,base,size,verify=false)=>{
    point.copy(p)
    point.y-=base
    if(!bounds.containsPoint(point))return 1
    let best=36
    for(let k=0;k<segments.length;k++){
      const {start,axis,invLength}=segments[k]
      delta.subVectors(point,start)
      delta.addScaledVector(axis,-clamp(delta.dot(axis)*invLength,0,1))
      const d=delta.lengthSq()
      if(d<best){
        best=d
        out.copy(delta)
      }
    }
    const gap=Math.sqrt(best),margin=2.08+size*.86
    if(verify)return smoothstep(gap,margin,margin+.85)
    const edge=margin+2.05
    if(gap>=edge)return 1
    // Bend trajectories outwards before reaching the lane. A patrol aimed
    // directly down the center never jumps abruptly across to the other side.
    const push=.58*(edge-gap)**2/(edge-1)
    p.addScaledVector(out,Math.min(.91,push/Math.max(.001,gap)))
    p.y=clamp(p.y,ground(p.x,p.z)+.42+size*.4,base-.76)
    point.copy(p)
    point.y-=base
    let free=36
    for(let k=0;k<segments.length;k++){
      const {start,axis,invLength}=segments[k]
      delta.subVectors(point,start)
      delta.addScaledVector(axis,-clamp(delta.dot(axis)*invLength,0,1))
      free=Math.min(free,delta.lengthSq())
    }
    return smoothstep(Math.sqrt(free),margin,margin+.95)
  }
}


// Sweep each lengthwise slice over the full vertex-shader motion. This
// includes the upper lobe of the shark's tail, squid arms and the lure.
function bodyEnvelope(mesh,id){
  const size=traits[id][0],p=mesh.geometry.attributes.position
  const probes=Array.from({length:7},(_,i)=>[(i-3)*.2*size,0,0,0])
  let reach=0
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),u=x/size
    let y=abs(p.getY(i)),z=abs(p.getZ(i)),dx=0
    const tail=1-smoothstep(u,-.55,.26)
    if(id===10){
      y+=.018*smoothstep(z/size,.08,.17)
      z+=.027*smoothstep(u,.25,.58)
    }else{
      z+=size*(id===7?.19:.109)*tail*tail
      if(id===11)dx=.014*smoothstep(y/size,.2,.43)
      if(id===9){
        const wing=abs(p.getZ(i))/size
        const fold=smoothstep(wing,.07,.23)
        dx=.16*fold*wing
        z*=1-.84*fold
        y+=.009*fold
      }
    }
    const probe=probes[clamp(Math.round(u*5)+3,0,6)]
    probe[3]=Math.max(probe[3],hypot(abs(x-probe[0])+dx,y,z)+.004)
    reach=Math.max(reach,hypot(abs(x)+dx,y,z)+.008)
  }
  return {probes:probes.filter(p=>p[3]>0),reach}
}

// Index the same rocks, root capsules and rotated wreck beams as the player.
// Rebuild only when a new streamed region replaces obstacles in the registry.
function reefField(){
  const grid=new Map(),normal=new T.Vector3()
  const key=(x,z)=>x*1048576+z
  let first,last,count
  function sync(stage){
    const list=getObstacles(stage)
    if(first===list[0]&&last===list.at(-1)&&count===list.length)return
    first=list[0]
    last=list.at(-1)
    count=list.length
    grid.clear()
    for(const a of list){
      const r=a.extent+2.5
      for(let x=Math.floor((a.x-r)/8);x<=Math.floor((a.x+r)/8);x++){
        for(let z=Math.floor((a.z-r)/8);z<=Math.floor((a.z+r)/8);z++){
          const k=key(x,z)
          if(!grid.has(k))grid.set(k,[])
          grid.get(k).push(a)
        }
      }
    }
  }
  function resolve(p,base,r,verify=false){
    const padding=verify?0:.26
    const floor=ground(p.x,p.z)+r+.09
    if(verify&&(p.y<floor-.001||p.y>base-r-.1))return false
    p.y=clamp(p.y,floor,base-r-.12)
    const list=grid.get(key(Math.floor(p.x/8),Math.floor(p.z/8)))
    if(!list)return true
    for(let i=0;i<list.length;i++){
      const a=list[i],x=p.x,y=p.y-base,z=p.z,range=r+padding
      if(y<a.low-range||y>a.high+range||abs(x-a.x)>a.extent+range||abs(z-a.z)>a.extent+range)continue
      const gap=obstacleDistance(x,y,z,a)
      if(gap>=range)continue
      if(verify)return false
      const e=.016
      normal.set(
        obstacleDistance(x+e,y,z,a)-obstacleDistance(x-e,y,z,a),
        obstacleDistance(x,y+e,z,a)-obstacleDistance(x,y-e,z,a),
        obstacleDistance(x,y,z+e,a)-obstacleDistance(x,y,z-e,a))
      if(normal.lengthSq()<1e-10)normal.set(0,1,0)
      // Slide along the surface before the body touches the collider.
      p.addScaledVector(normal.normalize(),Math.max(r+.035-gap,(range-gap)*.46))
    }
    return true
  }
  return {sync,resolve}
}

export function additionalSpecies(bed,discover=()=>{}){
  const field=reefField(),motion=new T.Vector3()
  const schools=names.map((name,id)=>{
    const mesh=new T.InstancedMesh(sculpt(id,true),paint(id),14*Math.ceil(populations[id]*4.5))
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.visible=false
    mesh.frustumCulled=false
    mesh.name=name
    bed.add(mesh)
    const size=traits[id][0]
    return {mesh,id,name,size,...bodyEnvelope(mesh,id)}
  })
  let previous=-1,last=0,steer
  return (t,stage,player,observer=player,density=1.5)=>{
    const changed=stage!==previous
    field.sync(stage)
    if(changed)steer=trailField(stage)
    const dt=changed?.016:clamp(t-last,0,.1)
    previous=stage
    last=t
    const base=-bed.position.y
    for(const school of schools){
      const {mesh,id,name,size,probes,reach}=school
      mesh.visible=speciesNames[stage].includes(name)
      if(!mesh.visible)continue
      school.homes??=homes(id,stage)
      mesh.material.userData.animate(t)
      mesh.count=0
      const count=Math.max(1,Math.round(populations[id]*density))
      for(const h of school.homes){
        const phase=h.phase+t*h.rate
        const u=phase+(id===3?.36:.12)*sin(phase*2)
        const vx=cos(u),vz=-.77*sin(u)
        const cx=wrap(h.x+h.radius*sin(u),observer.x)
        const cz=wrap(h.z+h.radius*.77*cos(u),observer.z)
        if(hypot(cx-observer.x,cz-observer.z)>54)continue
        let cy=base-(h.trail?h.depth:h.depth*(base-3))
        if(id===9)cy=base-1.7+.48*cos(phase)
        else if(benthic.has(id)&&!h.trail)cy=ground(cx,cz)+(id===4?1.94:1.18)
        const yaw=atan2(-vz,vx)
        let i=0
        for(const unit of h.units){
          const active=i++<count
          unit.fade=changed?Number(active):clamp(unit.fade+dt*(active?.9:-.9),0,1)
          if(changed)unit.vis=active?1:0
          if(unit.fade<.001)continue
          const obj=unit.object,p=obj.position
          const a=phase+unit.phase
          p.x=cx+unit.x+.19*sin(a*1.6)
          p.z=cz+unit.z+.18*cos(a*1.1)
          const floor=ground(p.x,p.z)+.42+size*.41
          p.y=clamp(cy+unit.y+.43*sin(a*.81),floor,base-.81)
          const distance=hypot(p.x-observer.x,p.y-base-observer.y,p.z-observer.z)
          if(distance>36)continue
          const dx=p.x-player.x,dy=p.y-base-player.y,dz=p.z-player.z
          const range=hypot(dx,dy,dz)
          const avoid=1-smoothstep(range,.64,2.36+size)
          const turn=atan2(-dz,dx)-yaw
          p.x+=dx*avoid*.59
          p.z+=dz*avoid*.59
          p.y=clamp(p.y+dy*avoid*.32,floor,base-.76)
          const radius=reach*unit.size
          const clear=steer(p,base,size*unit.size)
          if(clear<.001)continue
          const previousPose=unit.pose??=new T.Vector3()
          const continuous=!changed&&t-unit.time<.18&&p.distanceToSquared(previousPose)<64
          if(continuous){
            motion.subVectors(p,previousPose).clampLength(0,(speeds[id]*2.1+.75)*dt)
            p.copy(previousPose).add(motion)
          }else obj.userData.drift?.setScalar(0)
          field.resolve(p,base,radius)
          if(!field.resolve(p,base,radius,true))field.resolve(p,base,radius)
          const pitch=id===0?-.26*(1+sin(a*2)):.127*cos(a*.81)
          let heading=yaw+.96*avoid*sin(turn)+.092*sin(a)
          if(continuous){
            motion.subVectors(p,previousPose)
            if(motion.x**2+motion.z**2>.000001)heading=atan2(-motion.z,motion.x)
            const change=heading-obj.rotation.y
            heading=obj.rotation.y+atan2(sin(change),cos(change))*(1-Math.exp(-8*dt))
          }
          obj.rotation.set(.095*sin(a*1.2),heading,pitch,'YXZ')
          obj.scale.setScalar(unit.size*clear*smoothstep(unit.fade,0,1)*(1-smoothstep(distance,22,36)))
          if(obj.scale.x<.001)continue
          previousPose.copy(p)
          unit.time=t
          avoidDiver(obj,probes,radius,true,false)
          // A hand or propeller can push a fish back into a wall. Resolve
          // both constraints before retaining a new offset or emitting sonar.
          for(let pass=0;pass<6&&!field.resolve(p,base,radius,true);pass++){
            if(pass>=3)p.y=clamp(p.y+.08,floor,base-radius-.12)
            field.resolve(p,base,radius)
            avoidDiver(obj,probes,radius,false,false)
            obj.userData.drift.subVectors(p,previousPose)
          }
          if(!field.resolve(p,base,radius,true)){
            unit.vis=0
            continue
          }
          unit.vis=changed?1:clamp((unit.vis??0)+dt*2.4,0,1)
          const remaining=steer(p,base,size*unit.size,true)
          if(remaining<.001)continue
          obj.scale.multiplyScalar(remaining*smoothstep(unit.vis,0,1))
          if(obj.scale.x<.001)continue
          // Only the final, visible pose may leave a sonar echo or a wake.
          displaceDiver(obj,probes,bed,reach*obj.scale.x,Math.min(.55,size*.31),.18+.2*size)
          obj.updateMatrix()
          mesh.setMatrixAt(mesh.count++,obj.matrix)
          if(!school.logged&&unit.fade>.6&&clear>.4&&hypot(p.x-player.x,p.y-base-player.y,p.z-player.z)<4.5+size){
            discover(name)
            school.logged=true
          }
        }
      }
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}

