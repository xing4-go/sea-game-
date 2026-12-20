import { MathUtils, Vector3 } from 'three'
import { wave } from './paint.js'

const { smoothstep, lerp } = MathUtils
const cut = 10.6
export const finaleDuration = cut + 2.4

export function endingFrame(t) {
  return {
    gallery: t >= cut,
    credits: smoothstep(t, 2, 3.7) * (1 - smoothstep(t, 7.1, 9.2)),
    caption: smoothstep(t, 3.6, 4.9),
    light: smoothstep(t, 7.4, cut) * (1 - smoothstep(t, cut + .16, finaleDuration))
  }
}

export function homecoming(panel, camera, sub, heading, swell) {
  const title = panel.querySelector('.final-credits')
  const caption = panel.querySelector('p')
  const origin = camera.position.clone()
  const ox = origin.x-sub.position.x, oz = origin.z-sub.position.z
  const distance = Math.hypot(ox,oz)
  const cabin = distance < 1.3
  const azimuth = Math.atan2(ox,oz)
  const orientation = camera.quaternion.clone()
  const focus = new Vector3()
  const startTilt = sub.rotation.x
  const startRoll = sub.rotation.z
  let age = 0, lift = 0
  panel.hidden = false
  sub.userData.setLamp(false)
  return (dt, time) => {
    age += dt
    const frame = endingFrame(age)
    title.style.opacity = frame.credits
    title.style.transform = 'translateY(' + (12 - 24*smoothstep(age,1,10)) + 'px)'
    caption.style.opacity = frame.caption
    panel.style.setProperty('--dawn', frame.light)
    if (frame.gallery) return frame

    const {x,z} = sub.position
    const height = wave(x,z,time,swell)
    const pitch = .32*(wave(x+.65*Math.sin(heading),z-.65*Math.cos(heading),time,swell)-height)
    const roll = .32*(wave(x+.65*Math.cos(heading),z+.65*Math.sin(heading),time,swell)-height)
    const settling = smoothstep(age,0,1.9)
    const rise = smoothstep(age,0,1.05)
    // Buoyancy overshoot, then a damped heave on the passing swells.
    const target = height + .21 + .26*Math.exp(-age*.95)*Math.sin(3.7*age-1.45)
    lift += ((target-sub.position.y)*46-11*lift)*dt
    sub.position.y += lift*dt
    sub.rotation.set(lerp(startTilt,pitch,settling),-heading,lerp(startRoll,roll,settling))
    sub.userData.animate(dt,1.4*(1-rise),0,0)

    // Sweep around the bow and leave room above the waterline for the titles.
    const pan = smoothstep(age,0,9.9)
    // Follow an arc instead of interpolating through the hull. From the cabin
    // cut straight to an exterior shot as the craft breaks the waterline.
    const blend = cabin ? 1 : smoothstep(age,0,1.85)
    const turn = 1.35-heading-azimuth
    const angle = azimuth + blend*Math.atan2(Math.sin(turn),Math.cos(turn)) + 1.22*pan
    const radius = lerp(distance,(3.65+3.6*pan)*Math.max(1,.9/camera.aspect),blend)
    camera.position.set(x+radius*Math.sin(angle),lerp(origin.y,1.44+2.05*pan,blend),z+radius*Math.cos(angle))
    focus.set(x,.68+.78*pan+sub.position.y*.24,z)
    camera.lookAt(focus)
    if (!cabin) camera.quaternion.slerp(orientation,1-smoothstep(age,0,.55))
    return frame
  }
}
