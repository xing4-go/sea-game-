import { avoidDiver, displaceDiver } from './encounters.js'
import { discover } from './animals.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { group, mesh, glow } from './world.js'
import { seeded } from './rng.js'

const { sin, cos, PI } = Math
const scratchWorldPos = new T.Vector3()
const scratchColor = new T.Color()

function shafts(parent, rng) {
  const rays = group(parent)
  const beam = new T.PlaneGeometry(1, 1)
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `varying vec2 st;
     void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;
     void main(){
      float x=st.x-.5;
      float alpha=exp(-x*x*32.)*sin(3.14159*st.y)*st.y;
      gl_FragColor=vec4(.24,.72,.83,alpha*.22);
     }`
  })
  for (let i = 0; i < 25; i++) {
    const shaft = new T.Mesh(beam, material)
    shaft.position.set((i % 5 - 2) * 6 + rng() * 3, 0.5, -12 - rng() * 23)
    shaft.scale.x = 0.65 + rng() * 4
    rays.add(shaft)
  }
  return (t, zone) => {
    rays.visible = zone.terrain !== 'canyon'
    if (!rays.visible) return
    const children = rays.children
    for (let i = 0; i < children.length; i++) {
      const shaft = children[i]
      shaft.scale.y = zone.depth + 3
      shaft.position.y = shaft.scale.y * 0.5
      shaft.rotation.z = 0.29 + sin(t * 0.36 + i) * 0.036
    }
  }
}

const vector = (...p) => new T.Vector3(...p)
function thread(points, radius) {
  return new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length * 2, radius, 5, false)
}

function manta(parent, rng) {
  const body = group(parent)
  const profile = [[0, 0, 1.9, 0.56], [0.1, 0, 2.75, 0.51], [0.2, 0, 3.25, 0.24]]
  for (const s of [-1, 1]) profile.push([s * 0.5, 0, -1.32, 0.48])
  const wing = new T.PlaneGeometry(2, 1, 50, 18)
  const pos = wing.attributes.position, colors = []
  const c = new T.Color(), cSpot = new T.Color(0x90dcec)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), edge = Math.abs(x), v = pos.getY(i) + 0.5
    const span = 1 - edge ** 1.3
    pos.setXYZ(i, x * 3.35, 0, 0.84 * edge + (v - 0.47) * span * 2.65)
    const mark = Math.abs(v - 0.22 - edge * 0.23) < 0.055 && edge < 0.61 && edge > 0.13
    c.setHex(mark ? 0xd1fff7 : edge > 0.91 ? 0x5ca5bb : 0x102846)
    if (rng() < 0.09) c.lerp(cSpot, 0.48)
    colors.push(c.r, c.g, c.b)
  }
  wing.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const sheet = mesh(body, wing, 0xffffff)
  sheet.material.vertexColors = true
  sheet.material.side = T.DoubleSide
  sheet.material.flatShading = false
  const chest = mesh(body, new T.SphereGeometry(1, 24, 14), 0x183454)
  chest.scale.set(0.57, 0.24, 1.34)
  for (const sign of [-1, 1]) {
    mesh(body, thread([vector(sign * 0.41, 0, -0.78), vector(sign * 0.54, 0.06, -1.21), vector(sign * 0.49, 0.18, -1.63)], 0.105), 0x427785)
    mesh(body, new T.SphereGeometry(0.071), 0xb2f7ea, sign * 0.52, 0.12, -1.05, false)
  }
  mesh(body, thread([vector(0, 0, 1), vector(0, -0.1, 2), vector(0.2, 0, 3.35)], 0.032), 0x183454)
  const samples = []
  for (let row = 0; row <= 18; row += 6) {
    for (let col = 0; col <= 50; col += 5) {
      const index = row * 51 + col
      const ball = [pos.getX(index), 0, pos.getZ(index), 0.64]
      profile.push(ball)
      samples.push({ index, ball })
    }
  }
  return (t, i, zone, player) => {
    body.visible = i < zone.rays
    if (!body.visible) return
    const a = t * 0.23 + i * 2.48
    body.position.set(7 * sin(a), zone.depth * (0.52 - 0.06 * i) + 2 + sin(a * 2), -24 + 5 * cos(a))
    if (body.getWorldPosition(scratchWorldPos).distanceTo(player) < 13) discover('蝠鲼')
    body.rotation.y = Math.atan2(-7 * cos(a), 5 * sin(a))
    body.rotation.z = -0.19 * sin(a)
    body.scale.setScalar(i === 0 ? 1 : 0.68)
    for (let j = 0; j < pos.count; j++) {
      const r = Math.abs(pos.getX(j)) / 3.35
      pos.setY(j, 0.94 * r ** 1.64 * sin(t * 2.1 - r * 1.8 + i - pos.getZ(j) * 0.49) + 0.1 * (1 - r))
    }
    pos.needsUpdate = true
    wing.computeVertexNormals()
    for (const { index, ball } of samples) ball[1] = pos.getY(index)
    displaceDiver(body, profile, parent, 4.1, 0.78)
  }
}

function jellyfish(parent, rng) {
  const bell = new T.SphereGeometry(1, 44, 22, 0, 2 * PI, 0, PI * 0.55)
  const p = bell.attributes.position
  const colors = []
  const cA = new T.Color(), cB = new T.Color(0xffef9c)
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i)
    const rim = sin(20 * a) * 0.045 * (1 - y) ** 4
    p.setY(i, y * 0.78 + rim)
    cA.setHex(0xff8722).lerp(cB, Math.max(0, cos(16 * a)) ** 6 * 0.65 + Math.max(0, 0.2 - y))
    colors.push(cA.r, cA.g, cA.b)
  }
  bell.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const strands = []
  function randomLength(index) { return 1.32 * (1 + sin(index * 17)) * 0.5 }
  for (let j = 0; j < 24; j++) {
    const a = j * PI / 12
    const path = []
    for (let k = 0; k <= 14; k++) {
      const u = k / 14, r = (j % 3 ? 0.84 : 0.38) * (1 - 0.46 * u) + 0.07 * sin(u * 13 + j)
      path.push(vector(r * sin(a) + u * 0.24 * sin(u * 9 + j), -0.05 - u * (1.7 + randomLength(j)), r * cos(a) + 0.13 * sin(u * 8)))
    }
    strands.push(thread(path, j % 3 ? 0.012 : 0.055))
  }
  const tentacles = mergeGeometries(strands)
  const pulse = { value: 0 }
  const fiber = new T.MeshBasicMaterial({ color: 0xffba51, transparent: true, opacity: 0.73, depthWrite: false })
  fiber.onBeforeCompile = shader => {
    shader.uniforms.pulse = pulse
    shader.vertexShader = 'uniform float pulse;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      'vec3 transformed=position; transformed.xz+=position.y*.13*vec2(sin(pulse+position.y*1.6+position.z),cos(pulse*.75+position.y));')
  }
  const amber = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.76, side: T.DoubleSide, depthWrite: false })
  const profile = [[0, 0, 0, 1.16], [0, -1.1, 0, 1.15], [0, -2.35, 0, 1.2]]
  const bodies = Array.from({ length: 24 }, (_, i) => {
    const g = group(parent)
    const cap = new T.Mesh(bell, amber)
    g.add(cap, new T.Mesh(tentacles, fiber))
    glow(g, 0, 0.15, 0, 4.5, 0xff9321)
    const heart = mesh(g, new T.SphereGeometry(0.52, 16, 10), 0xffcb59, 0, 0.1, 0, false)
    heart.scale.y = 0.53
    g.scale.setScalar(i < 2 ? 0.35 : 0.16 + rng() * 0.18)
    return { g, cap }
  })
  return (t, zone, player) => {
    pulse.value = t * 1.5
    for (let i = 0; i < bodies.length; i++) {
      const { g, cap } = bodies[i]
      g.visible = i < zone.jellies
      if (!g.visible) continue
      const a = t * 0.32 + i * 3.7, breathe = sin(t * 2.34 + i * 4)
      const x = (i % 2 ? 1 : -1) * (i < 2 ? 3.45 : 2 + ((i * 3.71) % 8))
      g.position.set(x + 0.82 * sin(a), i < 2 ? zone.depth * 0.49 + sin(a) + i * 1.7 : 3 + (i * 7.21) % (zone.depth - 2) + sin(a), i < 2 ? -20 - 3 * i : -16 - i * 0.84 + 2 * cos(a))
      if (g.getWorldPosition(scratchWorldPos).distanceTo(player) < 9) discover('太平洋黄金水母')
      g.rotation.z = 0.19 * sin(a)
      avoidDiver(g, profile, 1.3)
      cap.scale.set(1 + 0.11 * breathe, 1 - 0.13 * breathe, 1 + 0.11 * breathe)
    }
  }
}

function coral(parent, rng) {
  const pieces = []
  function bud(start, direction, length, radius, level) {
    const end = start.clone().addScaledVector(direction, length)
    const stem = new T.CylinderGeometry(radius * 0.66, radius, length, 6)
    stem.applyQuaternion(new T.Quaternion().setFromUnitVectors(vector(0, 1, 0), direction))
    stem.translate(...start.clone().lerp(end, 0.5).toArray())
    pieces.push(stem.toNonIndexed())
    if (!level) {
      pieces.push(new T.IcosahedronGeometry(radius * 0.88, 0).translate(...end.toArray()))
      return
    }
    for (const side of [-1, 1]) {
      const axis = direction.clone().add(vector(side * (0.39 + rng() * 0.52), 0.19, rng() - 0.5)).normalize()
      bud(end, axis, length * 0.77, radius * 0.73, level - 1)
    }
  }
  for (let i = -1; i <= 1; i++) bud(vector(0, 0, 0), vector(0.64 * i, 1, i * 0.23).normalize(), 0.59, 0.122, 4)
  const shape = mergeGeometries(pieces)
  const values = []
  for (let i = 0; i < shape.attributes.position.count; i++) {
    const y = shape.attributes.position.getY(i)
    values.push(0.43 + 0.61 * y, 0.25 + 0.59 * y, 0.38 + 0.66 * y)
  }
  shape.setAttribute('color', new T.Float32BufferAttribute(values, 3))
  const colony = new T.InstancedMesh(shape, new T.MeshStandardMaterial({ vertexColors: true }), 132)
  parent.add(colony)
  const obj = new T.Object3D()
  for (let i = 0; i < 132; i++) {
    const x = (i % 2 ? 1 : -1) * (i < 18 ? 3.1 + rng() * 3 : 6 + rng() * 27)
    obj.position.set(x, 0, i < 18 ? -13 - i * 0.82 : -44 + rng() * 62)
    obj.rotation.y = rng() * PI
    obj.scale.setScalar(0.5 + rng() * 1.4)
    obj.updateMatrix()
    colony.setMatrixAt(i, obj.matrix)
  }
  let current
  return zone => {
    if (zone === current) return
    current = zone
    colony.count = zone.colonies
    for (let i = 0; i < colony.count; i++) {
      scratchColor.setHex(zone.coral[i % 3])
      colony.setColorAt(i, scratchColor)
    }
    if (colony.instanceColor) colony.instanceColor.needsUpdate = true
  }
}

export function marineLife(bed) {
  const rng = seeded('marine-life-v2')
  const rays = Array.from({ length: 5 }, () => manta(bed, rng))
  const jellies = jellyfish(bed, rng)
  const garden = coral(bed, rng)
  const light = shafts(bed, rng)
  return (t, zone, player) => {
    for (let i = 0; i < rays.length; i++) rays[i](t, i, zone, player)
    jellies(t, zone, player)
    garden(zone)
    light(t, zone)
  }
}
