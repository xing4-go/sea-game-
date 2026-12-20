import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { group, mesh } from './world.js'

const navy = 0x14273e, brass = 0xf2b246, enamel = 0xfa8825, cream = 0xffedd2
const sea = 0x13666b, copper = 0x914c28, ice = 0x8fffee
const axis = new T.Vector3(0, 1, 0)

function oval(parent, color, x, y, z, rx, ry, rz) {
  const part = mesh(parent, new T.SphereGeometry(1, 24, 16), color, x, y, z)
  part.scale.set(rx, ry, rz)
  part.material.flatShading = false
  return part
}

function strut(parent, color, a, b, radius, taper = 1) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b)
  const piece = mesh(parent, new T.CylinderGeometry(radius * taper, radius, start.distanceTo(end), 16), color)
  piece.position.lerpVectors(start, end, .5)
  piece.quaternion.setFromUnitVectors(axis, end.sub(start).normalize())
  return piece
}

// Only static, opaque direct children are baked. Keep lit indicators and moving joints independent.
function bake(frame) {
  const pieces = []
  for (const part of [...frame.children]) {
    if (!part.isMesh || !part.material.isMeshStandardMaterial) continue
    part.updateMatrix()
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    geometry.applyMatrix4(part.matrix)
    geometry.deleteAttribute('uv')
    const rgb = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) part.material.color.toArray(rgb, i)
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    pieces.push(geometry)
    frame.remove(part)
    part.geometry.dispose()
    part.material.dispose()
  }
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .52, metalness: .12 })
  frame.add(new T.Mesh(mergeGeometries(pieces), material))
}

export function fitBoat(ship) {
  const helm = group(ship, 0, 0, 1.99)
  strut(helm, copper, [0, -.55, 0], [0, 1.1, 0], .045)
  for (const y of [.14, .58, 1.05]) {
    strut(helm, brass, [0, y, 0], [0, y + .065, 0], .069)
  }
  const blade = new T.Shape()
  blade.moveTo(0, .28)
  blade.lineTo(.22, .19)
  blade.bezierCurveTo(.29, -.17, .51, -.8, .06, -.76)
  blade.lineTo(0, -.7)
  blade.closePath()
  const rudder = mesh(helm, new T.ExtrudeGeometry(blade, {
    depth: .046, bevelThickness: .012, bevelSize: .012, bevelSegments: 2
  }), 0x853c2a, .023)
  rudder.rotation.y = -Math.PI / 2
  strut(helm, copper, [0, 1.08, 0], [.23, 1.19, -.68], .041, .75)
  strut(helm, brass, [.18, 1.17, -.54], [.24, 1.19, -.71], .044)
  bake(helm)

  const sailor = group(ship, -.105, .83, 1.22)
  const coat = group(sailor)
  oval(coat, sea, 0, .2, 0, .202, .29, .148)
  oval(coat, navy, 0, .041, 0, .2, .073, .146)
  oval(coat, 0xce3f27, 0, .434, 0, .177, .08, .153)
  oval(coat, 0xe95124, -.088, .346, .133, .053, .17, .027).rotation.z = -.32
  for (const sign of [-1, 1]) {
    const x = sign * .107
    strut(coat, navy, [x, .056, 0], [x, .089, -.323], .086)
    strut(coat, navy, [x, .09, -.32], [x, -.045, -.56], .072)
    oval(coat, 0x422530, x, -.046, -.593, .078, .062, .12)
    strut(coat, brass, [sign * .107, .08, .115], [sign * .093, .398, .102], .023)
  }
  strut(coat, sea, [-.16, .34, 0], [-.3, .18, -.08], .077)
  strut(coat, sea, [-.3, .18, -.08], [-.199, .124, -.25], .067)
  oval(coat, 0xbd7152, -.19, .119, -.264, .053, .053, .072)
  bake(coat)

  const head = group(sailor, 0, .556, -.03)
  oval(head, 0xd58b5e, 0, 0, -.03, .133, .145, .14)
  oval(head, 0x372535, 0, 0, .034, .145, .143, .119)
  oval(head, brass, 0, .093, 0, .154, .122, .16)
  oval(head, enamel, 0, .068, 0, .171, .042, .174)
  oval(head, cream, 0, .217, 0, .036, .036, .036)
  bake(head)

  // The grip follows the real tip of the tiller in ship coordinates.
  const shoulder = new T.Vector3(.051, 1.176, 1.22)
  const wrist = new T.Vector3()
  const sleeve = mesh(sailor, new T.CylinderGeometry(.056, .082, 1, 16), sea)
  const glove = oval(sailor, navy, 0, 0, 0, .065, .059, .074)
  return (t, turn, swim) => {
    sailor.visible = !swim
    const angle = T.MathUtils.clamp(turn * .34, -.38, .38)
    helm.rotation.y = swim ? 0 : angle
    if (swim) return
    head.rotation.y = -.9 * angle + .09 * Math.sin(t * .73)
    head.rotation.z = -.35 * ship.rotation.z
    coat.rotation.z = -.28 * ship.rotation.z
    wrist.set(.23, 1.19, -.68).applyQuaternion(helm.quaternion).add(helm.position)
    glove.position.copy(wrist).sub(sailor.position)
    sleeve.position.lerpVectors(shoulder, wrist, .5).sub(sailor.position)
    sleeve.scale.y = wrist.distanceTo(shoulder)
    sleeve.quaternion.setFromUnitVectors(axis, wrist.sub(shoulder).normalize())
  }
}

function lampMist(light) {
  const range = light.distance
  const spread = Math.tan(light.angle)
  const shape = new T.CylinderGeometry(.075 + spread * range, .075, range, 48)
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
  const contacts = [[root, -.61, .32], [root, -.24, .419], [root, .19, .4], [root, .59, .31], [root, .87, .221]]
  const rotors = []
  const lamps = []
  const iceColor = new T.Color(ice)
  oval(body, enamel, 0, 0, -.02, .353, .338, .861)
  oval(body, navy, 0, -.064, .212, .336, .263, .704)
  oval(body, 0x195878, 0, .074, -.55, .309, .298, .406)
  oval(body, 0x7ee5eb, -.116, .294, -.611, .087, .034, .192).rotation.z = .48
  for (const z of [-.4, -.34, .31]) {
    mesh(body, new T.TorusGeometry(.319, .018, 10, 42), z === -.34 ? navy : brass, 0, .014, z)
  }
  // A raised rear escape hatch, paired ballast bottles, guard runners and tail fin.
  strut(body, navy, [0, .28, -.028], [0, .356, -.028], .157)
  strut(body, cream, [0, .35, -.028], [0, .369, -.028], .132)
  mesh(body, new T.TorusGeometry(.078, .014, 8, 24), copper, 0, .389, -.028).rotation.x = Math.PI / 2
  for (let i = 0; i < 3; i++) {
    mesh(body, new T.BoxGeometry(.154, .012, .013), copper, 0, .39, -.028).rotation.y = Math.PI * i / 3
  }
  oval(body, enamel, 0, .177, .666, .028, .195, .234).rotation.x = -.42
  oval(body, cream, 0, .294, .647, .031, .026, .146)
  for (const side of [-1, 1]) {
    const x = side * .352
    oval(body, cream, x * .87, .047, .046, .105, .114, .5)
    for (const z of [-.225, .206]) {
      strut(body, navy, [x * .55, -.147, z], [x * .6, -.337, z], .024)
      mesh(body, new T.TorusGeometry(.103, .018, 8, 24), copper, x * .87, .047, z)
    }
    strut(body, brass, [x * .6, -.334, -.407], [x * .6, -.334, .52], .023)
    strut(body, brass, [x * .6, -.334, -.407], [x * .54, -.248, -.514], .023)
    oval(body, enamel, x, .004, .39, .151, .143, .291)
    strut(body, navy, [x, 0, .493], [x, 0, .696], .144)
    mesh(body, new T.TorusGeometry(.135, .019, 10, 32), brass, x, 0, .696)
    const rotor = group(root, x, 0, .704)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4
      oval(rotor, 0x76cede, Math.cos(a) * .065, Math.sin(a) * .065, 0, .055, .019, .013).rotation.z = a + .36
    }
    oval(rotor, brass, 0, 0, .014, .035, .035, .03)
    bake(rotor)
    rotors.push(rotor)
    const beacon = mesh(body, new T.TorusGeometry(.106, .008, 8, 32), ice, x, 0, .717, false)
    lamps.push(beacon)
    mesh(body, new T.SphereGeometry(.036, 12, 8), side === 1 ? ice : 0xff5b3b, x, .142, .392, false)
    contacts.push([rotor, -.21, .186], [rotor, 0, .159])
  }
  strut(body, brass, [0, -.155, -.62], [0, -.213, -.854], .066, 1.22)
  const lens = mesh(body, new T.SphereGeometry(.066, 16, 12), ice, 0, -.215, -.855, false)
  const light = new T.SpotLight(0xb8f6ff, 24, 9, .47, .68, 1.8)
  light.position.set(0, -.22, -.915)
  light.target.position.set(0, -1.19, -6.5)
  const mist = lampMist(light)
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
  bake(body)
  root.userData.contacts = contacts
  let phase = 0
  root.userData.animate = (dt, speed) => {
    const thrust = Math.min(1, Math.max(0, speed / 4.8))
    phase += dt * (1.8 + thrust * 20)
    rotors[0].rotation.z = phase
    rotors[1].rotation.z = -phase
    for (const lamp of lamps) lamp.material.color.copy(iceColor).multiplyScalar(.41 + thrust * .59)
    root.userData.kickPhase = phase
    return phase
  }
  return root
}
