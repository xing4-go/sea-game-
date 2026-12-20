import * as T from 'three'
import { group, mesh } from './world.js'
import { wave } from './paint.js'

export function diver(scene) {
  const root = group(scene)
  root.rotation.order = 'YXZ'
  function part(parent, x, y, z, w, h, l, color = 0x10223b) {
    const shape = mesh(parent, new T.SphereGeometry(1, 18, 12), color, x, y, z)
    shape.scale.set(w, h, l)
    shape.material.flatShading = false
    return shape
  }
  const gold = 0xff992e, turquoise = 0x44dbc7
  part(root, 0, 0, -0.06, 0.246, 0.154, 0.437)
  part(root, 0, 0.018, -0.54, 0.161, 0.163, 0.184)
  part(root, 0, 0.012, -0.676, 0.168, 0.09, 0.086, turquoise)
  part(root, 0, -0.09, -0.67, 0.074, 0.068, 0.08)
  part(root, 0, 0.177, -0.045, 0.121, 0.11, 0.321, 0xc1d8e5)
  for (const z of [-0.19, 0.085]) part(root, 0, 0.172, z, 0.125, 0.118, 0.035)
  part(root, 0, 0.16, -0.37, 0.06, 0.06, 0.06, gold)
  const hose = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.18, -0.37),
    new T.Vector3(0.32, 0.17, -0.45),
    new T.Vector3(0.22, -0.085, -0.68),
    new T.Vector3(0, -0.09, -0.72)
  ])
  mesh(root, new T.TubeGeometry(hose, 20, 0.018, 7, false), 0x152337)
  const limbs = [-1, 1].map(s => {
    const shoulder = group(root, s * 0.21, 0, -0.29)
    part(shoulder, 0, 0, 0, 0.093, 0.092, 0.112, gold)
    part(shoulder, 0, 0, -0.154, 0.071, 0.07, 0.182)
    const elbow = group(shoulder, 0, 0, -0.29)
    part(elbow, 0, 0, -0.14, 0.059, 0.055, 0.17)
    part(elbow, 0, 0, -0.29, 0.063, 0.04, 0.08, turquoise)
    const hip = group(root, s * 0.103, 0, 0.24)
    part(hip, 0, 0, 0.19, 0.102, 0.096, 0.25)
    part(hip, 0, 0, 0.347, 0.097, 0.084, 0.04, gold)
    const knee = group(hip, 0, 0, 0.39)
    part(knee, 0, 0, 0.18, 0.076, 0.074, 0.228)
    const ankle = group(knee, 0, 0, 0.34)
    part(ankle, 0, 0, 0.08, 0.071, 0.062, 0.14)
    part(ankle, 0, 0, 0.255, 0.102, 0.021, 0.235, turquoise)
    part(ankle, 0, 0.015, 0.225, 0.018, 0.018, 0.216)
    return { s, shoulder, elbow, hip, knee, ankle }
  })
  root.userData.contacts = [[root, 0, 0.39], [root, -0.44, 0.38], [root, -0.69, 0.24], [root, 0.33, 0.29]]
  for (const { elbow, knee, ankle } of limbs) {
    root.userData.contacts.push([elbow, 0, 0.2], [elbow, -0.24, 0.19], [knee, 0.12, 0.25],
      [ankle, 0.06, 0.22], [ankle, 0.35, 0.21])
  }
  let beat = 0
  let breathe = 0
  root.userData.kickPhase = 0
  root.userData.animate = (dt, speed) => {
    // Smoothly scale fin-kick speed and amplitude down to a calm hover/tread when stationary.
    const effort = Math.min(1, speed / 3.8)
    beat += dt * (0.92 + effort * 5.2)
    breathe += dt * 1.45
    const amp = 0.16 + 0.84 * effort
    for (let i = 0; i < limbs.length; i++) {
      const { s, shoulder, elbow, hip, knee, ankle } = limbs[i]
      hip.rotation.x = s * 0.35 * amp * Math.sin(beat)
      knee.rotation.x = -0.18 - 0.14 * effort + s * 0.32 * amp * Math.sin(beat - 0.93)
      ankle.rotation.x = 0.14 + 0.1 * effort + s * 0.22 * amp * Math.sin(beat - 1.5)
      shoulder.rotation.y = -s * (0.42 + 0.18 * effort + 0.44 * amp * Math.sin(beat * 0.5))
      shoulder.rotation.x = -0.22 + 0.2 * amp * Math.cos(beat * 0.5)
      elbow.rotation.y = s * (0.48 + 0.36 * amp * Math.cos(beat * 0.5))
    }
    root.rotation.z = Math.sin(beat * 0.5) * (0.025 + 0.062 * effort)
    // Gentle neutral-buoyancy visual breathing bob when hovering calmly.
    root.position.y += Math.sin(breathe) * 0.032 * (1 - effort * 0.7)
    root.userData.kickPhase = beat
    return beat
  }
  return root
}

// Apply hydrostatic spring forces at bow, stern and both gunwales in hull space.
export function buoyancy(scene, ship) {
  const spray = Array.from({ length: 620 }, () => ({ age: 1, v: new T.Vector3(), p: new T.Vector3() }))
  const geom = new T.BufferGeometry()
  const xyz = new T.BufferAttribute(new Float32Array(spray.length * 3), 3)
  const life = new T.BufferAttribute(new Float32Array(spray.length), 1)
  geom.setAttribute('position', xyz)
  geom.setAttribute('life', life)
  const drops = new T.Points(geom, new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float life;varying float opacity;
     void main(){
      opacity=life;
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(132.*life/max(.4,-p.z),1.,24.);
     }`,
    fragmentShader: `varying float opacity;
     void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(.87,.97,1.,opacity*(1.-smoothstep(.19,.5,r)));
     }`
  }))
  drops.frustumCulled = false
  scene.add(drops)
  let heave = 0, pitch = 0, roll = 0, cursor = 0, slam = 0, previousBow = 0
  const rim = new T.Vector3()
  ship.rotation.order = 'YXZ'
  return (dt, t, swell, speed, turn) => {
    const { x, z } = ship.position, s = Math.sin(ship.rotation.y), c = Math.cos(ship.rotation.y)
    const water = (a, b) => wave(x + a * c + b * s, z - a * s + b * c, t, swell)
    const bow = water(0, -1.78), stern = water(0, 1.56)
    const left = water(-0.84, 0), right = water(0.84, 0)
    const approach = T.MathUtils.clamp((bow - previousBow) / Math.max(0.008, dt) - heave - 1.78 * pitch, 0, 7)
    previousBow = bow
    const contact = T.MathUtils.smoothstep(bow - ship.position.y - 1.78 * ship.rotation.x, -0.18, 0.34)
    const hit = contact * approach * Math.min(1, speed / 6)
    if (ship.userData.impact) {
      slam = ship.userData.impact
      pitch -= slam * 0.85
      roll += slam * turn * 0.26
      ship.userData.impact = 0
    }
    slam = Math.max(slam * Math.exp(-dt * 4.6), Math.min(1, hit * 0.33))
    ship.userData.slam = slam
    const iterations = Math.max(1, Math.ceil(dt * 90)), h = dt / iterations
    for (let j = 0; j < iterations; j++) {
      const submerged = (height, arm) => Math.max(0, height - ship.position.y + 0.335 + arm)
      const front = submerged(bow, -1.78 * ship.rotation.x)
      const rear = submerged(stern, 1.56 * ship.rotation.x)
      const port = submerged(left, 0.84 * ship.rotation.z)
      const starboard = submerged(right, -0.84 * ship.rotation.z)
      const support = front + rear + port + starboard
      heave += (support * 6.45 - 9.81 - heave * 3.2 + hit * 0.82) * h
      pitch += ((front - rear) * 11.2 + hit * 1.28 - 4.35 * pitch - 1.1 * ship.rotation.x + speed * 0.072) * h
      roll += ((starboard - port) * 13 - roll * 4.9 - turn * speed * 0.14) * h
      ship.position.y += heave * h
      ship.rotation.x = T.MathUtils.clamp(ship.rotation.x + pitch * h, -0.5, 0.5)
      ship.rotation.z = T.MathUtils.clamp(ship.rotation.z + roll * h, -0.46, 0.46)
    }
    // Reserve freeboard along the tilted rim when a short crest outruns the springs.
    let limit = water(0, 0) - 0.48
    for (let i = 0; i < 12; i++) {
      rim.set(Math.cos(i * Math.PI / 6), 0.49, 2.14 * Math.sin(i * Math.PI / 6)).applyQuaternion(ship.quaternion)
      limit = Math.max(limit, wave(x + rim.x, z + rim.z, t, swell) - rim.y)
    }
    if (ship.position.y < limit) {
      ship.position.y = limit
      heave = Math.max(0, heave)
    }
    const count = Math.floor(dt * (hit * 340 + slam * 220 + speed * 4) + Math.random())
    for (let i = 0; i < count; i++) {
      const drop = spray[cursor++ % spray.length], side = Math.random() < 0.5 ? -1 : 1
      const outward = side * (1.6 + Math.random() * (2.5 + slam * 3)), along = speed * (0.08 + 0.55 * Math.random())
      const sideOffset = side * (0.38 + Math.random() * 0.47)
      drop.age = 0
      drop.p.set(x - 1.55 * s + sideOffset * c, Math.max(bow, ship.position.y + 1.52 * ship.rotation.x) + 0.075, z - 1.55 * c - sideOffset * s)
      drop.v.set(c * outward - s * along, 1.4 + Math.random() * (1.3 + slam * 4.2), -s * outward - c * along)
    }
    for (let i = 0; i < spray.length; i++) {
      const drop = spray[i]
      if (drop.age >= 0.9) continue
      const { p, v } = drop
      drop.age += dt
      v.y -= 9.81 * dt
      p.addScaledVector(v, dt)
      xyz.setXYZ(i, p.x, p.y, p.z)
      life.setX(i, Math.max(0, 1 - drop.age / 0.9))
    }
    xyz.needsUpdate = true
    life.needsUpdate = true
    const grade = (bow - stern) / 3.34
    return -Math.min(23, hit * 4.6) - 9.81 * Math.sin(ship.rotation.x) - grade * 6
  }
}
