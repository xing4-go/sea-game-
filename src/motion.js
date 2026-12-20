import * as T from 'three'
import { group } from './world.js'
import { wave } from './paint.js'
import {
  addPart,
  addUnlit,
  oval,
  strut,
  latheZ,
  createFresnelGlassMaterial,
  bakeTiered
} from './craft.js'

function finBladeGeo(length = 0.26, rootWidth = 0.088, tipWidth = 0.132, thickness = 0.015) {
  const shape = new T.Shape()
  shape.moveTo(-rootWidth, 0)
  shape.bezierCurveTo(-rootWidth * 1.12, length * 0.45, -tipWidth * 1.02, length * 0.86, -tipWidth * 0.92, length)
  shape.quadraticCurveTo(0, length * 1.05, tipWidth * 0.92, length)
  shape.bezierCurveTo(tipWidth * 1.02, length * 0.86, rootWidth * 1.12, length * 0.45, rootWidth, 0)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2
  })
  // Rotate so blade extends along +Z with thickness along Y
  geo.rotateX(Math.PI / 2)
  geo.translate(0, thickness * 0.5, 0)
  geo.computeVertexNormals()
  return geo
}

export function diver(scene) {
  const root = group(scene)
  root.rotation.order = 'YXZ'
  // Inner rig carries neutral-buoyancy breathing bob without ever drifting root.position.y
  const rig = group(root)

  const suit = 0x10223b
  const suitDark = 0x0c192c
  const gold = 0xf4922c
  const turquoise = 0x34cbb9
  const brass = 0xf2b246
  const alu = 0xc5dce8
  const skin = 0xd6936a

  // --- 1. Sculpted Anatomical Torso, Dive Belt, BCD & Scuba Tank ---
  const torso = group(rig)
  const torsoProfile = [
    [-0.41, 0.055],
    [-0.36, 0.125],
    [-0.28, 0.195],
    [-0.14, 0.205],
    [0.02, 0.176],
    [0.14, 0.162],
    [0.24, 0.184],
    [0.31, 0.140],
    [0.34, 0.045]
  ]
  const chestMesh = addPart(torso, latheZ(torsoProfile, 24), suit, 0, 0, 0, 'neoprene')
  chestMesh.scale.set(1.20, 0.72, 1.0)
  // Wetsuit color-blocking: turquoise rib flank panels & warm amber shoulder/hip accents
  for (const s of [-1, 1]) {
    oval(torso, turquoise, s * 0.188, -0.01, -0.04, 0.048, 0.088, 0.225, 'neoprene', 14, 10)
    oval(torso, gold, s * 0.165, 0.04, -0.25, 0.068, 0.072, 0.105, 'neoprene', 12, 8)
    oval(torso, gold, s * 0.155, 0.0, 0.23, 0.052, 0.078, 0.072, 'neoprene', 12, 8)
  }
  // Cylindrical neck seal
  strut(torso, suitDark, [0, 0.015, -0.37], [0, 0.020, -0.445], 0.074, 0.96, 'neoprene', 16)

  // Weighted dive belt around waist with brass buckle & 4 lead weight blocks
  const belt = addPart(torso, new T.TorusGeometry(0.168, 0.022, 8, 24), suitDark, 0, 0, 0.155, 'neoprene')
  belt.scale.set(1.22, 0.78, 1.0)
  addPart(torso, new T.BoxGeometry(0.076, 0.024, 0.056), brass, 0, -0.132, 0.155, 'metal')
  for (const s of [-1, 1]) {
    addPart(torso, new T.BoxGeometry(0.042, 0.062, 0.058), 0x3f4e5e, s * 0.205, -0.02, 0.155, 'metal')
    addPart(torso, new T.BoxGeometry(0.056, 0.040, 0.054), 0x3f4e5e, s * 0.125, 0.115, 0.155, 'metal')
  }

  // Contoured BCD backplate + shoulder/chest harness straps & brass D-rings
  addPart(torso, new T.BoxGeometry(0.24, 0.048, 0.42), suitDark, 0, 0.112, -0.06, 'neoprene')
  for (const s of [-1, 1]) {
    const strap = new T.CatmullRomCurve3([
      new T.Vector3(s * 0.10, 0.125, -0.25),
      new T.Vector3(s * 0.14, 0.07, -0.34),
      new T.Vector3(s * 0.13, -0.115, -0.26),
      new T.Vector3(s * 0.14, -0.125, 0.06),
      new T.Vector3(s * 0.17, 0.04, 0.11)
    ])
    addPart(torso, new T.TubeGeometry(strap, 16, 0.016, 6, false), 0x1a2d44, 0, 0, 0, 'neoprene')
    // Brass D-ring on chest strap
    const dring = addPart(torso, new T.TorusGeometry(0.022, 0.006, 6, 14), brass, s * 0.135, -0.132, -0.18, 'metal')
    dring.rotation.x = Math.PI / 2
  }
  strut(torso, suitDark, [-0.13, -0.128, -0.16], [0.13, -0.128, -0.16], 0.014, 1, 'neoprene', 6)

  // Cylindrical aluminum scuba tank (domed crown + brushed body + flat rubber boot + dual cam straps)
  const tankProfile = [
    [-0.325, 0.0],
    [-0.315, 0.046],
    [-0.285, 0.084],
    [-0.240, 0.102],
    [0.145, 0.102],
    [0.155, 0.098]
  ]
  addPart(torso, latheZ(tankProfile, 22), alu, 0, 0.212, 0, 'metal')
  // Flat rubber tank boot at rear
  const bootProfile = [
    [0.135, 0.106],
    [0.215, 0.106],
    [0.220, 0.092],
    [0.220, 0.0]
  ]
  addPart(torso, latheZ(bootProfile, 20), suitDark, 0, 0.212, 0, 'neoprene')
  // Dual tank cam-straps & brass cam buckles
  for (const z of [-0.18, 0.06]) {
    addPart(torso, new T.TorusGeometry(0.104, 0.015, 8, 22), suitDark, 0, 0.212, z, 'neoprene')
    addPart(torso, new T.BoxGeometry(0.036, 0.022, 0.042), brass, 0.095, 0.235, z, 'metal')
  }
  // Brass DIN valve, handwheel knob & 1st-stage regulator block
  strut(torso, brass, [0, 0.212, -0.32], [0, 0.212, -0.382], 0.026, 0.88, 'metal', 12)
  addPart(torso, new T.BoxGeometry(0.072, 0.044, 0.044), brass, 0.02, 0.218, -0.365, 'metal')
  strut(torso, suitDark, [-0.015, 0.218, -0.365], [-0.068, 0.218, -0.365], 0.018, 1.15, 'neoprene', 10)

  // Curved primary regulator air hose & left-hip SPG gauge hose
  const hoseCurve = new T.CatmullRomCurve3([
    new T.Vector3(0.04, 0.215, -0.37),
    new T.Vector3(0.28, 0.175, -0.45),
    new T.Vector3(0.21, -0.055, -0.62),
    new T.Vector3(0.04, -0.052, -0.635)
  ])
  addPart(torso, new T.TubeGeometry(hoseCurve, 18, 0.014, 7, false), suitDark, 0, 0, 0, 'neoprene')
  const spgCurve = new T.CatmullRomCurve3([
    new T.Vector3(-0.04, 0.210, -0.365),
    new T.Vector3(-0.23, 0.145, -0.22),
    new T.Vector3(-0.25, -0.02, 0.02),
    new T.Vector3(-0.21, -0.08, 0.14)
  ])
  addPart(torso, new T.TubeGeometry(spgCurve, 16, 0.011, 6, false), suitDark, 0, 0, 0, 'neoprene')
  oval(torso, brass, -0.205, -0.085, 0.155, 0.026, 0.022, 0.036, 'metal', 10, 8)
  bakeTiered(torso, 'neoprene')

  // --- 2. Hooded Head, Panoramic Fresnel Glass Mask, J-Tube Snorkel & Regulator ---
  const head = group(rig, 0, 0.024, -0.46)
  // Sculpted hooded cranium + jaw/chin profile
  oval(head, suit, 0, 0.018, -0.045, 0.132, 0.136, 0.148, 'neoprene', 18, 14)
  oval(head, suit, 0, -0.045, -0.102, 0.094, 0.082, 0.095, 'neoprene', 14, 10)
  // Warm face & brow subtly recessed behind panoramic Fresnel glass mask (>= 20mm eye clearance)
  oval(head, skin, 0, 0.008, -0.136, 0.088, 0.068, 0.044, 'neoprene', 14, 10)
  for (const s of [-1, 1]) {
    oval(head, 0x1b2330, s * 0.038, 0.022, -0.176, 0.013, 0.011, 0.008, 'neoprene', 8, 6)
  }
  // Contoured silicone mask skirt, turquoise frame & rear strap
  const maskFrame = addPart(head, new T.TorusGeometry(0.082, 0.016, 8, 22), turquoise, 0, 0.018, -0.175, 'neoprene')
  maskFrame.scale.set(1.36, 0.78, 0.72)
  const maskSkirt = addPart(head, new T.TorusGeometry(0.086, 0.019, 8, 20), suitDark, 0, 0.018, -0.158, 'neoprene')
  maskSkirt.scale.set(1.32, 0.76, 0.90)
  // Nose pocket
  oval(head, suitDark, 0, -0.016, -0.192, 0.026, 0.028, 0.030, 'neoprene', 10, 8)
  // Rear split silicone mask strap
  const strapBack = addPart(head, new T.TorusGeometry(0.132, 0.013, 6, 22), suitDark, 0, 0.022, -0.045, 'neoprene')
  strapBack.rotation.x = Math.PI / 2
  strapBack.scale.set(1.04, 1.12, 1.0)
  // Detailed 2nd-stage regulator at mouth (front purge cover + twin exhaust tees)
  strut(head, suitDark, [0, -0.072, -0.145], [0, -0.072, -0.198], 0.044, 0.94, 'neoprene', 14)
  strut(head, gold, [0, -0.072, -0.194], [0, -0.072, -0.206], 0.032, 0.9, 'neoprene', 12)
  strut(head, suitDark, [-0.072, -0.078, -0.172], [0.072, -0.078, -0.172], 0.016, 1, 'neoprene', 8)
  // Side-mounted J-tube snorkel (浮潜管) on left temple with keeper clip & bright orange splash guard
  const snorkelCurve = new T.CatmullRomCurve3([
    new T.Vector3(-0.075, -0.072, -0.165),
    new T.Vector3(-0.140, -0.055, -0.145),
    new T.Vector3(-0.148, 0.025, -0.115),
    new T.Vector3(-0.142, 0.145, -0.040),
    new T.Vector3(-0.130, 0.255, 0.065)
  ])
  addPart(head, new T.TubeGeometry(snorkelCurve, 18, 0.015, 8, false), turquoise, 0, 0, 0, 'neoprene')
  // Snorkel keeper clip & bright orange splash-guard tip
  addPart(head, new T.BoxGeometry(0.030, 0.028, 0.032), suitDark, -0.144, 0.030, -0.112, 'neoprene')
  strut(head, 0xff6822, [-0.132, 0.235, 0.046], [-0.124, 0.305, 0.112], 0.019, 1.08, 'neoprene', 10)
  bakeTiered(head, 'neoprene')

  // Panoramic Fresnel glass mask visor lens (child of head, seated snugly inside maskFrame with >= 12mm eye clearance)
  const visorGeo = new T.SphereGeometry(
    0.104, 22, 14,
    -Math.PI * 0.5 - Math.PI * 0.36, Math.PI * 0.72,
    Math.PI * 0.27, Math.PI * 0.46
  )
  const visorMat = createFresnelGlassMaterial({
    tint: 0x8af6ff,
    rim: 0xe8ffff,
    opacity: 0.16,
    rimOpacity: 0.78,
    power: 2.3
  })
  const visor = new T.Mesh(visorGeo, visorMat)
  visor.position.set(0, 0.018, -0.114)
  visor.scale.set(1.14, 0.88, 0.96)
  visor.userData.isVisor = true
  head.add(visor)

  // --- 3. Tapered Anatomical Limbs & 2-Segment Elastic Blade Fins ---
  const upperArmProfile = [
    [-0.285, 0.052],
    [-0.22, 0.062],
    [-0.10, 0.072],
    [0.0, 0.076],
    [0.04, 0.050]
  ]
  const forearmProfile = [
    [-0.245, 0.042],
    [-0.17, 0.052],
    [-0.06, 0.058],
    [0.0, 0.054]
  ]
  const thighProfile = [
    [-0.03, 0.072],
    [0.05, 0.098],
    [0.19, 0.092],
    [0.33, 0.076],
    [0.40, 0.068]
  ]
  const calfProfile = [
    [-0.02, 0.064],
    [0.10, 0.076],
    [0.24, 0.058],
    [0.35, 0.046]
  ]

  const limbs = [-1, 1].map(s => {
    // Upper arm
    const shoulder = group(rig, s * 0.215, -0.008, -0.30)
    addPart(shoulder, latheZ(upperArmProfile, 16), suit, 0, 0, 0, 'neoprene')
    oval(shoulder, gold, 0, 0.008, -0.01, 0.080, 0.076, 0.092, 'neoprene', 12, 8)
    oval(shoulder, suitDark, 0, 0.01, -0.275, 0.056, 0.054, 0.056, 'neoprene', 10, 8)
    bakeTiered(shoulder, 'neoprene')

    // Forearm + elbow pad + gloved hand (+ wrist dive computer on left arm)
    const elbow = group(shoulder, 0, 0, -0.28)
    addPart(elbow, latheZ(forearmProfile, 16), suit, 0, 0, 0, 'neoprene')
    // Cuff & gloved hand with distinct thumb
    strut(elbow, turquoise, [0, 0, -0.225], [0, 0, -0.258], 0.045, 0.96, 'neoprene', 12)
    oval(elbow, suitDark, 0, 0, -0.305, 0.054, 0.026, 0.068, 'neoprene', 12, 8)
    oval(elbow, suitDark, -s * 0.048, -0.008, -0.285, 0.022, 0.018, 0.036, 'neoprene', 8, 6).rotation.y = s * 0.55
    if (s === -1) {
      // Wrist dive-computer housing on left wrist + glowing cyan telemetry screen
      addPart(elbow, new T.TorusGeometry(0.048, 0.009, 6, 16), suitDark, 0, 0, -0.205, 'neoprene')
      addPart(elbow, new T.BoxGeometry(0.044, 0.022, 0.052), suitDark, 0, 0.046, -0.205, 'neoprene')
      addUnlit(elbow, new T.BoxGeometry(0.032, 0.006, 0.038), 0x62fff2, 0, 0.058, -0.205, true)
    }
    bakeTiered(elbow, 'neoprene')

    // Thigh + knee reinforcement pad
    const hip = group(rig, s * 0.105, -0.008, 0.245)
    addPart(hip, latheZ(thighProfile, 18), suit, 0, 0, 0, 'neoprene')
    oval(hip, gold, s * 0.075, 0, 0.18, 0.034, 0.046, 0.15, 'neoprene', 10, 8)
    oval(hip, suitDark, 0, -0.032, 0.365, 0.066, 0.050, 0.074, 'neoprene', 12, 8)
    bakeTiered(hip, 'neoprene')

    // Anatomical calf
    const knee = group(hip, 0, 0, 0.39)
    addPart(knee, latheZ(calfProfile, 16), suit, 0, 0, 0, 'neoprene')
    bakeTiered(knee, 'neoprene')

    // Proximal scuba fin (foot pocket + heel strap + ribbed base + side rails)
    const ankle = group(knee, 0, 0, 0.345)
    oval(ankle, suitDark, 0, -0.006, 0.075, 0.064, 0.056, 0.105, 'neoprene', 14, 10)
    // Heel strap wrapping behind ankle
    const heelStrap = addPart(ankle, new T.TorusGeometry(0.056, 0.011, 6, 16), turquoise, 0, 0.015, 0.015, 'neoprene')
    heelStrap.rotation.x = 0.55
    // Ribbed proximal fin base + raised side hydro-rails
    addPart(ankle, finBladeGeo(0.145, 0.062, 0.088, 0.020), suitDark, 0, -0.006, 0.095, 'neoprene')
    for (const rs of [-1, 1]) {
      strut(ankle, turquoise, [rs * 0.062, 0.004, 0.095], [rs * 0.088, 0.004, 0.235], 0.013, 0.92, 'neoprene', 8)
    }
    bakeTiered(ankle, 'neoprene')

    // Distal elastic paddle blade (articulated child of ankle for natural rubber whip!)
    const finTip = group(ankle, 0, -0.004, 0.22)
    addPart(finTip, finBladeGeo(0.265, 0.088, 0.132, 0.013), turquoise, 0, 0, 0, 'neoprene')
    // Raised longitudinal hydro-rails & central stiffening rib
    for (const rs of [-1, 1]) {
      strut(finTip, suitDark, [rs * 0.086, 0.008, 0.0], [rs * 0.124, 0.005, 0.255], 0.012, 0.62, 'neoprene', 8)
    }
    strut(finTip, suitDark, [0, 0.010, 0.0], [0, 0.006, 0.22], 0.011, 0.55, 'neoprene', 8)
    bakeTiered(finTip, 'neoprene')

    return { s, shoulder, elbow, hip, knee, ankle, finTip }
  })

  // Contacts: keep LAST entry as an animated fin-tip contact probe (radius >= 0.20) for encounters.test.js:108!
  root.userData.contacts = [
    [rig, 0, 0.39],
    [rig, -0.44, 0.38],
    [rig, -0.69, 0.24],
    [rig, 0.33, 0.29]
  ]
  for (const { elbow, knee, ankle, finTip } of limbs) {
    root.userData.contacts.push(
      [elbow, 0, 0.2],
      [elbow, -0.24, 0.19],
      [knee, 0.12, 0.25],
      [ankle, 0.06, 0.22],
      [finTip, 0.16, 0.21]
    )
  }

  root.userData.rig = rig
  root.userData.head = head
  root.userData.visor = visor
  root.userData.limbs = limbs

  let beat = 0
  let breathe = 0
  let smoothTurn = 0
  let smoothPitch = 0
  root.userData.kickPhase = 0

  root.userData.animate = (dt, speed, turn = 0, pitch = 0) => {
    const effort = Math.min(1, Math.max(0, speed / 3.8))
    const blend = 1 - Math.exp(-Math.max(0.001, dt) * 10)
    smoothTurn += (T.MathUtils.clamp(turn, -1.5, 1.5) - smoothTurn) * blend
    smoothPitch += (T.MathUtils.clamp(pitch, -1.2, 1.2) - smoothPitch) * blend

    beat += dt * (0.92 + effort * 5.2)
    breathe += dt * 1.45
    const amp = 0.16 + 0.84 * effort
    // Smooth transition between gentle hover sculling (effort < 0.25) and streamlined cruise (effort > 0.55)
    const streamline = T.MathUtils.smoothstep(effort, 0.25, 0.55)

    for (let i = 0; i < limbs.length; i++) {
      const { s, shoulder, elbow, hip, knee, ankle, finTip } = limbs[i]
      // Flutter kick: hip -> anatomical dorsal-only knee flex -> ankle -> phase-lagged elastic finTip
      hip.rotation.x = s * 0.34 * amp * Math.sin(beat)
      knee.rotation.x = T.MathUtils.clamp(
        -0.34 - 0.12 * effort + s * 0.28 * amp * Math.sin(beat - 0.93),
        -0.74,
        -0.04
      )
      ankle.rotation.x = 0.14 + 0.10 * effort + s * 0.22 * amp * Math.sin(beat - 1.50)
      finTip.rotation.x = s * (0.28 + 0.18 * effort) * amp * Math.sin(beat - 2.15)

      // Arms: gentle sculling at hover, streamlined hydrodynamic tuck at cruise + turn lean
      const scullYaw = -s * (0.58 + 0.32 * Math.sin(beat * 0.5 + i * 0.4))
      const cruiseYaw = -s * (0.26 + 0.08 * Math.sin(beat * 0.5))
      shoulder.rotation.y = T.MathUtils.lerp(scullYaw, cruiseYaw, streamline) - smoothTurn * 0.14
      const scullPitch = -0.34 + 0.24 * Math.cos(beat * 0.5)
      const cruisePitch = -0.14 + 0.06 * Math.cos(beat * 0.5)
      shoulder.rotation.x = T.MathUtils.lerp(scullPitch, cruisePitch, streamline) + smoothPitch * 0.12
      elbow.rotation.y = s * T.MathUtils.lerp(0.68 + 0.34 * Math.cos(beat * 0.5), 0.24 + 0.08 * Math.cos(beat * 0.5), streamline)
    }

    // Subtle turn-coupled head & shoulder lean
    head.rotation.y = T.MathUtils.clamp(-smoothTurn * 0.24, -0.34, 0.34)
    head.rotation.x = T.MathUtils.clamp(smoothPitch * 0.24, -0.26, 0.26)
    root.rotation.z = Math.sin(beat * 0.5) * (0.025 + 0.062 * effort)

    // Calm neutral-buoyancy visual breathing bob on inner rig (NEVER mutates root.position.y!)
    rig.position.y = Math.sin(breathe) * 0.032 * (1 - effort * 0.7)
    root.userData.kickPhase = beat
    return beat
  }
  return root
}

// Apply hydrostatic spring forces at bow, stern and both gunwales in hull space.
export function buoyancy(scene, ship) {
  const spray = Array.from({ length: 840 }, () => ({ age: 1, duration:0, v: new T.Vector3(), p: new T.Vector3() }))
  const geom = new T.BufferGeometry()
  const xyz = new T.BufferAttribute(new Float32Array(spray.length * 3), 3)
  const life = new T.BufferAttribute(new Float32Array(spray.length), 1)
  const velocity = new T.BufferAttribute(new Float32Array(spray.length * 3), 3)
  const breadth = new T.BufferAttribute(new Float32Array(spray.length), 1)
  geom.setAttribute('position', xyz)
  geom.setAttribute('life', life)
  geom.setAttribute('velocity', velocity)
  geom.setAttribute('breadth', breadth)
  const drops = new T.Points(geom, new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float life, breadth;
     attribute vec3 velocity;
     varying float opacity;
     varying vec2 axis;
     void main(){
      opacity=life*.84;
      vec4 p=modelViewMatrix*vec4(position,1.);
      vec3 v=mat3(modelViewMatrix)*velocity;
      vec2 projected=v.xy+p.xy*v.z/max(.3,-p.z);
      axis=projected/max(length(projected),.001);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(breadth*(.46+.54*life)/max(.4,-p.z),1.,31.);
     }`,
    fragmentShader: `varying float opacity;
     varying vec2 axis;
     void main(){
      vec2 q=(gl_PointCoord-.5)*vec2(1.,-1.);
      float crosswise=dot(q,vec2(-axis.y,axis.x));
      float r=sqrt(dot(q,q)+2.2*crosswise*crosswise);
      vec3 shade=mix(vec3(.55,.84,.98),vec3(1.,.98,.89),.52+dot(q,axis));
      gl_FragColor=vec4(shade,opacity*(1.-smoothstep(.13,.5,r)));
     }`
  }))
  drops.frustumCulled = false
  scene.add(drops)
  let heave = 0, pitch = 0, roll = 0, cursor = 0, slam = 0, previousBow = 0, emitted = 0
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
    // Continuous fine bow spray, plus a larger fan as a crest strikes. Retain
    // forward momentum so the crest is visible over the rail from the cockpit.
    const cruise = T.MathUtils.smoothstep(speed, .45, 8)
    const wash = T.MathUtils.smoothstep(bow - ship.position.y - 1.78 * ship.rotation.x, -.42, -.045)
    const burst = Math.min(1, .27*hit+.69*slam)
    emitted += dt * (Math.min(2200,hit*380) + slam*265 + speed*(3+11*wash))
    const count = Math.floor(emitted)
    emitted -= count
    for (let i = 0; i < count; i++) {
      const slot = cursor++ % spray.length
      const drop = spray[slot], side = Math.random() < .5 ? -1 : 1
      const fine = Math.random()
      const crest = Math.random() < .34+.28*burst
      const outward = side * (.76 + Math.random() * (1.26 + burst * 2.9))
      const along = speed * (crest ? .76+.32*Math.random() : .19+.53*Math.random())
      const forward = 1.52 + Math.random() * .51
      const sideOffset = side * (.21 + (2.03-forward)*.71 + Math.random()*.19)
      const lift = (crest ? 2.05 : 1.12) + fine*(.64+1.35*cruise) + burst*(.66+2.53*Math.random())
      drop.age = 0
      drop.duration = Math.min(1.04,.12+lift*.18)
      drop.p.set(sideOffset,0,-forward).applyQuaternion(ship.quaternion).add(ship.position)
      drop.p.y = wave(drop.p.x,drop.p.z,t,swell)+.058
      drop.v.set(c * outward - s * along, lift, -s * outward - c * along)
      breadth.setX(slot,(54+77*Math.random()+burst*35)*(1-.47*fine))
    }
    for (let i = 0; i < spray.length; i++) {
      const drop = spray[i]
      if (drop.age >= drop.duration) continue
      const { p, v } = drop
      drop.age += dt
      v.y -= 9.81 * dt
      p.addScaledVector(v, dt)
      xyz.setXYZ(i, p.x, p.y, p.z)
      velocity.setXYZ(i, v.x, v.y, v.z)
      life.setX(i, 1-T.MathUtils.smoothstep(drop.age/drop.duration,.13,1))
    }
    xyz.needsUpdate = true
    life.needsUpdate = true
    velocity.needsUpdate = true
    if(count) breadth.needsUpdate = true
    const grade = (bow - stern) / 3.34
    return -Math.min(23, hit * 4.6) - 9.81 * Math.sin(ship.rotation.x) - grade * 6
  }
}
