import { avoidDiver, displaceDiver, forecastDiver } from './encounters.js'
import * as T from 'three'
import { mesh, group } from './world.js'
import { biomes } from './biomes.js'

const { sin, cos, PI, atan2, hypot } = Math
const clamp = T.MathUtils.clamp
const hasDOM = typeof document !== 'undefined'

const info = {
  小丑鱼: '橙色身体带有白色横纹，受惊时会退回礁缝。',
  绿海龟: '用前鳍划水，滑翔时会缓慢改变深度。',
  草海龙: '细长的管状吻和叶片状附肢，让它隐没在海带之间。',
  沙丁鱼: '银色侧线、深色背部和分叉尾鳍。靠近时鱼群会散开再聚合。',
  射水鱼: '银白色体侧有深色斑带，常在红树林的水面附近巡游。',
  海马: '卷曲的尾巴可以抓住水草或树根。',
  蝠鲼: '宽大的胸鳍像翅膀一样起伏，头鳍引导水流。',
  座头鲸: '长胸鳍与水平尾叶是辨识线索。靠近时可听见鲸歌。',
  太平洋黄金水母: '琥珀色的伞盖有节律地收缩，细长触须随流漂动。',
  灯笼鱼: '腹侧发光器在暗水中勾出身体轮廓。'
}

let signal = 0
export function ping() {
  signal = 1
}

function loadSeen() {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    return new Set(JSON.parse(localStorage.getItem('tide-log') || '[]'))
  } catch {
    return new Set()
  }
}

const seen = loadSeen()
let book = null
let toggle = null

function plate(canvas) {
  const name = canvas.dataset.name
  const c = canvas.getContext('2d')
  c.translate(90, 55)
  function oval(x, y, w, h, color, angle = 0) {
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, w, h, angle, 0, 2 * PI); c.fill()
  }
  function line(points, color, width) {
    c.beginPath(); c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'
    for (const [x, y] of points) c.lineTo(x, y)
    c.stroke()
  }
  const silver = '#b4d6d9', gold = '#ffb343', teal = '#53c4bc', navy = '#234365'
  if (name === '太平洋黄金水母') {
    for (let j = -6; j <= 6; j++) line(Array.from({ length: 28 }, (_, i) => [j * 5 + sin(i * 0.29 + j) * 5, i * 2.3 - 16]), gold, 1.6)
    oval(0, -19, 39, 25, gold); oval(-3, -22, 31, 17, '#ffe192')
  } else if (name === '海马' || name === '草海龙') {
    line([[-32, -24], [-8, -34], [4, -29], [0, -14], [-10, -3], [-5, 12], [17, 24], [26, 36], [19, 43], [11, 39]], gold, 7)
    oval(-6, -28, 11, 10, gold); oval(-7, -29, 3, 3, navy); oval(-6, 2, 11, 16, gold)
    if (name === '草海龙') for (let i = 0; i < 7; i++) oval(i * 4 + 3, i * 8 - 20, 5, 11, '#abc963', 0.83)
  } else if (name === '绿海龟') {
    for (const s of [-1, 1]) for (const x of [-28, 30]) oval(x, s * 24, 10, 26, teal, -s * 0.8)
    oval(-48, 0, 18, 12, teal); oval(0, 0, 43, 30, '#7b933c')
    for (let i = -1; i <= 1; i++) oval(i * 22, 0, 9, 18, '#b4c56c')
  } else if (name === '蝠鲼') {
    line([[0, 0], [76, 0]], silver, 2)
    for (const s of [-1, 1]) {
      line([[-31, 9 * s], [-48, 14 * s]], silver, 5)
      oval(0, s * 18, 12, 37, '#6994b8', -0.88 * s)
    }
    oval(-6, 0, 34, 17, navy)
  } else {
    const whaleFlag = name === '座头鲸', clown = name === '小丑鱼'
    const color = clown ? '#f78621' : whaleFlag ? '#6089a6' : silver
    for (const s of [-1, 1]) oval(57, s * 8, 19, 5, color, 0.62 * s)
    oval(-7, 0, 59, whaleFlag || clown ? 22 : 14, color)
    if (whaleFlag) oval(-9, 13, 32, 6, silver, 0.62)
    if (clown || name === '射水鱼') for (let i = -1; i < 2; i++) oval(i * 29 - 7, 0, 5, clown ? 17 : 12, clown ? 'white' : navy, -0.15)
    if (name === '灯笼鱼') for (let i = 0; i < 9; i++) oval(i * 9 - 30, 8, 3, 3, teal)
    oval(-47, -4, 4, 4, '#051f33')
  }
}

function refresh() {
  if (!book || !toggle) return
  toggle.textContent = '生物图鉴  ' + seen.size + '/' + Object.keys(info).length + ' · B'
  book.innerHTML = '<button id="closeBook">关闭 ×</button><h2>海洋生物图鉴</h2><p>潜游靠近生物，自动记录观察。</p>' + biomes.map(zone => '<h3>' + zone.name + '</h3>' + zone.species.map(name => seen.has(name) ? '<p><canvas width="180" height="110" data-name="' + name + '"></canvas><b>' + name + '</b>　' + info[name] + '</p>' : '<p>◇　尚未发现</p>').join('')).join('')
  book.querySelectorAll('canvas').forEach(plate)
  const closeBtn = book.querySelector('button')
  if (closeBtn) closeBtn.onclick = () => book.close()
}

if (hasDOM) {
  const host = document.querySelector('#game')
  if (host) {
    book = document.createElement('dialog')
    toggle = document.createElement('button')
    toggle.id = 'journal'
    host.append(toggle, book)
    refresh()
    toggle.onclick = () => (book.open ? book.close() : book.showModal())
  }
}

export function paused() {
  return book ? book.open : false
}

export function discover(name) {
  if (seen.has(name)) return
  seen.add(name)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('tide-log', JSON.stringify([...seen]))
    } catch { /* ignore storage quota errors */ }
  }
  refresh()
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('discovery', { detail: name }))
  }
}

function oval(g, x, y, z, a, b, c, color) {
  const m = mesh(g, new T.SphereGeometry(1, 20, 14), color, x, y, z)
  m.material.flatShading = false
  m.scale.set(a, b, c)
  return m
}

function wrapAngle(a) {
  return atan2(sin(a), cos(a))
}

function whale(g) {
  g.rotation.order = 'YXZ'
  const blue = 0x244668
  oval(g, 0, 0, -1.25, 1.63, 1.44, 4.85, blue)
  oval(g, 0, -0.63, -2, 1.47, 0.94, 3.92, 0xb2ced2)
  const tail = group(g, 0, 0, 2)
  oval(tail, 0, 0, 1, 0.87, 0.76, 2.68, blue)
  const fins = []
  for (const s of [-1, 1]) {
    const fluke = oval(tail, s * 1.12, 0, 3.83, 1.65, 0.16, 0.67, blue)
    fluke.rotation.y = -s * 0.33
    const fin = oval(g, s * 2.64, -0.45, -0.4, 0.47, 0.22, 2.18, 0x91b4bf)
    fin.rotation.y = s * 0.71
    fins.push(fin)
    oval(g, s * 1.43, 0.04, -3.01, 0.15, 0.13, 0.14, 0x06101a)
    for (let j = 0; j < 10; j++) oval(g, s * (0.25 + 0.09 * j), 0.57 + 0.043 * j, -5.45 + 0.21 * j, 0.075, 0.085, 0.094, 0x608398)
  }

  const profile = [[0, 0, -5.35, 0.96], [0, -0.1, -4, 1.46], [0, -0.1, -2.5, 1.76],
    [0, -0.1, -1, 1.8], [0, 0, 0.5, 1.66], [0, 0, 1.9, 1.37],
    [0, 0, 1.2, 1, tail], [0, 0, 2.4, 0.88, tail], [0, 0, 3.5, 0.72, tail]]
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      profile.push([sign * (0.35 + j * 0.54), 0, 3.58 + j * 0.17, 0.72, tail])
      profile.push([sign * (1.46 + j * 0.59), -0.45, -1.76 + j * 0.68, 0.64])
    }
  }
  // Smooth steering state (zero per-frame allocations).
  const target = new T.Vector3(0, 12, -32)
  const toTarget = new T.Vector3()
  let initialized = false
  let lastT = 0
  let heading = 0
  let pitch = 0
  let roll = 0

  return (t, player) => {
    const dt = initialized ? clamp(t - lastT, 0.001, 0.08) : 0.016
    lastT = t
    const a = t * 0.135
    target.set(13 * sin(a), 12.5 + sin(a * 2) * 2.2, -30 + 6.5 * cos(a))
    if (signal > 0.01) {
      target.lerp(player, 0.38 * signal)
      target.y = Math.max(5.5, target.y + 2.5)
    }

    if (!initialized) {
      g.position.copy(target)
      heading = atan2(-13 * cos(a), 6.5 * sin(a))
      initialized = true
    }

    toTarget.subVectors(target, g.position)
    const horizDist = hypot(toTarget.x, toTarget.z)
    const desiredHeading = horizDist > 0.4 ? atan2(-toTarget.x, -toTarget.z) : heading
    const yawDiff = wrapAngle(desiredHeading - heading)
    const maxTurn = dt * 0.75
    const turnStep = clamp(yawDiff, -maxTurn, maxTurn)
    heading = wrapAngle(heading + turnStep)

    const speed = clamp(1.8 + horizDist * 0.42, 1.8, 5.2)
    g.position.x += -sin(heading) * speed * dt
    g.position.z += -cos(heading) * speed * dt
    const dy = clamp(toTarget.y, -4, 4)
    g.position.y += dy * (1 - Math.exp(-dt * 1.15))

    const proximity = 1 - T.MathUtils.smoothstep(player.distanceTo(g.position), 4, 14)
    g.position.y += proximity * 1.6 * dt
    const targetPitch = clamp(atan2(dy, Math.max(3, speed * 2)), -0.32, 0.32)
    const targetRoll = clamp(-yawDiff * 0.35 + proximity * 0.2, -0.35, 0.35)
    pitch += (targetPitch - pitch) * (1 - Math.exp(-dt * 2.2))
    roll += (targetRoll - roll) * (1 - Math.exp(-dt * 2.4))

    g.rotation.y = heading
    g.rotation.x = pitch
    g.rotation.z = roll
    tail.rotation.x = (0.24 + 0.11 * proximity) * sin(1.65 * t)
    for (let i = 0; i < fins.length; i++) {
      fins[i].rotation.z = (i ? 1 : -1) * (0.24 + 0.08 * sin(t * 0.9)) * sin(t)
    }
    displaceDiver(g, profile, g.parent, 7.3, 0.985)
    if (player.distanceTo(g.position) < 17) discover('座头鲸')
  }
}

function dragon(g, leafy) {
  const path = [[0.22, 0.27, 0], [0.08, 0.31, 0], [-0.05, 0.16, 0], [0.05, -0.08, 0], [-0.12, -0.21, 0], [-0.29, -0.33, 0]]
  if (!leafy) path.push([-0.24, -0.41, 0], [-0.16, -0.37, 0])
  const line = new T.CatmullRomCurve3(path.map(v => new T.Vector3(...v)))
  mesh(g, new T.TubeGeometry(line, 32, 0.032, 7, false), 0xffac32)
  oval(g, 0.08, 0.29, 0, 0.073, 0.054, 0.052, 0xffb73c)
  oval(g, 0.094, 0.304, 0.042, 0.017, 0.017, 0.018, 0x14152a)
  oval(g, 0.014, 0, 0, 0.065, 0.15, 0.065, 0xe3852c)
  if (leafy) {
    for (let i = 0; i < 10; i++) {
      const p = line.getPoint(0.19 + i * 0.078)
      oval(g, p.x - 0.045, p.y + 0.035, 0, 0.029, 0.082, 0.017, i % 2 ? 0xf1b737 : 0x8fb94e).rotation.z = 0.78
    }
  }
  g.scale.setScalar(leafy ? 0.54 : 0.29)
}

function turtle(g) {
  g.rotation.order = 'YXZ'
  oval(g, 0, 0, 0, 0.44, 0.22, 0.62, 0x567637)
  oval(g, 0, -0.08, -0.66, 0.131, 0.12, 0.21, 0x91b169)
  const fins = []
  for (const s of [-1, 1]) {
    fins.push(oval(g, s * 0.57, 0, -0.16, 0.41, 0.044, 0.135, 0x76a365))
    oval(g, s * 0.32, 0, 0.49, 0.18, 0.044, 0.095, 0x76a365)
  }
  for (let i = -2; i <= 2; i++) oval(g, 0, 0.195 - i * i * 0.012, 0.164 * i, 0.25, 0.035, 0.08, 0x93a854)

  // Asymmetric power-stroke (fast downstroke) + extended hydro-glide cycle.
  let orbitPhase = 0
  let lastT = 0
  let prevY = 6

  return t => {
    const dt = lastT > 0 ? clamp(t - lastT, 0.001, 0.08) : 0.016
    lastT = t
    const cycle = (t * 0.52) % 1
    let strokeAngle
    let surgeBoost
    if (cycle < 0.34) {
      // Fast downward power stroke
      const u = cycle / 0.34
      const ease = 0.5 - 0.5 * cos(u * PI)
      strokeAngle = 0.48 - 1.12 * ease
      surgeBoost = 1.45 * sin(u * PI)
    } else {
      // Slower extended hydro-glide & recovery lift
      const u = (cycle - 0.34) / 0.66
      const glide = u < 0.45 ? 0 : (u - 0.45) / 0.55
      const recover = 0.5 - 0.5 * cos(glide * PI)
      strokeAngle = -0.64 + 1.12 * recover
      surgeBoost = 0.32 * (1 - u)
    }

    orbitPhase += dt * (0.28 + 0.16 * surgeBoost)
    const nx = 4.6 * sin(orbitPhase)
    const ny = 6.2 + sin(orbitPhase * 1.8) * 1.45
    const nz = -25 + 3.8 * cos(orbitPhase)
    const dy = (ny - prevY) / dt
    prevY = ny

    g.position.set(nx, ny, nz)
    // Heading follows orbital tangent, pitch smoothly follows climb/descent.
    const vx = 4.6 * cos(orbitPhase)
    const vz = -3.8 * sin(orbitPhase)
    g.rotation.y = atan2(-vx, -vz)
    g.rotation.x = clamp(atan2(dy, 2.2), -0.42, 0.42)
    g.rotation.z = -0.14 * cos(orbitPhase)

    for (let i = 0; i < fins.length; i++) {
      const sign = i ? 1 : -1
      fins[i].rotation.z = sign * strokeAngle
      fins[i].rotation.y = sign * (0.18 - 0.26 * (cycle < 0.34 ? sin((cycle / 0.34) * PI) : 0))
    }
  }
}

const turtleShape = [[0, 0, 0, 0.65], [0, 0, -0.64, 0.26], [-0.59, 0, -0.16, 0.43], [0.59, 0, -0.16, 0.43]]
const dragonShape = [[0, 0, 0, 0.51]]
const fishShape = [[0, 0, 0, 0.8]]

export function wildlife(bed) {
  const whaleGroup = group(bed), swim = whale(whaleGroup)
  const shell = group(bed), flap = turtle(shell)
  const dragons = Array.from({ length: 10 }, (_, i) => {
    const g = group(bed)
    dragon(g, i < 5)
    return g
  })
  const p = new T.Vector3()
  let previousTime = 0
  return (t, zone, player) => {
    signal *= Math.exp(-0.91 * clamp(t - previousTime, 0, .08))
    previousTime = t
    p.copy(player)
    p.y += zone.depth + 3
    whaleGroup.visible = zone.terrain === 'wreck'
    if (whaleGroup.visible) swim(t, p)
    shell.visible = zone.terrain === 'garden'
    if (shell.visible) {
      flap(t)
      avoidDiver(shell, turtleShape, 1.1)
      if (shell.position.distanceTo(p) < 8) discover('绿海龟')
    }
    for (let i = 0; i < dragons.length; i++) {
      const m = dragons[i]
      const leaf = i < 5
      m.visible = zone.terrain === (leaf ? 'kelp' : 'mangrove')
      if (!m.visible) continue
      const [x, y, z] = zone.way[i % 3]
      m.position.set(x + 1.05 * cos(t * 0.47 + i * 3), zone.depth + 3 - y + 0.43 * sin(t + i), z + 0.8 * sin(t * 0.47 + i))
      m.rotation.z = 0.18 * sin(t * 2 + i)
      avoidDiver(m, dragonShape, 0.4)
      if (m.position.distanceTo(p) < 3.1) discover(leaf ? '草海龙' : '海马')
    }
  }
}

export function school(bed) {
  const MAX_FISH = 215
  const fish = new T.PlaneGeometry(1, 1, 20, 10)
  const v = fish.attributes.position
  for (let i = 0; i < v.count; i++) {
    const u = fish.attributes.uv.getX(i), a = fish.attributes.uv.getY(i) * 2 * PI
    const r = Math.pow(sin(PI * u), 0.67) * (0.65 + 0.7 * u)
    v.setXYZ(i, u - 0.46, 0.145 * r * sin(a), 0.09 * r * cos(a))
  }
  fish.computeVertexNormals()
  const geo = fish.toNonIndexed()
  const data = [...geo.attributes.position.array]
  for (const s of [-1, 1]) data.push(-0.4, 0, 0, -0.73, s * 0.195, 0, -0.64, 0, 0)
  data.push(-0.13, 0.1, 0, 0.14, 0.12, 0, -0.1, 0.235, 0)
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  shape.computeVertexNormals()

  const kind = { value: 0 }, clock = { value: 0 }
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.uniforms.kind = kind; shader.uniforms.clock = clock
    shader.vertexShader = 'varying vec3 local;uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      local=position;vec3 transformed=position;
      transformed.z+=.14*max(0.,-position.x)*sin(clock*12.+instanceMatrix[3].x*2.);
    `)
    shader.fragmentShader = 'varying vec3 local;uniform float kind;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      vec3 paint=mix(vec3(.78,.97,1.),vec3(.018,.14,.24),smoothstep(-.04,.1,local.y));
      if(kind<.5)paint=mix(vec3(1.,.17,.012),vec3(1.),1.-smoothstep(.08,.14,abs(sin(9.*local.x+.3))));
      if(kind>1.5&&kind<2.5)paint*=1.-.9*step(.36,sin(local.x*23.))*step(-.025,local.y);
      if(kind>2.5)paint=mix(vec3(.013,.035,.13),vec3(.08,1.,.89),step(.65,sin(local.x*42.))*step(local.y,-.06));
      if(length(local.xy-vec2(.345,.026))<.044)paint=vec3(.006);
      diffuseColor.rgb=paint;
    `)
  }
  const shoal = new T.InstancedMesh(shape, material, MAX_FISH)
  shoal.frustumCulled = false
  bed.add(shoal)

  // Pre-allocated per-fish steering state (zero per-frame allocations).
  const px = new Float32Array(MAX_FISH)
  const py = new Float32Array(MAX_FISH)
  const pz = new Float32Array(MAX_FISH)
  const vx = new Float32Array(MAX_FISH)
  const vy = new Float32Array(MAX_FISH)
  const vz = new Float32Array(MAX_FISH)
  const yawArr = new Float32Array(MAX_FISH)
  const rollArr = new Float32Array(MAX_FISH)
  const forecast = new T.Vector3()

  const obj = new T.Object3D()
  obj.rotation.order = 'YXZ'
  let activeZone = null
  let lastT = 0

  return (t, zone, player) => {
    const kVal = ({ garden: 0, kelp: 1, mangrove: 2, wreck: 1, canyon: 3 })[zone.terrain]
    kind.value = kVal
    clock.value = t
    shoal.count = zone.fish
    const name = ['小丑鱼', '沙丁鱼', '射水鱼', '灯笼鱼'][kVal]
    const size = [0.116, 0.23, 0.24, 0.15][kVal]
    const radius = kVal === 0 ? 1.45 : 3.6
    const playerLocalY = player.y + zone.depth + 3
    const avoid = 3.3 + signal * 4.5
    forecast.copy(player)
    forecastDiver(forecast)
    forecast.y += zone.depth + 3

    const reset = zone !== activeZone
    const dt = reset ? 0.016 : clamp(t - lastT, 0.001, 0.08)
    lastT = t
    activeZone = zone

    for (let i = 0; i < zone.fish; i++) {
      const [wx, wy, wz] = zone.way[i % 3]
      const a = t * 0.52 + sin(i * 1.7) * 0.9
      const tx = wx + radius * sin(a) + cos(i * 3) * 1.45
      const ty = zone.depth + 3 - wy + sin(i * 7 + t * 0.67) * 1.05
      const tz = wz + radius * cos(a) + sin(i * 13) * 1.55

      if (reset) {
        px[i] = tx; py[i] = ty; pz[i] = tz
        vx[i] = radius * 0.52 * cos(a)
        vy[i] = 0
        vz[i] = -radius * 0.52 * sin(a)
        yawArr[i] = atan2(-vz[i], vx[i])
        rollArr[i] = 0
      } else {
        // Spring-cohesion acceleration toward orbital shoal slot.
        let ax = (tx - px[i]) * 2.4
        let ay = (ty - py[i]) * 2.4
        let az = (tz - pz[i]) * 2.4

        // Smooth avoidance steering around player/sonar (no radial teleport snap!).
        const dx = px[i] - player.x
        const dy = py[i] - playerLocalY
        const dz = pz[i] - player.z
        const dist = hypot(dx, dy, dz)
        if (dist < 3.6) discover(name)
        // Forecast the leading edge of the swimmer. Shoal members peel off
        // before contact and are pulled back by their spring once the path clears.
        const fx = px[i] - forecast.x, fy = py[i] - forecast.y, fz = pz[i] - forecast.z
        const predicted = hypot(fx, fy, fz)
        if (predicted < avoid && predicted > .001) {
          const strength = 14 * (1 - predicted / avoid) ** 2 / predicted
          ax += fx * strength
          ay += fy * strength
          az += fz * strength
        }
        // Use a small same-school neighbourhood rather than an all-pairs scan.
        for (let j = Math.max(i % 3, i - 18); j < Math.min(zone.fish, i + 19); j += 3) {
          if (j === i) continue
          const mx = px[i] - px[j], my = py[i] - py[j], mz = pz[i] - pz[j]
          const gap = mx * mx + my * my + mz * mz
          if (gap > 2.25) continue
          const separate = Math.max(0, .42 - Math.sqrt(gap)) * 13
          ax += (vx[j] - vx[i]) * .19 + mx * separate
          ay += (vy[j] - vy[i]) * .19 + my * separate
          az += (vz[j] - vz[i]) * .19 + mz * separate
        }
        if (dist < avoid && dist > 0.001) {
          const strength = ((avoid - dist) / avoid) * (12.5 + signal * 10)
          ax += (dx / dist) * strength
          ay += (dy / dist) * strength
          az += (dz / dist) * strength
        }

        // Integrate velocity with smooth drag & speed cap.
        const drag = Math.exp(-dt * 2.6)
        let nvx = vx[i] * drag + ax * dt
        let nvy = vy[i] * drag + ay * dt
        let nvz = vz[i] * drag + az * dt
        const spd = hypot(nvx, nvy, nvz)
        const maxSpd = dist < avoid ? 7.8 : 4.2
        if (spd > maxSpd) {
          const s = maxSpd / spd
          nvx *= s; nvy *= s; nvz *= s
        }
        vx[i] = nvx; vy[i] = nvy; vz[i] = nvz
        px[i] += nvx * dt
        py[i] += nvy * dt
        pz[i] += nvz * dt

        // Smooth heading alignment & roll banking into turns.
        if (spd > 0.15) {
          const desiredYaw = atan2(-nvz, nvx)
          const diff = wrapAngle(desiredYaw - yawArr[i])
          yawArr[i] = wrapAngle(yawArr[i] + diff * (1 - Math.exp(-dt * 8.5)))
          const targetRoll = clamp(-diff * 0.85, -0.55, 0.55)
          rollArr[i] += (targetRoll - rollArr[i]) * (1 - Math.exp(-dt * 7))
        }
      }

      obj.position.set(px[i], py[i], pz[i])
      // Fish mesh faces local +X under YXZ order: rotation.x is roll, rotation.z is pitch.
      obj.rotation.set(rollArr[i], yawArr[i], clamp(vy[i] * 0.14, -0.45, 0.45))
      obj.scale.set(size, kVal === 0 ? size * 1.54 : size, size)
      avoidDiver(obj, fishShape, 0.25, false)
      px[i] = obj.position.x
      py[i] = obj.position.y
      pz[i] = obj.position.z
      obj.updateMatrix()
      shoal.setMatrixAt(i, obj.matrix)
    }
    shoal.instanceMatrix.needsUpdate = true
  }
}
