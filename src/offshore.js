import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ground } from './routes.js'
import { biomes } from './biomes.js'
import { seeded } from './rng.js'

const { sin, cos, PI } = Math
const cell = 17, radius = 3, side = 5
const slots = side * side
const vector = (x,y,z) => new T.Vector3(x,y,z)
const mod = n => ((n % side) + side) % side

// The chart sees one cell beyond the five-by-five visible patch. The ring
// slots keep gl_InstanceID (and the paint) stationary at cell crossings.
const recent = []
function layout(stage,x,z) {
  const cx = Math.floor(x/cell), cz = Math.floor(z/cell)
  for(const item of recent)if(item.stage===stage && item.cx===cx && item.cz===cz)return item
  const sites = [], reefs = [], base = biomes[stage].depth + 3
  for (let i=cx-radius;i<=cx+radius;i++) {
    for (let j=cz-radius;j<=cz+radius;j++) {
      const slot = mod(i)*side + mod(j)
      const rng = seeded('shelf:'+stage+':'+i+':'+j)
      const x = (i+.23+rng()*.54)*cell, z = (j+.23+rng()*.54)*cell
      if (Math.abs(x)<42 && z>-67 && z<42) continue
      const floor = ground(x,z)
      const height = 1.1+rng()*(stage===4 ? 5.2 : 2.45)
      const rx = 1.4+rng()*1.7, rz = 1.23+rng()*1.5
      const top = floor+height
      const angle = rng()*PI*2
      const size = .72+rng()*.62
      const landmark = rng() < [.78,.86,.72,.19,.68][stage]
      const high = top-base
      reefs.push({x,z,rx,rz,low:floor-base-2.6,high})
      if (landmark && stage>=3) {
        const r = size*(stage===3 ? .82 : .63)
        reefs.push({x,z,rx:r,rz:r,low:high-.3,high:high+size*(stage===3 ? 2 : 2.55)})
      }
      if(Math.abs(i-cx)<radius && Math.abs(j-cz)<radius)
        sites.push({slot,x,z,rx,rz,top,height,size,angle,landmark,i,j})
    }
  }
  const nearby = {cx,cz,stage,sites,reefs}
  recent.unshift(nearby)
  if(recent.length>5)recent.pop()
  return nearby
}

export function getReefs(stage,x,z) {
  return layout(stage,x,z).reefs
}

// Merge coloured tubes, hammered metal and curved leaf ribbons into one
// geometry per motif. All ornament is local to its point of attachment.
function motif(kind) {
  const parts = [], rng = seeded('benthos-'+kind)
  function add(geo,tint) {
    const c = new T.Color(tint)
    const p = geo.attributes.position, colors = []
    for (let i=0;i<p.count;i++) {
      const y = p.getY(i)
      const light = .78+.19*Math.min(y,1.5)+.08*sin(p.getX(i)*19+y*14)
      colors.push(c.r*light,c.g*light,c.b*light)
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    parts.push(geo)
  }
  function stem(coords,r,color,sides=5) {
    const path = new T.CatmullRomCurve3(coords.map(p=>vector(...p)))
    add(new T.TubeGeometry(path,coords.length*2,r,sides,false),color)
  }
  function leaf(x,y,z,a,h,w,sweep,tint) {
    const p=[],uv=[],indices=[]
    for (let i=0;i<=12;i++) {
      const t=i/12, l=sweep*t*t+.042*sin(t*8)
      const u=a+.65*sin(t*4)+.15*sin(t*15)
      for (let k=-1;k<=1;k++) {
        const d=k*w*(.06+sin(PI*t)**.62)*(.9+.1*cos(t*31))
        p.push(x+cos(a)*l+sin(u)*d,y+t*h-.13*h*t**5+.28*Math.abs(d)*sin(27*t),
          z+sin(a)*l-cos(u)*d)
        uv.push(.5*k+.5,t)
        const b=i*3+k+1
        if (i && k<1) indices.push(b-3,b,b-2,b-2,b,b+1)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(indices)
    g.computeVertexNormals()
    add(g,tint)
  }
  if (kind===0) {
    // Gorgonian fan with a lace of capillaries linking the main rays.
    function ray(a,r) {
      return [1.58*r*sin(a),.22+r*(.8+1.4*cos(a)),.16*r*sin(a*6+r*3)]
    }
    stem([[0,-.24,0],[.04,.09,.03],[0,.26,0]],.088,0xcd4242)
    for(let i=0;i<15;i++) {
      const a=(i-7)*.165
      stem([ray(a,0),ray(a+.05,.32),ray(a-.02,.61),ray(a,1)],.024,0xff6048)
      for(let k=0;k<4;k++) {
        const r=.33+k*.16+rng()*.07
        stem([ray(a,r),ray(a+.05,r+.12),ray(a+.165,r+.14)],.012,0xffae71,4)
      }
      stem([ray(a,.84),ray(a-.055,.97),ray(a-.079,1+rng()*.12)],.016,0xffca8a,4)
    }
  } else if (kind===1) {
    for(let k=0;k<3;k++){
      const h=3+rng()*2.6,x=.46*(k-1)
      stem([[0,-.2,0],[x,.6,0],[x+.32,h*.53,.12],[x,h,.14]],.036,0x518537)
      for(let j=0;j<11;j++) {
        const t=(j+1)/12, a=j*2.4+k
        leaf(x+.31*sin(PI*t),t*h,.1*t,a,1+rng(),.14,.48+rng()*.65,
          [0xb6c934,0x4ba959,0x83bf38][j%3])
      }
    }
  } else if (kind===2) {
    // Knee roots carry clusters of ribbed oyster shells.
    for(let i=0;i<7;i++){
      const a=i*2.4,x=.53*cos(a),z=.53*sin(a)
      stem([[x,-.35,z],[x*.72,.24,z*.72],[x*1.18,.62+rng()*.72,z]],.076,0x995637)
      for(let j=0;j<4;j++){
        const g=new T.SphereGeometry(1,10,7).scale(.13,.19,.058)
        g.rotateZ(j-.8).rotateY(a+j).translate(x,.05+j*.14,z)
        add(g,[0xffcd91,0x938daa,0xf3bf85,0xb5af94][j])
      }
    }
  } else if (kind===3) {
    const iron=0x925637
    stem([[0,-.22,0],[.04,.7,0],[.16,1.69,0]],.087,iron,10)
    stem([[-.81,.77,0],[-.52,.27,0],[0,.13,0],[.49,.27,0],[.8,.77,0]],.081,0xae6c43,10)
    stem([[-.5,1.44,.02],[.13,1.41,.02],[.75,1.36,.02]],.063,0x698381,8)
    for(const s of [-1,1])add(new T.ConeGeometry(.217,.48,3).scale(1,1,.52).rotateZ(-.27*s).translate(.76*s,.77,0),iron)
    add(new T.TorusGeometry(.184,.047,8,20).translate(.16,1.81,0),0xba8854)
    for(let i=0;i<10;i++)add(new T.TorusGeometry(.08,.022,6,12).scale(1,1.44,1)
      .rotateY(i*PI/2).translate(.16,1.69-.179*i,.18),0x7e987c)
  } else if(kind===4) {
    for(let i=0;i<6;i++){
      const h=i===0?2.54:.48+rng()*1.44,r=i===0?.31:.165
      const x=i===0?0:.4*cos(i*2.4),z=i===0?0:.4*sin(i*2.4)
      const profile=[[r*1.55,-.32],[r*1.4,.12],[r*.72,h*.74],[r,h*.92],[r*.86,h],[r*.5,h],[r*.48,h*.85]]
      const g=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),16)
      add(g.translate(x,0,z),0x625480)
      add(new T.TorusGeometry(r*.72,.028,6,16).rotateX(PI/2).translate(x,h,z),0xff6027)
      for(let j=0;j<3;j++){
        const a=j*2.094
        stem([1,.92,.74].map((t,k)=>[x+r*cos(a+k*.31)*[.85,1,.72][k],t*h,z+r*sin(a+k*.31)*[.85,1,.72][k]]),.016,0xff942b,4)
      }
    }
  } else {
    for(let i=0;i<8;i++)leaf(0,-.21,0,i*2.4,.58+rng()*.84,.05,.14+rng()*.41,0xffffff)
  }
  const geo=mergeGeometries(parts)
  for(const part of parts)part.dispose()
  return geo
}

function shoal(){
  const geo = new T.SphereGeometry(1,28,20),p = geo.attributes.position
  const colors=[]
  for(let i=0;i<p.count;i++){
    const a=Math.atan2(p.getZ(i),p.getX(i)),v=p.getY(i)
    const r=Math.pow(Math.max(0,1-v*v),.19)*(.96+.065*sin(6*a+3*v)+.039*cos(13*a-v*6))
    const y=Math.sign(v)*Math.pow(Math.abs(v),.72)
    p.setXYZ(i,r*cos(a),y,r*sin(a))
    const shade=.65+.3*y+.09*sin(24*y+sin(5*a))+.042*cos(39*y-4*a)
    colors.push(shade,shade,shade)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  return geo
}

export function offshore(bed) {
  const clock={value:0}, eye={value:new T.Vector2()}, chapter={value:0}
  function batch(geo,count,sway) {
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide})
    mat.customProgramCacheKey=()=> 'shelf-v1-'+sway
    mat.onBeforeCompile=shader=>{
      shader.uniforms.shelfClock=clock
      shader.uniforms.shelfEye=eye
      shader.uniforms.shelfStage=chapter
      shader.vertexShader='uniform float shelfClock,shelfStage; uniform vec2 shelfEye;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec2 foot=instanceMatrix[3].xz;
        float f=1.-smoothstep(${sway===.11?'18.,27.':'24.,34.'},distance(foot,shelfEye));
        transformed*=f;
        float drift=${sway==='motif'?'(shelfStage==1.? .068 : shelfStage==0.? .012 : 0.)':sway.toFixed(3)};
        transformed.x+=drift*max(position.y,0.)*sin(.85*shelfClock+foot.x*.6+foot.y+.8*position.y)*f;
      `)
      if(sway==='motif')shader.fragmentShader='uniform float shelfClock,shelfStage;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        if(shelfStage==4.)totalEmissiveRadiance+=vec3(1.,.17,.02)*smoothstep(.44,.88,vColor.r)*(.68+.14*sin(2.3*shelfClock));
      `)
    }
    const mesh=new T.InstancedMesh(geo,mat,count)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.name='Offshore habitat'
    bed.add(mesh)
    return mesh
  }
  const cache=[]
  const rock=batch(shoal(),slots,0)
  const tips=batch(cache[0]=motif(0),slots,'motif')
  const meadow=batch(motif(5),slots*12,.11)
  const o=new T.Object3D(),color=new T.Color()
  const hidden=new T.Matrix4().makeTranslation(0,-1000,0)
  function put(mesh,id,x,y,z,a,w,h,d,tint){
    o.position.set(x,y,z)
    o.rotation.y=a
    o.scale.set(w,h,d)
    o.updateMatrix()
    mesh.setMatrixAt(id,o.matrix)
    mesh.setColorAt(id,color.set(tint))
  }
  let last
  return (t,stage,observer)=>{
    clock.value=t
    eye.value.set(observer.x,observer.z)
    const region=layout(stage,observer.x,observer.z)
    if(region===last)return
    last=region
    chapter.value=stage
    tips.geometry=cache[stage]??=motif(stage)
    for(const mesh of [rock,tips,meadow]){
      for(let k=0;k<mesh.count;k++)mesh.setMatrixAt(k,hidden)
    }
    for(const s of region.sites){
      const {slot,x,z,rx,rz,top,angle,height,landmark,size}=s
      const rng=seeded('fringe:'+s.i+':'+s.j)
      const ry=(height+2.6)*.5
      put(rock,slot,x,top-ry,z,0,rx,ry,rz,[0x548284,0x427869,0x997151,0x527293,0x5f517b][stage])
      if(landmark)put(tips,slot,x,top-.07,z,angle,size,size,size,0xffffff)
      for(let k=0;k<12;k++){
        const a=k*2.4+angle,r=2.6+rng()*5.4
        const px=x+r*cos(a),pz=z+r*sin(a),v=.67+1.1*rng()
        put(meadow,slot*12+k,px,ground(px,pz)-.11,pz,a,v,v*(stage===1?2.6:1.28),v,
          [0x78c796,0x80bf47,0xb2b33f,0x468ba9,0xa473da][stage])
      }
    }
    for(const mesh of [rock,tips,meadow]){
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
  }
}

