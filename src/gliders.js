import * as T from 'three'
import { speciesModel } from './species.js'
import { wave } from './paint.js'
import { getSpawnPosition, getStarRoute, getGatePosition } from './routes.js'

const {sin,cos,PI,hypot,atan2} = Math
const {clamp,smoothstep,lerp} = T.MathUtils

// The shoals use the complete star course, including stars already collected.
function sailingLine() {
  const markers = [getSpawnPosition(3), ...getStarRoute(3), getGatePosition(3)]
  let total = 0
  const legs = markers.slice(1).map((end,i) => {
    const start = markers[i], dx=end.x-start.x, dz=end.z-start.z
    const length = hypot(dx,dz)
    const leg = {start, length, x:dx/length, z:dz/length, offset:total}
    total += length
    return leg
  })
  return {
    nearest(pos) {
      let distance=Infinity, along=0
      for(const leg of legs) {
        const x=pos.x-leg.start.x, z=pos.z-leg.start.z
        const u=clamp(x*leg.x+z*leg.z,0,leg.length)
        const gap=hypot(x-leg.x*u,z-leg.z*u)
        if(gap<distance) { distance=gap; along=leg.offset+u }
      }
      return {distance,along}
    },
    at(s) {
      const leg=legs.find(l=>l.offset+l.length>=s) ?? legs.at(-1)
      return { x:leg.start.x+(s-leg.offset)*leg.x, z:leg.start.z+(s-leg.offset)*leg.z }
    }
  }
}

export function gliders(scene, discover) {
  const pod = new T.Group()
  pod.name = '飞鱼 · 滑翔'
  scene.add(pod)
  const fish = Array.from({length:9}, () => {
    const animal = speciesModel('飞鱼')
    // Silver fin rays catch moonlight against the dark sea.
    const scales = animal.children[0].material
    scales.emissive.setHex(0x123349)
    const {position,color,glow}=animal.children[0].geometry.attributes
    const silver=new T.Color(0xffefc5)
    for(let i=0;i<position.count;i++) {
      const wing=smoothstep(Math.abs(position.getZ(i)),.035,.20)
      if (!wing) continue
      const glint=wing*(.72+.22*Math.cos(position.getX(i)*160))
      color.setXYZ(i,silver.r*glint, silver.g*glint, .85)
      glow.setX(i,glint*.86)
    }
    scales.roughness = .24
    pod.add(animal)
    return animal
  })
  const drops = new T.InstancedMesh(new T.SphereGeometry(1,5,4),
    new T.MeshBasicMaterial({color:0xd9fbff}),fish.length*12)
  drops.frustumCulled = false
  pod.add(drops)
  const dab = new T.Object3D()
  let course, next=0, launch=-10, side=1, count=0

  function release(t,ship,speed,swell,density) {
    course ??= sailingLine()
    const {distance,along}=course.nearest(ship.position)
    const onRoute=distance<14
    if (!onRoute && speed<=1.15) { next=t+.18; return }
    const heading=-ship.rotation.y
    const here=course.at(along), ahead=course.at(along+7)
    const direction=(ahead.x-here.x)*sin(heading)-(ahead.z-here.z)*cos(heading)<0 ? -1 : 1
    launch=t
    next=t+(onRoute ? 10.5+1.4*sin(t) : 15.5+2.4*sin(t*.7))
    side*=-1
    count=clamp(Math.round(1.5+density*.8),2,Math.min(5,fish.length))
    for(let i=0;i<count;i++) {
      const m=fish[i].userData
      const variation=sin(t*.63+i*2.41)
      m.delay=i*.155
      m.duration=2.04+.19*cos(i*1.61+t)
      m.height=1.82+.42*variation
      m.speed=Math.max(6.15,speed+1.35)+.6*variation
      const forward=onRoute ? 3.8+i*.42+variation*.65 : 2.6+i*.6
      const flank=side
      m.flank=flank
      m.baseScale=1.45+.14*variation
      const lateral=flank*(2.25+i*.58+.32*variation)
      if (onRoute) {
        // Sample two points before takeoff. A turn of the helm cannot drag
        // the flight path around. The school follows the next bend of the route.
        const start=along+direction*forward
        const from=course.at(start), to=course.at(start+direction*m.speed*m.duration)
        const a=atan2(to.x-here.x,here.z-to.z)
        m.x=from.x+lateral*cos(a)
        m.z=from.z+lateral*sin(a)
        m.angle=a+flank*(.12+.08*variation)
      } else {
        m.x=ship.position.x+forward*sin(heading)+lateral*cos(heading)
        m.z=ship.position.z-forward*cos(heading)+lateral*sin(heading)
        m.angle=heading+flank*.16
      }
      m.vx=m.speed*sin(m.angle)
      m.vz=-m.speed*cos(m.angle)
      m.landingX=m.x+m.duration*m.vx
      m.landingZ=m.z+m.duration*m.vz
      m.startY=wave(m.x,m.z,t+m.delay,swell)
      m.endY=wave(m.landingX,m.landingZ,t+m.delay+m.duration,swell)
      fish[i].scale.setScalar(m.baseScale)
    }
  }

  return (t,active,ship,speed,swell,density)=>{
    if(!active) {
      pod.visible=false
      next=t+.45
      launch=-10
      return
    }
    if(t>=next) release(t,ship,speed,swell,density)
    const age=t-launch
    pod.visible=age<3.65
    if(!pod.visible) return
    drops.count=0
    for(let i=0;i<fish.length;i++) {
      const animal=fish[i], m=animal.userData
      const seconds=age-m.delay
      animal.visible=i<count && seconds>=0 && seconds<m.duration+.32
      if(!animal.visible) continue
      const u=seconds/m.duration
      const x=m.x+seconds*m.vx, z=m.z+seconds*m.vz
      const sea=wave(x,z,t,swell)
      // Fast breach, extended low glide, then a nose-first dive. Do not
      // follow every crest in midair. Both contact points match the live sea.
      const rise=1-(1-clamp(u/.36,0,1))**3
      const fall=1-Math.max(0,(u-.58)/.42)**2
      const level=lerp(m.startY,m.endY,smoothstep(u,0,1))
      const glide=rise*(1-smoothstep(u,.56,1))
      const y=level*(1-.83*glide)+m.height*rise*fall-.09
      const clearance=.47*smoothstep(u,0,.15)*(1-smoothstep(u,.85,1))-.09
      animal.position.set(x,u<1 ? Math.max(y,sea+clearance) : sea-.09-(u-1)*6,z)
      const bank=.5*sin(u*PI*1.65+i*.75)*m.flank
      const pitch=.62*(1-smoothstep(u,.01,.28))-.59*smoothstep(u,.68,1)
      animal.rotation.set(bank,PI/2-m.angle,pitch,'YZX')
      const emerge=smoothstep(u,0,.08)*(1-smoothstep(u,.96,1.12))
      animal.scale.setScalar((m.baseScale ?? 1.45)*(.35+.65*emerge))
      animal.userData.animate(t+i,smoothstep(u,0,.12)*(1-smoothstep(u,.89,1)))
      if(u>.1 && u<.9 && animal.position.distanceToSquared(ship.position)<144) discover('飞鱼')
      const landing=seconds>=m.duration
      const splash=landing ? seconds-m.duration : seconds
      if(splash>.32) continue
      for(let j=0;j<12;j++) {
        const a=j*2.4, r=splash*(1+j*.14)
        const px=(landing?m.landingX:m.x)+r*cos(a)+m.vx*splash*.18
        const pz=(landing?m.landingZ:m.z)+r*sin(a)+m.vz*splash*.18
        const h=splash*(1.85+.34*(j%4)-4.9*splash)
        dab.position.set(px,wave(px,pz,t,swell)+h,pz)
        dab.scale.set(.026,.071,.026).multiplyScalar(1-splash/.32)
        dab.rotation.z=.6*cos(a)
        dab.updateMatrix()
        drops.setMatrixAt(drops.count++,dab.matrix)
      }
    }
    drops.instanceMatrix.needsUpdate=true
  }
}

