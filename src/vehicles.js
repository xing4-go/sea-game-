import * as T from 'three'
import { group } from './world.js'
import {
  addPart,
  addUnlit,
  oval,
  strut,
  latheZ,
  latheY,
  airfoilGeo,
  createFresnelGlassMaterial,
  bakeTiered,
  bakeUnlit
} from './craft.js'

export { bakeTiered, createFresnelGlassMaterial }

const navy = 0x14273e, brass = 0xf2b246, enamel = 0xfa8825, cream = 0xffedd2
const sea = 0x166b70, copper = 0x914c28, ice = 0x8fffee, slate = 0x22384e
const UP = new T.Vector3(0, 1, 0)

export function fitBoat(ship) {
  // --- Helm: sculpted mahogany rudder, metallic brass pintles & tiller yoke ---
  const helm = group(ship, 0, 0, 1.99)
  strut(helm, copper, [0, -0.56, 0], [0, 1.09, 0], 0.046, 0.94, 'wood', 14)
  // Metallic brass rudder pintles / gudgeon straps & tiller head yoke
  for (const y of [0.10, 0.50, 0.96]) {
    strut(helm, brass, [0, y, 0], [0, y + 0.062, 0], 0.068, 1, 'metal', 16)
    addPart(helm, new T.BoxGeometry(0.036, 0.055, 0.14), brass, 0, y + 0.031, 0.055, 'metal')
  }
  addPart(helm, new T.BoxGeometry(0.11, 0.095, 0.14), brass, 0, 1.07, -0.02, 'metal')
  // Curved hydrofoil rudder blade
  const blade = new T.Shape()
  blade.moveTo(0, 0.30)
  blade.lineTo(0.24, 0.20)
  blade.bezierCurveTo(0.32, -0.16, 0.52, -0.78, 0.07, -0.76)
  blade.lineTo(0, -0.70)
  blade.closePath()
  const rudder = addPart(helm, new T.ExtrudeGeometry(blade, {
    depth: 0.046, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2
  }), 0x853c2a, 0.023, 0, 0, 'wood')
  rudder.rotation.y = -Math.PI / 2
  // Carved wooden tiller arm + brass ferrule grip
  const tillerTipX = 0.06, tillerTipY = 1.14, tillerTipZ = -0.72
  strut(helm, copper, [0, 1.07, -0.04], [tillerTipX * 0.84, 1.13, tillerTipZ * 0.82], 0.040, 0.78, 'wood', 14)
  strut(helm, brass, [tillerTipX * 0.78, 1.126, tillerTipZ * 0.76], [tillerTipX, tillerTipY, tillerTipZ], 0.036, 1.12, 'metal', 14)
  oval(helm, brass, tillerTipX, tillerTipY, tillerTipZ, 0.038, 0.038, 0.042, 'metal', 12, 8)
  bakeTiered(helm, 'wood')

  // --- Helmsman seated on port side of aft thwart bench ---
  const sailor = group(ship, -0.28, 0.78, 1.14)
  const coat = group(sailor)

  // Sculpted flared oilskin coat with raised storm collar
  const coatProfile = [
    [-0.03, 0.215],
    [0.04, 0.205],
    [0.14, 0.178],
    [0.26, 0.194],
    [0.37, 0.208],
    [0.43, 0.145],
    [0.46, 0.105]
  ]
  const torsoMesh = addPart(coat, latheY(coatProfile, 22), sea, 0, 0, 0, 'cloth')
  torsoMesh.scale.set(1.06, 1.0, 0.78)
  // Storm collar & oilskin waist belt
  const collar = addPart(coat, new T.CylinderGeometry(0.145, 0.168, 0.095, 18), navy, 0, 0.43, 0, 'cloth')
  collar.scale.set(1.04, 1, 0.88)
  const belt = addPart(coat, new T.CylinderGeometry(0.194, 0.198, 0.052, 18), navy, 0, 0.12, 0, 'cloth')
  belt.scale.set(1.08, 1, 0.80)
  // Crimson neck scarf wrap
  const scarfWrap = addPart(coat, new T.TorusGeometry(0.132, 0.034, 10, 22), 0xd44026, 0, 0.445, -0.005, 'cloth')
  scarfWrap.rotation.x = Math.PI / 2
  // Metallic brass coat buttons, suspenders & belt buckle
  addPart(coat, new T.BoxGeometry(0.068, 0.056, 0.025), brass, 0, 0.12, -0.158, 'metal')
  for (let i = 0; i < 4; i++) {
    oval(coat, brass, 0, 0.19 + i * 0.062, -0.158, 0.016, 0.016, 0.012, 'metal', 8, 6)
  }
  for (const sign of [-1, 1]) {
    strut(coat, brass, [sign * 0.092, 0.14, -0.142], [sign * 0.085, 0.39, -0.132], 0.018, 1, 'metal', 8)
  }
  // Seated trousers & contoured sea boots resting on cockpit sole
  for (const sign of [-1, 1]) {
    const x = sign * 0.108
    strut(coat, navy, [x, 0.04, 0.01], [x, 0.06, -0.32], 0.084, 0.90, 'cloth', 12)
    strut(coat, navy, [x, 0.06, -0.32], [x, -0.18, -0.45], 0.072, 0.86, 'cloth', 12)
    // Boot cuff, shaft & sculpted toe/sole
    strut(coat, 0x422530, [x, -0.12, -0.42], [x, -0.25, -0.48], 0.068, 0.94, 'cloth', 12)
    oval(coat, 0x381f28, x, -0.255, -0.535, 0.068, 0.048, 0.115, 'cloth', 12, 8)
  }
  // Left arm resting naturally on port gunwale / knee
  strut(coat, sea, [-0.18, 0.36, -0.01], [-0.31, 0.19, -0.10], 0.074, 0.84, 'cloth', 12)
  oval(coat, sea, -0.31, 0.19, -0.10, 0.060, 0.060, 0.060, 'cloth', 10, 8)
  strut(coat, sea, [-0.31, 0.19, -0.10], [-0.21, 0.11, -0.28], 0.062, 0.82, 'cloth', 12)
  oval(coat, navy, -0.20, 0.105, -0.30, 0.052, 0.048, 0.072, 'cloth', 10, 8)
  bakeTiered(coat, 'cloth')

  // Multi-segment fluttering crimson scarf tail
  const scarfGeo = new T.PlaneGeometry(0.11, 0.34, 2, 7)
  scarfGeo.translate(0, -0.17, 0)
  const sPos = scarfGeo.attributes.position
  for (let i = 0; i < sPos.count; i++) {
    const frac = -sPos.getY(i) / 0.34
    sPos.setX(i, sPos.getX(i) * (0.72 + 0.42 * frac))
    sPos.setZ(i, 0.04 * frac + 0.03 * Math.sin(frac * Math.PI))
  }
  scarfGeo.computeVertexNormals()
  const scarfMat = new T.MeshStandardMaterial({
    color: 0xe64d26,
    roughness: 0.78,
    metalness: 0.03,
    side: T.DoubleSide
  })
  const scarfTail = new T.Mesh(scarfGeo, scarfMat)
  scarfTail.position.set(-0.08, 0.43, 0.11)
  scarfTail.rotation.set(0.32, 0.15, -0.24)
  coat.add(scarfTail)

  // Sculpted head with brow, nose, beard & brimmed sou'wester cap
  const head = group(sailor, 0, 0.56, -0.02)
  oval(head, 0xd89062, 0, 0.01, -0.02, 0.122, 0.140, 0.130, 'cloth', 16, 12)
  // Brow ridge & nose
  oval(head, 0xc77e52, 0, 0.042, -0.132, 0.076, 0.024, 0.028, 'cloth', 10, 8)
  oval(head, 0xc97d54, 0, 0.008, -0.148, 0.024, 0.032, 0.032, 'cloth', 10, 8)
  // Stylized dark eyes under brow
  for (const s of [-1, 1]) {
    oval(head, 0x1c1722, s * 0.042, 0.026, -0.132, 0.016, 0.014, 0.014, 'cloth', 8, 6)
  }
  // Full sea-captain beard, mustache & back hair
  oval(head, 0x3b252f, 0, -0.068, -0.088, 0.104, 0.088, 0.085, 'cloth', 14, 10)
  oval(head, 0x3b252f, 0, -0.024, -0.132, 0.056, 0.024, 0.028, 'cloth', 10, 8)
  oval(head, 0x33202a, 0, 0.005, 0.045, 0.132, 0.128, 0.105, 'cloth', 14, 10)
  // Brimmed sou'wester / oilskin rain hat
  const brimProfile = [
    [0.055, 0.115],
    [0.070, 0.175],
    [0.052, 0.212],
    [0.040, 0.205],
    [0.052, 0.125]
  ]
  const brim = addPart(head, latheY(brimProfile, 22), 0xf0ab3c, 0, 0.02, 0.02, 'cloth')
  brim.rotation.x = -0.18
  brim.scale.set(0.95, 1, 1.14)
  oval(head, 0xe88622, 0, 0.112, 0.0, 0.138, 0.105, 0.145, 'cloth', 16, 12)
  addPart(head, new T.CylinderGeometry(0.144, 0.146, 0.032, 18), navy, 0, 0.075, 0, 'cloth')
  oval(head, cream, 0, 0.215, 0, 0.030, 0.028, 0.030, 'cloth', 10, 8)
  bakeTiered(head, 'cloth')

  // --- Analytical 2-Bone IK Right Tiller Arm (shoulder -> elbow -> wrist) ---
  const L1 = 0.29
  const L2 = 0.29
  const ikShoulder = new T.Vector3(0.16, 0.36, -0.02)
  const ikWrist = new T.Vector3()
  const ikDir = new T.Vector3()
  const ikPole = new T.Vector3(0.65, -0.76, -0.15)
  const ikBend = new T.Vector3()
  const ikElbow = new T.Vector3()
  const ikSeg = new T.Vector3()

  // Upper arm sleeve (length L1 along local +Y)
  const upperProfile = [
    [0.0, 0.068],
    [0.06, 0.076],
    [L1 * 0.55, 0.066],
    [L1, 0.058]
  ]
  const upperArm = new T.Mesh(
    latheY(upperProfile, 16),
    new T.MeshStandardMaterial({ color: sea, roughness: 0.78, metalness: 0.03 })
  )
  sailor.add(upperArm)

  // Forearm + elbow joint + wrist cuff + sculpted gloved hand (baked into 1 draw call!)
  const forearm = group(sailor)
  const foreProfile = [
    [0.0, 0.058],
    [L2 * 0.45, 0.055],
    [L2 - 0.065, 0.046],
    [L2 - 0.05, 0.048]
  ]
  addPart(forearm, latheY(foreProfile, 16), sea, 0, 0, 0, 'cloth')
  oval(forearm, 0x13595e, 0, 0, 0, 0.058, 0.058, 0.058, 'cloth', 10, 8)
  addPart(forearm, new T.CylinderGeometry(0.050, 0.052, 0.032, 12), navy, 0, L2 - 0.052, 0, 'cloth')
  oval(forearm, navy, 0, L2 - 0.008, 0, 0.056, 0.060, 0.058, 'cloth', 12, 8)
  oval(forearm, navy, 0.038, L2 - 0.018, -0.015, 0.026, 0.038, 0.024, 'cloth', 8, 6)
  bakeTiered(forearm, 'cloth')

  function solveArmIK() {
    ikWrist.set(tillerTipX, tillerTipY, tillerTipZ)
      .applyQuaternion(helm.quaternion)
      .add(helm.position)
      .sub(sailor.position)

    ikDir.subVectors(ikWrist, ikShoulder)
    const rawDist = ikDir.length()
    const dist = T.MathUtils.clamp(rawDist, Math.abs(L1 - L2) + 0.04, L1 + L2 - 0.004)
    if (rawDist > 1e-5) ikDir.multiplyScalar(1 / rawDist)
    else ikDir.set(0, 0, 1)

    const cosA = T.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1)
    const along = L1 * cosA
    const out = Math.sqrt(Math.max(0, L1 * L1 - along * along))

    ikBend.copy(ikPole).addScaledVector(ikDir, -ikPole.dot(ikDir))
    const bLen = ikBend.length()
    if (bLen > 1e-5) ikBend.multiplyScalar(1 / bLen)
    else ikBend.set(1, 0, 0)

    ikElbow.copy(ikShoulder).addScaledVector(ikDir, along).addScaledVector(ikBend, out)

    // Upper arm: shoulder -> elbow (fixed length L1, zero telescoping)
    upperArm.position.copy(ikShoulder)
    ikSeg.subVectors(ikElbow, ikShoulder).normalize()
    upperArm.quaternion.setFromUnitVectors(UP, ikSeg)

    // Forearm: elbow -> wrist
    forearm.position.copy(ikElbow)
    ikSeg.subVectors(ikWrist, ikElbow)
    const foreLen = ikSeg.length()
    if (foreLen > 1e-5) ikSeg.multiplyScalar(1 / foreLen)
    else ikSeg.set(0, 1, 0)
    forearm.quaternion.setFromUnitVectors(UP, ikSeg)
  }

  // Initialize pose immediately so resting pose is exact on frame 0
  solveArmIK()

  ship.userData.helmsman = {
    sailor,
    helm,
    coat,
    head,
    scarfTail,
    upperArm,
    forearm,
    elbowPos: ikElbow,
    wristPos: ikWrist
  }

  return (t, turn, swim) => {
    sailor.visible = !swim
    const angle = T.MathUtils.clamp(turn * 0.34, -0.38, 0.38)
    helm.rotation.y = swim ? 0 : angle
    if (swim) return
    head.rotation.y = -0.85 * angle + 0.09 * Math.sin(t * 0.73)
    head.rotation.z = -0.35 * ship.rotation.z
    coat.rotation.z = -0.26 * ship.rotation.z
    scarfTail.rotation.x = 0.32 + 0.18 * Math.sin(t * 4.4)
    scarfTail.rotation.z = -0.24 + 0.14 * Math.cos(t * 3.7)
    solveArmIK()
  }
}

function lampMist(light) {
  const range = light.distance
  const spread = Math.tan(light.angle)
  const shape = new T.CylinderGeometry(0.075 + spread * range, 0.075, range, 48)
  shape.translate(0, range / 2, 0).rotateX(-Math.PI / 2)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { range: { value: range }, spread: { value: spread } },
    vertexShader: `
      varying vec3 entry;
      varying vec3 eye;
      void main() {
        entry = position;
        eye = (inverse(modelViewMatrix) * vec4(0.,0.,0.,1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 entry;
      varying vec3 eye;
      uniform float range, spread;
      void main() {
        // Accumulate scattered light along the view ray, not the cone wall.
        vec3 ray = normalize(entry - eye);
        float haze = 0.;
        for (int i = 0; i < 18; i++) {
          vec3 p = entry + ray * ((float(i) + .5) * range / 18.);
          float z = -p.z;
          float radial = length(p.xy) / (.075 + max(z, 0.) * spread);
          float edge = 1. - smoothstep(.12, 1., radial);
          float falloff = smoothstep(0., .35, z) * (1. - smoothstep(range*.52, range, z));
          haze += edge * edge * falloff * exp(-.24 * z);
        }
        gl_FragColor = vec4(.48,.84,1.,1.-exp(-.09*haze));
      }`
  })
  const mist = new T.Mesh(shape, material)
  mist.position.copy(light.position)
  mist.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1),
    light.target.position.clone().sub(light.position).normalize())
  return mist
}

export function createSub(scene) {
  const root = group(scene)
  root.rotation.order = 'YXZ'
  const body = group(root)
  const contacts = [[root, -0.61, 0.32], [root, -0.24, 0.419], [root, 0.19, 0.4], [root, 0.59, 0.31], [root, 0.87, 0.221]]
  const pods = []
  const rotors = []
  const lamps = []
  const arms = []
  const iceColor = new T.Color(ice)

  // --- 1. Sculpted LatheGeometry Hydrodynamic Pressure Hull (open at bow z=-0.495) ---
  const hullProfile = [
    [-0.495, 0.298],
    [-0.44, 0.330],
    [-0.32, 0.356],
    [-0.14, 0.366],
    [0.06, 0.354],
    [0.26, 0.318],
    [0.46, 0.256],
    [0.64, 0.178],
    [0.78, 0.098],
    [0.86, 0.036],
    [0.89, 0.0]
  ]
  const hullMesh = addPart(body, latheZ(hullProfile, 36), enamel, 0, 0, 0, 'enamel')
  hullMesh.scale.set(1.0, 0.96, 1.0)

  // Chin ballast keel fairing + sonar transducer dome
  const keelProfile = [
    [-0.46, 0.04],
    [-0.36, 0.24],
    [-0.14, 0.30],
    [0.18, 0.29],
    [0.48, 0.21],
    [0.72, 0.08],
    [0.82, 0.01]
  ]
  const belly = addPart(body, latheZ(keelProfile, 24), navy, 0, -0.105, 0.04, 'enamel')
  belly.scale.set(1.05, 0.82, 1.0)
  // Forward sonar transducer dome under chin
  oval(body, 0x1b425c, 0, -0.31, -0.32, 0.105, 0.068, 0.135, 'enamel', 18, 12)
  const sonarRing = addPart(body, new T.TorusGeometry(0.098, 0.012, 8, 24), brass, 0, -0.285, -0.32, 'metal')
  sonarRing.rotation.x = Math.PI / 2

  // Circumferential brass/navy hull stiffener ribs + 12-bolt viewport bezel flange
  addPart(body, new T.TorusGeometry(0.310, 0.022, 12, 36), brass, 0, 0.005, -0.495, 'metal')
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const bolt = addPart(body, new T.CylinderGeometry(0.011, 0.011, 0.032, 6), 0xffe092,
      Math.cos(a) * 0.312, 0.005 + Math.sin(a) * 0.312, -0.506, 'metal')
    bolt.rotation.x = Math.PI / 2
  }
  addPart(body, new T.TorusGeometry(0.360, 0.016, 10, 36), navy, 0, 0.002, -0.18, 'metal')
  addPart(body, new T.TorusGeometry(0.320, 0.017, 10, 36), brass, 0, 0.002, 0.25, 'metal')

  // --- 2. Blended Dorsal Conning Sail, Escape Hatch & Whip Antenna ---
  const sailGeo = airfoilGeo(0.52, 0.22, 0.22, 0.06, 0.78, 2)
  sailGeo.rotateX(-Math.PI / 2)
  sailGeo.rotateY(-Math.PI / 2)
  addPart(body, sailGeo, enamel, 0, 0.24, -0.24, 'enamel')
  // Raised escape hatch coaming, cover, hinge knuckle & spoked brass handwheel
  strut(body, navy, [0, 0.38, -0.02], [0, 0.448, -0.02], 0.148, 0.96, 'metal', 22)
  strut(body, cream, [0, 0.445, -0.02], [0, 0.468, -0.02], 0.128, 0.92, 'enamel', 22)
  // Rear hinge knuckle & forward lock clasp
  addPart(body, new T.BoxGeometry(0.068, 0.032, 0.042), brass, 0, 0.452, 0.122, 'metal')
  addPart(body, new T.BoxGeometry(0.036, 0.028, 0.030), brass, 0, 0.452, -0.155, 'metal')
  // Spoked brass handwheel
  const wheel = addPart(body, new T.TorusGeometry(0.082, 0.013, 8, 24), brass, 0, 0.492, -0.02, 'metal')
  wheel.rotation.x = Math.PI / 2
  strut(body, copper, [0, 0.464, -0.02], [0, 0.502, -0.02], 0.022, 0.9, 'metal', 10)
  for (let i = 0; i < 3; i++) {
    const spoke = addPart(body, new T.BoxGeometry(0.160, 0.012, 0.014), brass, 0, 0.492, -0.02, 'metal')
    spoke.rotation.y = (Math.PI * i) / 3
  }
  // Dorsal whip antenna + glowing masthead strobe
  strut(body, slate, [0, 0.41, 0.19], [0, 0.45, 0.19], 0.022, 0.85, 'metal', 10)
  strut(body, brass, [0, 0.44, 0.19], [0, 0.84, 0.23], 0.011, 0.35, 'metal', 8)
  addUnlit(body, new T.SphereGeometry(0.024, 10, 8), 0xffcb5c, 0, 0.85, 0.23)

  // --- 3. Side Saddle Ballast Tanks & Guard Skids ---
  for (const side of [-1, 1]) {
    const x = side * 0.305
    const tankProfile = [
      [-0.22, 0.0],
      [-0.19, 0.072],
      [-0.14, 0.095],
      [0.20, 0.095],
      [0.26, 0.070],
      [0.29, 0.0]
    ]
    addPart(body, latheZ(tankProfile, 18), cream, x, -0.02, 0.04, 'enamel')
    for (const z of [-0.14, 0.21]) {
      addPart(body, new T.TorusGeometry(0.096, 0.014, 8, 20), copper, x, -0.02, z, 'metal')
      strut(body, navy, [side * 0.20, -0.17, z], [side * 0.22, -0.35, z], 0.022, 1, 'metal', 10)
    }
    // Landing guard skids
    strut(body, brass, [side * 0.22, -0.35, -0.44], [side * 0.22, -0.35, 0.46], 0.021, 1, 'metal', 10)
    strut(body, brass, [side * 0.22, -0.35, -0.44], [side * 0.19, -0.25, -0.55], 0.021, 0.9, 'metal', 10)
    // Port (red) & Starboard (cyan) nav lights on hull shoulder fairings
    addPart(body, new T.CylinderGeometry(0.028, 0.034, 0.04, 10), slate, side * 0.33, 0.13, 0.20, 'metal')
    addUnlit(body, new T.SphereGeometry(0.028, 10, 8), side === 1 ? ice : 0xff5538, side * 0.33, 0.16, 0.20)
  }

  // --- 4. Sculpted Dorsal & Ventral Vertical Stabilizers ---
  const dorsalFin = airfoilGeo(0.32, 0.048, 0.28, 0.12, 0.56, 2)
  dorsalFin.rotateX(-Math.PI / 2)
  dorsalFin.rotateY(-Math.PI / 2)
  addPart(body, dorsalFin, enamel, 0, 0.14, 0.54, 'enamel')

  const ventralFin = airfoilGeo(0.28, 0.042, 0.20, 0.10, 0.54, 2)
  ventralFin.rotateX(Math.PI / 2)
  ventralFin.rotateY(-Math.PI / 2)
  addPart(body, ventralFin, navy, 0, -0.12, 0.56, 'enamel')

  // --- 5. Illuminated Interior Cockpit (visible inside transparent bow dome) ---
  // Concave interior pressure bulkhead sealing off rear hull behind pilot (normals face forward -Z)
  const bulkheadProfile = [
    [-0.36, 0.0],
    [-0.38, 0.14],
    [-0.43, 0.24],
    [-0.495, 0.298]
  ]
  addPart(body, latheZ(bulkheadProfile, 28), 0x162b42, 0, 0.005, 0, 'neoprene')
  // Bucket seat + amber headrest bolster
  addPart(body, new T.BoxGeometry(0.22, 0.22, 0.045), 0x1b2f45, 0, -0.02, -0.46, 'neoprene')
  addPart(body, new T.BoxGeometry(0.23, 0.055, 0.18), 0x1b2f45, 0, -0.135, -0.53, 'neoprene')
  oval(body, 0xe89030, 0, 0.115, -0.48, 0.072, 0.050, 0.036, 'neoprene', 12, 8)
  // Stylized pilot inside cockpit (shoulders, flight suit, helmet + visor)
  oval(body, 0x186168, 0, -0.02, -0.535, 0.125, 0.105, 0.075, 'neoprene', 14, 10)
  addPart(body, new T.TorusGeometry(0.062, 0.012, 8, 18), brass, 0, 0.055, -0.545, 'metal').rotation.x = Math.PI / 2
  oval(body, 0xf5dcb0, 0, 0.105, -0.555, 0.078, 0.082, 0.084, 'enamel', 14, 10)
  oval(body, 0x13273a, 0, 0.108, -0.618, 0.064, 0.038, 0.032, 'enamel', 12, 8)
  // Curved forward instrument console + glare-shield + twin control joysticks
  // Console occupies z in [-0.710, -0.620], y in [-0.1595, -0.0645] cleanly inside bow dome
  addPart(body, new T.BoxGeometry(0.24, 0.095, 0.09), slate, 0, -0.112, -0.665, 'metal')
  addPart(body, new T.BoxGeometry(0.25, 0.014, 0.10), navy, 0, -0.060, -0.665, 'metal')
  for (const s of [-1, 1]) {
    strut(body, brass, [s * 0.088, -0.115, -0.605], [s * 0.082, -0.038, -0.595], 0.010, 0.85, 'metal', 8)
    oval(body, enamel, s * 0.082, -0.035, -0.595, 0.015, 0.019, 0.015, 'enamel', 8, 6)
  }
  // Glowing cockpit radar screen & gauge dials flush on pilot-facing panel (z > -0.620, below glare-shield)
  addUnlit(body, new T.CircleGeometry(0.032, 18), 0x5ef8ff, 0, -0.112, -0.618)
  addUnlit(body, new T.RingGeometry(0.016, 0.021, 16), 0xdcffff, 0, -0.112, -0.616)
  addUnlit(body, new T.CircleGeometry(0.017, 12), 0xffb848, -0.078, -0.112, -0.618)
  addUnlit(body, new T.CircleGeometry(0.017, 12), 0x52f2d6, 0.078, -0.112, -0.618)

  // Subtle warm cabin fill light so interior cockpit reads clearly in Ch.V abyss
  const cabinLight = new T.PointLight(0xffd296, 1.4, 1.75)
  cabinLight.position.set(0, 0.14, -0.64)
  body.add(cabinLight)

  // --- 6. Bow Main Spotlight Housing + Dual Flanking Forward Work-Lights ---
  strut(body, brass, [0, -0.175, -0.60], [0, -0.22, -0.845], 0.064, 1.16, 'metal', 16)
  const lens = addUnlit(body, new T.SphereGeometry(0.064, 14, 10), ice, 0, -0.22, -0.855, true)
  for (const s of [-1, 1]) {
    strut(body, brass, [s * 0.19, -0.17, -0.58], [s * 0.21, -0.18, -0.69], 0.032, 1.05, 'metal', 12)
    addUnlit(body, new T.SphereGeometry(0.028, 10, 8), 0xc8ffff, s * 0.21, -0.18, -0.695)
  }

  // Bake static body opaque tiers + static unlit indicators
  bakeTiered(body, 'enamel')
  bakeUnlit(body)

  // --- 7. Transparent Hemispherical Fresnel Acrylic Bow Dome (child of body!) ---
  // Kept inside `body` so `sub.children.find(m => m.material?.isShaderMaterial)` ALWAYS finds `mist`!
  const domeGeo = new T.SphereGeometry(0.304, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.54)
  domeGeo.rotateX(-Math.PI / 2)
  const domeMat = createFresnelGlassMaterial({
    tint: 0x7ef2ff,
    rim: 0xe6ffff,
    opacity: 0.11,
    rimOpacity: 0.78,
    power: 2.5
  })
  const dome = new T.Mesh(domeGeo, domeMat)
  dome.position.set(0, 0.005, -0.495)
  dome.scale.set(1.0, 0.96, 1.15)
  dome.userData.isDome = true
  body.add(dome)

  // --- 8. Twin Gimbaled Hollow Kort Nozzle Thruster Pods & Pitched 5-Blade Propellers ---
  const kortProfile = [
    [0.05, 0.146],
    [0.10, 0.152],
    [0.21, 0.144],
    [0.29, 0.128],
    [0.29, 0.112],
    [0.21, 0.118],
    [0.10, 0.125],
    [0.05, 0.134],
    [0.05, 0.146]
  ]
  const spinnerProfile = [
    [-0.04, 0.028],
    [0.0, 0.034],
    [0.045, 0.020],
    [0.072, 0.0]
  ]
  for (const side of [-1, 1]) {
    const x = side * 0.352
    const pod = group(root, x, 0, 0.43)
    // Mounting pylon + streamlined motor nacelle
    strut(pod, slate, [-side * 0.15, 0, -0.02], [0, 0, -0.02], 0.036, 0.85, 'metal', 10)
    const nacelleProfile = [
      [-0.24, 0.0],
      [-0.20, 0.068],
      [-0.08, 0.105],
      [0.05, 0.086],
      [0.16, 0.048],
      [0.20, 0.032]
    ]
    addPart(pod, latheZ(nacelleProfile, 18), enamel, 0, 0, 0, 'metal')
    // Hollow open-ended Kort nozzle shroud + brass aft lip
    addPart(pod, latheZ(kortProfile, 28), navy, 0, 0, 0, 'metal')
    addPart(pod, new T.TorusGeometry(0.122, 0.013, 8, 28), brass, 0, 0, 0.285, 'metal')
    // 3 internal stator vanes bracing the motor hub to the hollow nozzle wall
    for (let v = 0; v < 3; v++) {
      const ang = (v / 3) * Math.PI * 2 + Math.PI / 6
      strut(pod, brass,
        [Math.cos(ang) * 0.038, Math.sin(ang) * 0.038, 0.12],
        [Math.cos(ang) * 0.120, Math.sin(ang) * 0.120, 0.12],
        0.011, 1, 'metal', 6)
    }
    bakeTiered(pod, 'metal')
    pods.push(pod)

    // Pitched 5-blade hydrofoil propeller rotor inside the hollow Kort nozzle
    const rotor = group(pod, 0, 0, 0.21)
    addPart(rotor, latheZ(spinnerProfile, 14), brass, 0, 0, 0, 'metal')
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5
      const bladeGeo = airfoilGeo(0.044, 0.009, 0.082, 0.006, 0.76, 1)
      bladeGeo.translate(-0.022, 0, 0.024)
      bladeGeo.rotateX(-Math.PI / 2)
      bladeGeo.rotateY(side * 0.48) // pitched hydrofoil twist around radial axis
      const bladeMesh = addPart(rotor, bladeGeo, 0x76cede, 0, 0, 0, 'metal')
      bladeMesh.rotation.z = a
    }
    bakeTiered(rotor, 'metal')
    rotors.push(rotor)

    const beacon = addUnlit(pod, new T.TorusGeometry(0.106, 0.008, 8, 28), ice, 0, 0, 0.292, true)
    lamps.push(beacon)
    contacts.push([rotor, -0.21, 0.186], [rotor, 0, 0.159])
  }

  // --- 9. Hinged Articulating Rudder ---
  const rudderPivot = group(root, 0, 0.02, 0.84)
  const rudderBlade = airfoilGeo(0.22, 0.038, 0.48, 0.02, 0.88, 2)
  rudderBlade.translate(0, 0, -0.24)
  rudderBlade.rotateX(-Math.PI / 2)
  rudderBlade.rotateY(-Math.PI / 2)
  addPart(rudderPivot, rudderBlade, enamel, 0, 0, 0, 'enamel')
  for (const hy of [-0.14, 0.14]) {
    strut(rudderPivot, brass, [0, hy - 0.02, 0], [0, hy + 0.02, 0], 0.020, 1, 'enamel', 10)
  }
  bakeTiered(rudderPivot, 'enamel')

  // --- 10. Twin Articulating Airfoil Dive Hydroplanes ---
  const hydroplanes = group(root, 0, -0.02, 0.58)
  for (const side of [-1, 1]) {
    const wGeo = airfoilGeo(0.17, 0.028, 0.24, 0.035, 0.62, 2)
    if (side < 0) {
      wGeo.rotateY(-Math.PI / 2)
    } else {
      wGeo.rotateY(Math.PI / 2)
      wGeo.rotateX(Math.PI)
    }
    addPart(hydroplanes, wGeo, enamel, side * 0.15, 0, -0.05, 'enamel')
  }
  bakeTiered(hydroplanes, 'enamel')

  // --- 11. Twin Articulated Robotic Manipulator Arms ---
  for (const side of [-1, 1]) {
    const arm = group(root, side * 0.155, -0.245, -0.46)
    // Shoulder turret
    oval(arm, slate, 0, 0, 0, 0.036, 0.034, 0.036, 'metal', 10, 8)
    // Upper boom angled forward-downward
    strut(arm, brass, [0, 0, 0], [side * 0.045, -0.045, -0.145], 0.017, 0.88, 'metal', 10)
    // Elbow hinge knuckle
    oval(arm, slate, side * 0.045, -0.045, -0.145, 0.024, 0.024, 0.024, 'metal', 10, 8)
    // Forearm boom angling inward toward front work zone
    strut(arm, brass, [side * 0.045, -0.045, -0.145], [side * 0.018, -0.022, -0.275], 0.014, 0.86, 'metal', 10)
    // Wrist collar & twin pincer jaws
    oval(arm, slate, side * 0.018, -0.022, -0.275, 0.020, 0.018, 0.020, 'metal', 8, 6)
    strut(arm, 0xdce6ee, [side * 0.018, -0.012, -0.282], [side * 0.012, 0.008, -0.335], 0.008, 0.65, 'metal', 6)
    strut(arm, 0xdce6ee, [side * 0.018, -0.032, -0.282], [side * 0.012, -0.050, -0.335], 0.008, 0.65, 'metal', 6)
    bakeTiered(arm, 'metal')
    arms.push(arm)
  }

  // --- 12. Spotlight, Scattering Mist (ONLY direct ShaderMaterial child of root!) & Stern Work Light ---
  const light = new T.SpotLight(0xb8f6ff, 24, 9, 0.47, 0.68, 1.8)
  light.position.set(0, -0.22, -0.915)
  light.target.position.set(0, -1.19, -6.5)
  const mist = lampMist(light)
  mist.userData.lampMist = true
  root.add(light, light.target, mist)
  root.userData.lamp = light
  root.userData.setLamp = on => {
    light.visible = mist.visible = Boolean(on)
    lens.material.color.setHex(on ? ice : navy)
  }

  // Short-range work light picks out the hatch and propellers in deep water.
  const stern = new T.PointLight(0xffcb89, 1.65, 1.85)
  stern.position.set(0, 0.87, 0.95)
  root.add(stern)

  root.userData.contacts = contacts
  root.userData.body = body
  root.userData.dome = dome
  root.userData.pods = pods
  root.userData.rotors = rotors
  root.userData.rudder = rudderPivot
  root.userData.hydroplanes = hydroplanes
  root.userData.arms = arms

  let phaseL = 0
  let phaseR = 0
  let swayT = 0
  let smoothTurn = 0
  let smoothPitch = 0

  root.userData.animate = (dt, speed, turn = 0, pitch = 0) => {
    const thrust = Math.min(1, Math.max(0, speed / 4.8))
    const blend = 1 - Math.exp(-Math.max(0.001, dt) * 14)
    smoothTurn += (T.MathUtils.clamp(turn, -1.5, 1.5) - smoothTurn) * blend
    smoothPitch += (T.MathUtils.clamp(pitch, -1.2, 1.2) - smoothPitch) * blend

    // Differential propeller RPM on turn
    const baseRate = 1.8 + thrust * 20
    const diff = smoothTurn * 0.42
    phaseL += dt * baseRate * (1 + diff)
    phaseR += dt * baseRate * (1 - diff)
    rotors[0].rotation.z = phaseL
    rotors[1].rotation.z = -phaseR

    // Pitch-gimbal thruster pods (±0.24 rad)
    const gimbal = T.MathUtils.clamp(smoothPitch * 0.36, -0.24, 0.24)
    pods[0].rotation.x = gimbal
    pods[1].rotation.x = gimbal

    // Hinged rudder (±0.42 rad; +turn deflects trailing edge starboard +X)
    // & stern dive hydroplanes (±0.38 rad; +pitch lifts trailing edge +Y to pitch nose up)
    rudderPivot.rotation.y = T.MathUtils.clamp(smoothTurn * 0.48, -0.42, 0.42)
    hydroplanes.rotation.x = T.MathUtils.clamp(-smoothPitch * 0.54, -0.38, 0.38)

    // Gentle robotic manipulator arm hydro-sway
    swayT += dt
    arms[0].rotation.x = Math.sin(swayT * 1.45) * 0.055 - gimbal * 0.22
    arms[1].rotation.x = Math.sin(swayT * 1.45 + 1.15) * 0.055 - gimbal * 0.22

    for (let i = 0; i < lamps.length; i++) {
      lamps[i].material.color.copy(iceColor).multiplyScalar(0.41 + thrust * 0.59)
    }
    const avgPhase = 0.5 * (phaseL + phaseR)
    root.userData.kickPhase = avgPhase
    return avgPhase
  }

  return root
}
