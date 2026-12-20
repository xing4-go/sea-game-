import * as T from 'three'
import { speciesModel } from './species.js'
import { wave } from './paint.js'

// A moving bow startles a staggered shoal. Launch coordinates are fixed in
// world space so a sudden tack never drags airborne fish along with the hull.
export function gliders(scene, discover) {
  const pod = new T.Group()
  pod.name = '飞鱼 · 滑翔'
  scene.add(pod)
  const fish = Array.from({length:9}, () => {
    const animal = speciesModel('飞鱼')
    pod.add(animal)
    return animal
  })
  const drops = new T.InstancedMesh(new T.SphereGeometry(1,5,4),
    new T.MeshBasicMaterial({color:0xd9fbff}),fish.length*8)
  drops.frustumCulled = false
  pod.add(drops)
  const dab = new T.Object3D()
  let next = 0, launch = -10, side = 1, count = 0
  const {sin,cos,PI} = Math
  return (t, active, ship, speed, swell, density) => {
    if (!active) {
      pod.visible = false
      next = t + .7
      launch = -10
      return
    }
    if (speed > 1.15 && t >= next) {
      launch = t
      next = t + 6.5 + 1.6*sin(t*.7)
      side *= -1
      count = Math.min(fish.length,Math.round(2 + density*1.65))
      const heading = -ship.rotation.y
      for (let i=0;i<count;i++) {
        const motion = fish[i].userData
        const forward = 2.5+sin(i*3.7)*1.25 + i*.52
        const lateral = side*(2.1+(i%3)*.8)
        const angle = heading + side*(.12+.12*cos(i*2))
        motion.x = ship.position.x + forward*sin(heading)+lateral*cos(heading)
        motion.z = ship.position.z - forward*cos(heading)+lateral*sin(heading)
        motion.angle = angle
        motion.speed = Math.max(5.8,speed+1.25)+.85*sin(i*4.1)
        motion.duration = 1.55+.28*cos(i*1.61)
      }
    }
    const age = t-launch
    pod.visible = age<3.5
    if (!pod.visible) return
    drops.count = 0
    for (let i=0;i<fish.length;i++) {
      const animal=fish[i], m=animal.userData
      const seconds=age-i*.13
      animal.visible=i<count && seconds>=0 && seconds<m.duration+.22
      if (!animal.visible) continue
      const u=seconds/m.duration, lift=sin(PI*u)
      const x=m.x+seconds*m.speed*sin(m.angle), z=m.z-seconds*m.speed*cos(m.angle)
      const sea=wave(x,z,t,swell)
      animal.position.set(x,sea-.13+lift*(1.3+.29*cos(2*i)),z)
      animal.rotation.set(.22*sin(t*4+i),PI/2-m.angle,.53*cos(PI*u),'YZX')
      animal.userData.animate(t+i,T.MathUtils.smoothstep(lift,.05,.45))
      if (u>.12 && u<.9 && animal.position.distanceToSquared(ship.position)<100) discover('飞鱼')
      const splash = seconds < .45 ? seconds : seconds-m.duration+.06
      if (splash<0 || splash>.36) continue
      for(let j=0;j<8;j++) {
        const a=j*2.4, r=splash*(.9+j*.19)
        const px=x+r*cos(a)-splash*m.speed*.65*sin(m.angle)
        const pz=z+r*sin(a)+splash*m.speed*.65*cos(m.angle)
        const h=splash*(1.6+.27*(j%4)-4.9*splash)
        dab.position.set(px,wave(px,pz,t,swell)+h,pz)
        dab.scale.set(.021,.053,.021).multiplyScalar(1-splash/.36)
        dab.rotation.z=.6*cos(a)
        dab.updateMatrix()
        drops.setMatrixAt(drops.count++,dab.matrix)
      }
    }
    drops.instanceMatrix.needsUpdate=true
  }
}

