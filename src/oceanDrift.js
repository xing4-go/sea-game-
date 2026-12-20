import { bankMap } from './estuary.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seeded } from './rng.js'
import { biomes } from './biomes.js'
import { getSpawnPosition, getStarRoute, getGatePosition } from './routes.js'
import { surfaceWaveGLSL } from './paint.js'

const { sin, cos, PI } = Math
const TAU = 2 * PI
const CELL = 36
const RADIUS = 3
const CAPACITY = (2 * RADIUS + 1) ** 2 * 5

// Coastal gulls, cormorants, white egrets, long-winged albatrosses; final abyss has no birds.
// Surface vegetation is limited to the three coastal chapters.
const habitats = [
  { wing: 1.32, plumage: 0xffffff, flock: .46, drift: 0xe7a458, blade: .58 },
  { wing: 1.48, plumage: 0x889a9c, flock: .24, drift: 0xb6b74a, blade: 1.38 },
  { wing: 1.12, plumage: 0xfff1cb, flock: .32, drift: 0xe4ac50, blade: .42 },
  { wing: 2.48, plumage: 0xe4eef7, flock: .19 },
  { wing: 0, plumage: 0x000000, flock: 0 }
]
const HARBOUR_GULLS = [
  { x: -16, z: -12, phase: .7, flock: 4, size: 1.02, count: 0 },
  { x: 24, z: -30, phase: 2.4, flock: 5, size: 1.08, count: 0 },
  { x: -6, z: -48, phase: 4.1, flock: 4, size: .96, count: 0 }
]

function outsideCourse(points, x, z) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const dx = b.x - a.x, dz = b.z - a.z
    const u = T.MathUtils.clamp(((x-a.x)*dx + (z-a.z)*dz) / (dx*dx + dz*dz), 0, 1)
    if (Math.hypot(x-a.x-u*dx, z-a.z-u*dz) < 19) return false
  }
  return true
}

function birdGeometry() {
  const pieces = []
  function part(geometry, color) {
    const p = geometry.attributes.position, rgb = new T.Color(color)
    const tint = new T.BufferAttribute(new Float32Array(p.count * 3), 3)
    for (let i = 0; i < p.count; i++) {
      const light = .75 + .22 * sin(17 * p.getY(i) + .6)
      tint.setXYZ(i, rgb.r * light, rgb.g * light, rgb.b * light)
    }
    geometry.setAttribute('color', tint)
    pieces.push(geometry)
  }
  part(new T.SphereGeometry(1, 12, 8).scale(.048,.052,.175), 0xf6f9fc)
  part(new T.SphereGeometry(.043, 10, 7).translate(0,.032,-.15), 0xfafcff)
  part(new T.ConeGeometry(.02,.096,8).rotateX(-PI/2).translate(0,.026,-.222), 0xf2a62c)
  for (const side of [-1,1]) {
    const wing = new T.PlaneGeometry(1,1,18,4)
    const p = wing.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + .5, v = p.getY(i)
      const chord = (.142 - .055*u) * (1 - u**4) * (.94 + .06 * cos(54*u))
      p.setXYZ(i, side*(.015 + .485*u), .066*sin(PI*u) - .024*v*v, -.02 - .06*sin(PI*u) + .082*u*u + chord*v)
    }
    part(wing, 0xd8e2ec)
    const c = wing.attributes.color
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) > .38) c.setXYZ(i,.08,.10,.15)
    }
    part(new T.SphereGeometry(1,8,5).scale(.028,.012,.08).rotateY(.27*side).translate(.022*side,.008,.158),0xc2d0dc)
  }
  return mergeGeometries(pieces)
}

// One patch of individually curved blades with raised central ribs.
function patchGeometry() {
  const rng = seeded('wrack')
  const parts = []
  for (let i = 0; i < 23; i++) {
    const g = new T.PlaneGeometry(1,1,10,2)
    const p = g.attributes.position
    const colors = new T.BufferAttribute(new Float32Array(3*p.count),3)
    const angle = rng()*TAU, r = rng()**.7 * 1.7
    const len = .52 + rng()*1.34
    const width = .11 + .21*rng()
    const tone = .42 + .58*rng()
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k)+.5, v = p.getY(k)
      const across = v * width * sin(PI*u)**.65 + .056*sin(5*u + angle)
      const along = len*(u-.5)
      const light = tone*(.63+.4*u+.19*(1-2*Math.abs(v)))
      colors.setXYZ(k,light,light,light*.72)
      p.setXYZ(k, across, .036 + (.056*sin(PI*u)*(1-Math.abs(v))), along)
    }
    g.setAttribute('color',colors)
    g.rotateY(angle+.8)
    g.translate(r*cos(angle),0,r*sin(angle)*.68)
    parts.push(g)
  }
  return mergeGeometries(parts)
}

export function oceanDrift(scene) {
  const root = new T.Group()
  root.name = 'Ocean drift'
  root.visible = false
  scene.add(root)
  const courses = biomes.map((_,s)=>[getSpawnPosition(s), ...getStarRoute(s), getGatePosition(s)])
  const time = {value:0}, swell = {value:1}, opacity = {value:1}
  function batch(geometry, bird) {
    const params = new T.InstancedBufferAttribute(new Float32Array(CAPACITY*2),2)
    geometry.setAttribute('driftParams',params)
    const material = new T.ShaderMaterial({
      uniforms:{time,swell,opacity,tidalAtlas:{value:bankMap},tint:{value:new T.Color()}},
      transparent:true, depthWrite:false, side:T.DoubleSide, vertexColors:true,
      vertexShader: `
        uniform float time,swell,opacity;
        attribute vec2 driftParams;
        varying vec4 pigment;
        ${bird ? '' : surfaceWaveGLSL}
        void main(){
          vec3 p=position;
          float phase=driftParams.x;
          ${bird ? `
            float tip=max(0.,abs(p.x)-.035);
            float beat=sin(time*8.1+phase-1.8*tip);
            float flap=smoothstep(.12,.76,sin(time*1.44+phase));
            p.y+=tip*(.058+flap*.46*beat);
            p.x*=1.-.095*flap*beat*beat;
          ` : ''}
          vec4 world=instanceMatrix*vec4(p,1.);
          ${bird ? '' : 'world.y+=surfaceHeight(world.xz,time,swell);'}
          float alpha=opacity*driftParams.y;
          pigment=vec4(color,alpha);
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader: `
        uniform vec3 tint;
        varying vec4 pigment;
        void main(){
          gl_FragColor=vec4(pigment.rgb*tint,pigment.a);
          #include <colorspace_fragment>
        }`
    })
    material.forceSinglePass = true
    const mesh = new T.InstancedMesh(geometry,material,CAPACITY)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count = 0
    root.add(mesh)
    return mesh
  }
  const birds = batch(birdGeometry(),true)
  const leaves = batch(patchGeometry(),false)
  const dummy = new T.Object3D()
  function add(mesh,phase,alpha) {
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count,dummy.matrix)
    mesh.geometry.attributes.driftParams.setXY(mesh.count++,phase,alpha)
  }

  let lastStage, lastX, lastZ
  const patches = []
  function rebuild(stage,cx,cz) {
    patches.length = 0
    const h = habitats[stage]
    birds.visible = stage !== 4 && h.flock > 0
    leaves.visible = stage < 3
    birds.material.uniforms.tint.value.setHex(h.plumage)
    if (leaves.visible) leaves.material.uniforms.tint.value.setHex(h.drift)
    if (stage === 4) {
      birds.count = leaves.count = 0
      lastX=cx
      lastZ=cz
      lastStage=stage
      return
    }
    if (stage === 0) {
      for (const harbour of HARBOUR_GULLS) patches.push(harbour)
    }
    for (let iz=cz-RADIUS; iz<=cz+RADIUS; iz++) {
      for (let ix=cx-RADIUS; ix<=cx+RADIUS; ix++) {
        const rng=seeded('ocean:'+stage+':'+ix+':'+iz)
        const x=(ix+.1+.8*rng())*CELL, z=(iz+.1+.8*rng())*CELL
        const inCourse = !outsideCourse(courses[stage],x,z)
        if (stage!==0 && inCourse) continue
        const wrackBlocked = inCourse || (stage===0 && Math.abs(x)<54 && z< -21 && z> -74)
        const flock = rng()<h.flock ? 2+Math.floor(rng()*4) : 0
        const count = wrackBlocked ? 0 : 1+Math.floor(rng()*(stage===1 ? 5 : 3))
        if (!flock && !count) continue
        patches.push({x,z,phase:rng()*TAU,flock,size:.76+.5*rng(),count})
      }
    }
    lastX=cx
    lastZ=cz
    lastStage=stage
  }

  return (t,stage,observer)=>{
    root.visible = stage>=0 && stage<habitats.length && observer.y> -2.5
    if (!root.visible) return
    time.value=t
    opacity.value=T.MathUtils.smoothstep(observer.y,-2.5,.2)
    swell.value=biomes[stage].swell
    const cx=Math.floor(observer.x/CELL), cz=Math.floor(observer.z/CELL)
    if (stage!==lastStage || cx!==lastX || cz!==lastZ) rebuild(stage,cx,cz)
    const h=habitats[stage]
    birds.count=leaves.count=0
    for (const {x,z,phase,flock,size,count} of patches) {
      const range=Math.hypot(observer.x-x,observer.z-z,observer.y)
      if (range>=100) continue
      // Fade out entirely before crossing the outermost streaming cell.
      const sky=1-T.MathUtils.smoothstep(range,52,100)
      for (let i=0;i<flock;i++) {
        const a=phase+t*(.36+.06*size)-i*.19
        const r=10+1.6*sin(i*4+phase)
        dummy.position.set(x+r*cos(a),5+size*3+.65*i+1.6*sin(a*1.8+i*.42),z+r*sin(a))
        dummy.rotation.set(.18*cos(a*1.8+i*.42),PI-a,.19+.11*sin(a),'YXZ')
        dummy.scale.set(h.wing,h.wing,h.wing*(stage===3 ? .72 : 1))
        add(birds,phase+i*1.3,sky)
      }
      if (!leaves.visible || range>=61) continue
      const fade=1-T.MathUtils.smoothstep(range,28,61)
      for(let j=0;j<count;j++) {
        const a=phase+j*2.4
        dummy.position.set(x+4*cos(a)+1.2*sin(a+t*.22),0,z+3*sin(a)+cos(a+t*.18))
        dummy.rotation.set(0,a+.24*sin(t*.36+phase),0)
        dummy.scale.setScalar(size*h.blade*(1-.08*j))
        add(leaves,a,fade)
      }
    }
    birds.instanceMatrix.needsUpdate=leaves.instanceMatrix.needsUpdate=true
    birds.geometry.attributes.driftParams.needsUpdate=leaves.geometry.attributes.driftParams.needsUpdate=true
  }
}
