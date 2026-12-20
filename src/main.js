import { createSeascape } from './seascape.js'
import { homecoming } from './finale.js'
import { gliders } from './gliders.js'
import { voyageAlbum } from './album.js'
import { createProgression } from './progression.js'
import { oceanDrift } from './oceanDrift.js'
import { getReefs } from './offshore.js'
import { pilot, computeAutopilot } from './pilot.js'
import { moveBody, syncReefs } from './collision.js'
import { ground } from './seabed.js'
import { createChart } from './chart.js'
import { protectView } from './sightline.js'
import { paintObjects } from './impasto.js'
import { diver, buoyancy } from './motion.js'
import { trail, pearlCount } from './trail.js'
import { paused, ping, discover } from './animals.js'
import { stepHelm, stepSailing, stepDiving, swimPointerScale, computeSwimCameraHeight } from './kinematics.js'
import { applyAnimalCurrent, hasCloseContact } from './encounters.js'
import { createSub, fitBoat } from './vehicles.js'
import { abyssLighting } from './abyss.js'
import { getStarRoute, getGatePosition, getSpawnPosition } from './routes.js'
import { opening } from './opening.js'
import { scenicCamera } from './scenic.js'
import * as T from 'three'
import { biomes } from './biomes.js'
import { ocean, wave } from './paint.js'
import { boat, landscape, reef, mesh, group, glow } from './world.js'

const $ = id => document.getElementById(id)
const renderer = new T.WebGLRenderer({ antialias: true })
$('game').prepend(renderer.domElement)
// The sub's volumetric beam belongs to the water, even from the cabin.
function cockpitSurface(node) {
  return (node.isMesh || node.isSprite) && !node.userData.lampMist
}
function hideSurface(node) {
  if (cockpitSurface(node)) node.layers.disable(0)
}
function restoreSurface(node) {
  if (cockpitSurface(node)) node.layers.enable(0)
}
const scene = new T.Scene(), camera = new T.PerspectiveCamera(61, 1, 0.08, 500)
scene.background = new T.Color(0x072a50)
scene.fog = new T.FogExp2(0x608ac0, 0.008)
const sun = new T.DirectionalLight(0xffe2b3, 2.3)
sun.position.set(8, 17, 7)
const ambient = new T.HemisphereLight(0xe3fbff, 0x45799e, 2)
scene.add(ambient, sun)

const updateWater = ocean(scene)
const showCoast = landscape(scene)
const updateReef = reef(scene)
const ship = boat(scene)
const trimBoat = fitBoat(ship)
const crew = group(scene)
const human = diver(crew)
const sub = createSub(crew)
let swimmer = human
const floatShip = buoyancy(scene, ship)
let swimHeading = 0, surge = 0, lastImpact = -10, knock = 0, diverRoll = 0, kickPhase = 0
const route = trail(scene)
const updateDrift = oceanDrift(scene)
const fly = gliders(scene, discover)
paintObjects(scene)
const protect = protectView(scene, ship, crew, renderer)
const illuminate = abyssLighting(scene, crew, sub.userData.lamp)
const drawChart = createChart()
const guide = pilot()

let step = 0, heading = 0, turn = 0, verticalSpeed = 0
const beam = new T.PointLight(0x85ffed, 32, 10)
swimmer.add(beam)

// Upgraded surface Starlights: faceted golden core + tilted orbiting Halo Ring + water shimmer halo.
const stars = []
const haloRingGeo = new T.TorusGeometry(0.95, 0.036, 8, 28)
for (let i = 0; i < 10; i++) {
  const star = group(scene)
  const coreRays = []
  for (let j = 0; j < 4; j++) {
    const ray = mesh(star, new T.OctahedronGeometry(1), j < 2 ? 0xfff7a0 : 0xffbf39, 0, 0, 0, false)
    ray.scale.set(0.125, [1, 0.73, 0.46, 0.46][j], 0.125)
    ray.rotation.z = [0, 1.57, 0.785, -0.785][j]
    coreRays.push(ray)
  }
  const ringMat = new T.MeshBasicMaterial({ color: 0xffe382, transparent: true, opacity: 0.78 })
  const haloRing = new T.Mesh(haloRingGeo, ringMat)
  haloRing.rotation.x = 1.08
  star.add(haloRing)
  const aura = glow(star, 0, 0, 0, 5.2, 0xffbc28)
  star.userData = { haloRing, aura, coreRays }
  stars.push(star)
}

// 3D Constellation Shimmer Ribbon (pre-allocated pooled Points, zero per-frame allocations).
const RIBBON_COUNT = 120
const ribbonPos = new Float32Array(RIBBON_COUNT * 3)
const ribbonAlpha = new Float32Array(RIBBON_COUNT)
const ribbonGeo = new T.BufferGeometry()
const ribbonPosAttr = new T.BufferAttribute(ribbonPos, 3)
const ribbonAlphaAttr = new T.BufferAttribute(ribbonAlpha, 1)
ribbonGeo.setAttribute('position', ribbonPosAttr)
ribbonGeo.setAttribute('aAlpha', ribbonAlphaAttr)
const ribbonPoints = new T.Points(ribbonGeo, new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  vertexShader: `attribute float aAlpha; varying float vAlpha;
   void main(){
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(150. * (0.4 + 0.6 * aAlpha) / max(1., -mv.z), 1.5, 16.);
   }`,
  fragmentShader: `varying float vAlpha;
   void main(){
    float r = length(gl_PointCoord - .5);
    float mask = 1. - smoothstep(.08, .5, r);
    gl_FragColor = vec4(1., .86, .46, vAlpha * mask * .72);
   }`
}))
ribbonPoints.frustumCulled = false
scene.add(ribbonPoints)
const ribbonNodes = []

// Upgraded Vortex Gate: swirling golden spheres + counter-rotating energy rings + vertical vortex beacon beam.
const gate = group(scene, 0, 0.1, -12)
for (let j = 0; j < 38; j++) {
  const radius = 3.6 * (1 - j / 38)
  mesh(gate, new T.SphereGeometry(0.064 + 0.058 * j / 38, 10, 8), 0xffde66, radius * Math.sin(j * 0.35), 0.4 + j * 0.022, radius * Math.cos(j * 0.35), false)
}
const gateRingA = new T.Mesh(
  new T.TorusGeometry(3.4, 0.09, 10, 44),
  new T.MeshBasicMaterial({ color: 0xffdf75, transparent: true, opacity: 0.72 })
)
gateRingA.rotation.x = Math.PI * 0.5
gateRingA.position.y = 0.55
gate.add(gateRingA)
const gateRingB = new T.Mesh(
  new T.TorusGeometry(2.35, 0.07, 10, 36),
  new T.MeshBasicMaterial({ color: 0x99ffee, transparent: true, opacity: 0.65 })
)
gateRingB.rotation.x = Math.PI * 0.5
gateRingB.position.y = 0.92
gate.add(gateRingB)
const gateBeam = new T.Mesh(
  new T.CylinderGeometry(1.1, 2.4, 24, 20, 1, true),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv;
     void main(){
      float fade = smoothstep(0., .12, vUv.y) * (1. - smoothstep(.35, 1., vUv.y));
      float swirl = .75 + .25 * sin(vUv.x * 25.13 + vUv.y * 14.);
      gl_FragColor = vec4(1., .84, .42, fade * swirl * .28);
     }`
  })
)
gateBeam.position.y = 12.2
gate.add(gateBeam)
glow(gate, 0, 1, 0, 9.5, 0xffc855)

// Reusable pooled 3D Collection & Awakening Particle Burst System (zero per-frame allocations).
const BURST_MAX = 220
const burstPos = new Float32Array(BURST_MAX * 3)
const burstCol = new Float32Array(BURST_MAX * 3)
const burstLife = new Float32Array(BURST_MAX)
const burstVel = new Float32Array(BURST_MAX * 3)
const burstAge = new Float32Array(BURST_MAX)
const burstDur = new Float32Array(BURST_MAX)
burstAge.fill(99)
burstDur.fill(1)
const burstGeo = new T.BufferGeometry()
const burstPosAttr = new T.BufferAttribute(burstPos, 3)
const burstColAttr = new T.BufferAttribute(burstCol, 3)
const burstLifeAttr = new T.BufferAttribute(burstLife, 1)
burstGeo.setAttribute('position', burstPosAttr)
burstGeo.setAttribute('color', burstColAttr)
burstGeo.setAttribute('aLife', burstLifeAttr)
const burstPoints = new T.Points(burstGeo, new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  vertexShader: `attribute vec3 color; attribute float aLife; varying vec3 vCol; varying float vLife;
   void main(){
    vCol = color; vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(125. * aLife / max(.5, -mv.z), 0., 17.);
   }`,
  fragmentShader: `varying vec3 vCol; varying float vLife;
   void main(){
    if(vLife <= .005) discard;
    float r = length(gl_PointCoord - .5);
    float a = (1. - smoothstep(.1, .5, r)) * vLife;
    gl_FragColor = vec4(vCol, a);
   }`
}))
burstPoints.frustumCulled = false
scene.add(burstPoints)
let burstCursor = 0
const burstColorScratch = new T.Color()

function spawnBurst(x, y, z, hexColor, count = 26, spread = 4.2) {
  burstColorScratch.setHex(hexColor)
  for (let i = 0; i < count; i++) {
    const idx = burstCursor++ % BURST_MAX
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    const spd = spread * (0.35 + Math.random() * 0.75)
    burstPos[idx * 3] = x
    burstPos[idx * 3 + 1] = y
    burstPos[idx * 3 + 2] = z
    burstVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * spd
    burstVel[idx * 3 + 1] = Math.cos(phi) * spd * 0.8 + 1.4
    burstVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd
    burstCol[idx * 3] = burstColorScratch.r
    burstCol[idx * 3 + 1] = burstColorScratch.g
    burstCol[idx * 3 + 2] = burstColorScratch.b
    burstAge[idx] = 0
    burstDur[idx] = 0.65 + Math.random() * 0.55
    burstLife[idx] = 1
  }
}

function updateBursts(dt) {
  let dirty = false
  const drag = Math.exp(-dt * 2.4)
  for (let i = 0; i < BURST_MAX; i++) {
    if (burstAge[i] >= burstDur[i]) {
      if (burstLife[i] !== 0) { burstLife[i] = 0; dirty = true }
      continue
    }
    dirty = true
    burstAge[i] += dt
    const k = i * 3
    burstVel[k] *= drag
    burstVel[k + 1] = burstVel[k + 1] * drag + 0.45 * dt
    burstVel[k + 2] *= drag
    burstPos[k] += burstVel[k] * dt
    burstPos[k + 1] += burstVel[k + 1] * dt
    burstPos[k + 2] += burstVel[k + 2] * dt
    burstLife[i] = Math.max(0, 1 - burstAge[i] / burstDur[i])
  }
  if (dirty) {
    burstPosAttr.needsUpdate = true
    burstColAttr.needsUpdate = true
    burstLifeAttr.needsUpdate = true
  }
}

const veil = document.createElement('div')
veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;background:linear-gradient(#d5fff9,#45bccc 47%,#055e83)'
$('game').append(veil)

const scenic = scenicCamera()
let exhibition, running = false, gallery = true
let firstPerson = false, returning = false, pendingPhoto = false, cover
const album = voyageAlbum(url => {
  cover = url
  exhibition?.table?.setPhoto(url)
}, tell)

const pulse = mesh(scene, new T.SphereGeometry(1, 32, 24), 0x8fffea, 0, 0, 0, false)
pulse.material.transparent = true
pulse.material.wireframe = true
pulse.material.depthWrite = false
let echo = -100

const bubbles = new T.Group()
scene.add(bubbles)
for (let i = 0; i < 38; i++) {
  const bubble = mesh(bubbles, new T.SphereGeometry(0.035 + (i % 6) * 0.011, 9, 6), 0xccffff, 0, 0, 0, false)
  bubble.material.transparent = true
  bubble.material.depthWrite = false
}

let tilt = 0, bodyTilt = 0, arrival = 0
const pos = new T.Vector3(), vel = new T.Vector3(), keys = new Set()
const fogColorScratch = new T.Color()
const sailOut = { forwardSpeed: 0, lateralSpeed: 0, speed: 0 }
const diveOut = { verticalSpeed: 0, bodyTiltTarget: 0, rollTarget: 0, forwardSpeed: 0, lateralSpeed: 0 }

let stage = 0, phase = 'sail', yaw = 0, pitch = 0, depth = 0, auto = false, started = false
let audio, soundscape, muted = false, toastTimer, drag, volume = 0.8
const whaleOffset = new T.Vector3(), cameraRight = new T.Vector3()
function syncVolume() {
  soundscape?.setVolume(muted || document.hidden ? 0 : volume)
}
function enableSound() {
  if (muted || !window.AudioContext) return
  if (!audio) {
    audio = new AudioContext()
    soundscape = createSeascape(audio)
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {})
  syncVolume()
}
document.addEventListener('visibilitychange', syncVolume)
let swimBearing = 0, pitchTarget = 0
let aimOffset = 0, lookYaw = 0, lookPitch = 0, cameraPitch = 0, afloat = 0, wheelTrim = 0

function exitPointerLock() {
  if (document.pointerLockElement) {
    try { document.exitPointerLock?.() } catch {}
  }
}
$('journal')?.addEventListener('click', () => { exitPointerLock(); drag = null; wheelTrim = 0 })

// Layered harmonic maritime chimes, awakening arpeggio, and frequency-swept sonar ping.
function note(freq, duration = 1.55, vol = 0.085) {
  if (!audio || muted) return
  const now = audio.currentTime
  const osc1 = audio.createOscillator()
  const osc2 = audio.createOscillator()
  const gain1 = audio.createGain()
  const gain2 = audio.createGain()
  osc1.type = 'sine'
  osc2.type = 'triangle'
  osc1.frequency.setValueAtTime(freq, now)
  osc2.frequency.setValueAtTime(freq * 1.5, now) // warm fifth harmonic shimmer
  gain1.gain.setValueAtTime(0.0001, now)
  gain1.gain.linearRampToValueAtTime(vol, now + 0.018)
  gain1.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  gain2.gain.setValueAtTime(0.0001, now)
  gain2.gain.linearRampToValueAtTime(vol * 0.28, now + 0.025)
  gain2.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.72)
  osc1.connect(gain1).connect(soundscape.master)
  osc2.connect(gain2).connect(soundscape.master)
  osc1.start(now); osc2.start(now)
  osc1.stop(now + duration + 0.05); osc2.stop(now + duration + 0.05)
}

function playAwakenChord() {
  if (!audio || muted) return
  const freqs = [523.25, 659.25, 783.99, 1046.5, 1318.5]
  freqs.forEach((f, idx) => {
    setTimeout(() => note(f, 2.2, 0.075), idx * 95)
  })
}

function playSonarPing() {
  if (!audio || muted) return
  const now = audio.currentTime
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(680, now)
  osc.frequency.exponentialRampToValueAtTime(310, now + 0.45)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.095, now + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35)
  osc.connect(gain).connect(soundscape.master)
  osc.start(now); osc.stop(now + 1.4)
}

function tell(message) {
  $('toast').textContent = message
  $('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2250)
}

window.addEventListener('discovery', ({ detail }) => {
  tell('图鉴新增 · ' + detail)
  note(660, 1.4, 0.08)
})

const CHAPTER_ROMAN = ['I', 'II', 'III', 'IV', 'V']
const progression = createProgression(biomes.length)
const chapterButtons = biomes.map((biome, index) => {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'chapter-btn'
  const title = document.createElement('span')
  title.textContent = CHAPTER_ROMAN[index] + ' · ' + biome.name
  const status = document.createElement('small')
  btn.append(title, status)
  btn.onclick = () => selectChapter(index)
  $('chapterList')?.append(btn)
  return { btn, status }
})

function renderChapters() {
  const countEl = $('unlockCount')
  if (countEl) countEl.textContent = (progression.unlocked + 1) + ' / ' + biomes.length
  for (let i = 0; i < chapterButtons.length; i++) {
    const { btn, status } = chapterButtons[i]
    const unlocked = progression.isUnlocked(i)
    btn.disabled = !unlocked
    btn.setAttribute('aria-current', String(i === stage))
    status.textContent = i === stage ? '当前' : unlocked ? '已解锁' : '待解锁'
  }
}

function selectChapter(index) {
  if (!progression.isUnlocked(index)) return
  if (scenic.active) switchView()
  exitPointerLock()
  menu.open = false
  $('end').hidden = true
  keys.clear()
  drag = null
  wheelTrim = 0
  activeReefs = null
  stage = index
  arrival = 1
  chapter()
  enableSound()
  if (gallery) leaveGallery()
  else started = true
  note(440 + index * 45, 1.4, 0.08)
  tell('前往海域 · ' + biomes[stage].name)
}

function chapter() {
  swimBearing = pitchTarget = 0
  aimOffset = lookYaw = lookPitch = tilt = afloat = wheelTrim = 0
  cameraPitch = 0.425
  echo = -100
  sub.userData.setLamp(true)
  step = 0; heading = 0; swimHeading = 0; bodyTilt = 0; diverRoll = 0
  turn = 0; verticalSpeed = 0; surge = 0; knock = 0
  showCoast(stage, elapsed)
  sun.color.setHex(biomes[stage].light)
  phase = 'sail'; depth = 0; yaw = 0; pitch = 0; auto = false
  pos.copy(getSpawnPosition(stage)); vel.setScalar(0)

  const starRoute = getStarRoute(stage)
  for (let i = 0; i < stars.length; i++) {
    stars[i].visible = true
    stars[i].position.copy(starRoute[i])
  }
  gate.position.copy(getGatePosition(stage))

  $('chapterName').textContent = biomes[stage].name
  $('chapterNo').textContent = 'CHAPTER ' + CHAPTER_ROMAN[stage]
  renderChapters()
}
let elapsed = 0, prev = performance.now()
chapter()

$('start').onclick = event => {
  if (menu.open) { menu.open = false; return }
  if (running || !exhibition) return
  if (event.detail && exhibition.table?.hit(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2)) {
    album.show()
    return
  }
  if (returning) {
    leaveGallery()
    return
  }
  running = true
  $('guide').open = false
  $('game').classList.add('arriving')
  enableSound()
  note(392, 1.6)
}
$('sound').onclick = () => {
  muted = !muted
  if (muted) syncVolume()
  else enableSound()
  $('sound').textContent = muted ? '声音关' : '声音开'
  $('sound').setAttribute('aria-pressed', String(!muted))
  note(523, 1.2)
}
let finale = null
function finishVoyage() {
  exitPointerLock()
  keys.clear()
  drag = null
  wheelTrim = 0
  started = auto = pendingPhoto = false
  pulse.visible = false
  $('toast').classList.remove('show')
  finale = homecoming($('end'),camera,sub,swimHeading,biomes[stage].swell)
}

function returnToHall() {
  soundscape?.quiet()
  canvas.style.filter = ''
  stage = 0
  chapter()
  gallery = true
  running = returning = false
  $('game').classList.add('gallery')
  $('intro').hidden = false
  $('start').firstElementChild.textContent = '再次航行'
  veil.style.opacity = 0
}

function showFinale(dt) {
  elapsed += dt
  const shot = finale(dt,elapsed)
  if (shot.gallery) {
    if (!gallery) returnToHall()
    exhibition(dt,false)
    if (shot.light === 0) {
      finale = null
      $('end').hidden = true
      $('start').focus({preventScroll:true})
    }
    return
  }
  const zone = biomes[stage]
  canvas.style.filter = shot.light > 0 ? 'brightness(' + (1 + 1.8*shot.light) + ')' : ''
  const line = wave(camera.position.x,camera.position.z,elapsed,zone.swell)-camera.position.y
  const wet = T.MathUtils.smoothstep(line,-.68,.72)
  veil.style.opacity = .89*Math.exp(-line*line*6)
  ambient.intensity = 2 + shot.light*2
  sun.intensity = 2.3 + shot.light*3
  scene.fog.density = .065
  scene.fog.color.setHex(zone.sky)
  scene.background.copy(scene.fog.color)
  updateWater(elapsed,camera,zone,wet,ship,0)
  updateBursts(dt)
  protect(camera,true,sub,false)
  illuminate(camera,0,elapsed)
  if (!muted && !document.hidden) soundscape?.update({
    stage, wet, speed:0, slam:0, swell:zone.swell, proximity:0, pan:0,
    swim:false, scenic:true, beat:0, roll:0, pitch:0
  })
  renderer.render(scene, camera)
}
function setAuto(next, announce = true) {
  if (!started || auto === next) return
  auto = next
  pitchTarget = pitch
  drag = null
  aimOffset = 0
  wheelTrim = 0
  keys.clear()
  $('action').textContent = auto ? '停止领航' : '自动领航'
  if (announce) tell(auto ? '自动领航开启 · 按 F 或 Esc 退出' : '已退出自动领航')
}
function navigate() { if (started) setAuto(!auto) }
$('action').onclick = () => { navigate(); $('guide').open = false }
const menu = $('guide')
function showInstructions(expanded) {
  $('help').setAttribute('aria-expanded', String(expanded))
  $('instructions').hidden = !expanded
  $('help').textContent = expanded ? '返回菜单' : '操作说明'
  menu.querySelector('section').scrollTop = 0
}
$('help').onclick = () => showInstructions($('instructions').hidden)
let gameSpeed = 1, density = 1.5
function bindRange(id, reset, suffix, apply, key = 'tide-' + id) {
  const slider = $(id)
  function sync() {
    apply(slider.valueAsNumber)
    $(id + 'Value').value = slider.value + suffix
    slider.setAttribute('aria-valuetext', slider.value + suffix)
  }
  try {
    const saved = localStorage.getItem(key)
    if (saved !== null && Number.isFinite(Number(saved))) slider.value = saved
  } catch { /* Storage is optional. */ }
  sync()
  slider.oninput = sync
  slider.onchange = () => {
    try { localStorage.setItem(key, slider.value) } catch { /* Session only. */ }
  }
  $(reset).onclick = () => {
    slider.value = slider.defaultValue
    sync()
    slider.onchange()
  }
}
bindRange('speed', 'normalSpeed', '×', value => { gameSpeed = value })
bindRange('volume', 'normalVolume', '%', value => {
  volume = value / 100
  syncVolume()
})
// The previous preference was a percentage. Start the new scale at the old 150%.
bindRange('density', 'normalDensity', '×', value => { density = value * 1.5 }, 'tide-density-multiplier')
menu.querySelector('.menu-actions').append($('journal'))
$('journal').addEventListener('click', () => { menu.open = false })
menu.ontoggle = () => {
  if (!menu.open) showInstructions(false)
  if (menu.open) { exitPointerLock(); keys.clear(); drag = null; wheelTrim = 0 }
}
function switchView() {
  exitPointerLock()
  menu.open = false
  keys.clear()
  wheelTrim = 0
  drag = null
  $('game').classList.toggle('scenic', scenic.toggle(camera))
  $('view').textContent = scenic.active ? '退出观景' : '观景模式'
}
$('view').onclick = switchView

function leaveGallery() {
  gallery = running = returning = false
  started = true
  arrival = 1
  $('intro').hidden = true
  $('view').textContent = '观景模式'
  $('view').hidden = false
  $('game').classList.remove('gallery','arriving')
  keys.clear()
  prev = performance.now()
}
$('goGallery').onclick = () => {
  if (!started) return
  if (scenic.active) switchView()
  exitPointerLock()
  menu.open = false
  keys.clear()
  drag = null
  started = false
  soundscape?.quiet()
  gallery = returning = true
  $('intro').hidden = false
  $('start').firstElementChild.textContent = '继续航行 · ' + biomes[stage].name
  $('game').classList.add('gallery')
  $('start').focus({preventScroll:true})
}
$('openAlbum').onclick = () => {
  menu.open = false
  album.show()
}
function changeCamera() {
  if (!started) return
  if (scenic.active) switchView()
  menu.open = false
  document.activeElement?.blur()
  firstPerson = !firstPerson
  const next = firstPerson ? '第三视角' : '第一视角'
  $('perspective').setAttribute('aria-pressed', String(firstPerson))
  $('perspective').setAttribute('aria-label','切换到' + next)
  $('perspective').title = '切换到' + next + ' · C'
  $('changeCamera').textContent = next
  tell(firstPerson ? '第一视角' : '第三视角')
}
function takePhoto() {
  if (!started) return
  menu.open = false
  document.activeElement?.blur()
  pendingPhoto = true
}
$('perspective').onclick = $('changeCamera').onclick = changeCamera
$('capture').onclick = $('takePhoto').onclick = takePhoto

function press(key) {
  if (paused()) return
  if (key === 'escape' && menu.open) {
    if (!$('instructions').hidden) showInstructions(false)
    else menu.open = false
    return
  }
  if (started && key === 'p') { takePhoto(); return }
  if (started && key === 'c') { changeCamera(); return }
  if (started && (key === 'v' || (scenic.active && key === 'escape'))) { switchView(); return }
  if (scenic.active) { keys.add(key); return }
  if (menu.open) return
  if (started && auto && key === 'escape') { setAuto(false); return }
  if (key === 'b') { exitPointerLock(); drag = null; wheelTrim = 0; const j = $('journal'); if (j) j.click(); return }
  if (paused()) return
  if (!started) return
  if (key === 'l' && sub.visible) {
    sub.userData.setLamp(!sub.userData.lamp.visible)
    tell(sub.userData.lamp.visible ? '探照灯开启 · 照程 9 米' : '探照灯关闭 · 按 L 开启')
    return
  }
  if (key === 'x' && (phase === 'dive' || phase === 'return')) {
    pitchTarget = pitch = aimOffset = lookPitch = lookYaw = wheelTrim = 0
    return
  }
  if (key === 'r' && (phase === 'dive' || phase === 'return') && elapsed - echo > 3) {
    ping(); echo = elapsed; pulse.position.copy(swimmer.position)
    if (stage === 4) soundscape?.ping()
    else playSonarPing()
    return
  }
  if (key === 'f') { navigate(); return }
  if (key === 'enter' && !auto) { setAuto(true); return }
  if (['w', 'a', 's', 'd', ' ', 'shift'].includes(key)) {
    if (auto) {
      tell('自动领航中 · 按 F 或 Esc 退出')
      return
    }
    keys.add(key)
    if (key === 'shift' && phase === 'sail') tell('集齐 10 颗星光后开启潜水旋涡')
  }
}

onkeydown = e => {
  if (finale) { if (e.key === 'Enter' || e.key === ' ') e.preventDefault(); return }
  if (album.open || paused()) return
  if (e.target.type === 'range' && e.key !== 'Escape') return
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button,summary')) return
  if (gallery && !menu.open && e.key === 'Enter') { $('start').click(); return }
  if (!e.repeat) {
    if (e.key === ' ' || e.key === 'Enter') e.preventDefault()
    press(e.key.toLowerCase())
  }
}
onkeyup = e => keys.delete(e.key.toLowerCase())
onblur = () => { exitPointerLock(); keys.clear(); drag = null; wheelTrim = 0 }
for (const btn of document.querySelectorAll('[data-key]')) {
  btn.onpointerdown = e => { btn.setPointerCapture(e.pointerId); press(btn.dataset.key) }
  btn.onlostpointercapture = () => keys.delete(btn.dataset.key)
}
const canvas = renderer.domElement
canvas.oncontextmenu = e => e.preventDefault()
canvas.ondblclick = () => { if (scenic.active) switchView() }
let lastTouch = -1000

function applySteerDelta(dx, dy) {
  const wet = phase === 'dive' || phase === 'return'
  aimOffset = T.MathUtils.clamp(aimOffset + dx, -Math.PI, Math.PI)
  if (wet) pitchTarget = T.MathUtils.clamp(pitchTarget + dy, -1.12, 1.12)
  else pitch = T.MathUtils.clamp(pitch + dy, -.25, .48)
}

canvas.onpointerdown = e => {
  if (!started || paused()) return
  if (menu.open) { menu.open = false; return }
  if (scenic.active && e.pointerType === 'touch') {
    if (e.timeStamp - lastTouch < 320) { switchView(); return }
    lastTouch = e.timeStamp
  }
  if (scenic.active && e.button !== 2 && e.pointerType !== 'touch') return
  if (e.button === 2) {
    try { canvas.setPointerCapture?.(e.pointerId) } catch {}
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, orbit: true }
    return
  }
  if (e.button === 0) {
    try { canvas.setPointerCapture?.(e.pointerId) } catch {}
    if (!auto && (phase === 'dive' || phase === 'return')) lookYaw = lookPitch = 0
    // During auto-navigation, mouse drag only orbits the view and never exits autopilot.
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, orbit: auto }
  }
}
function releaseSteering(e) {
  if (drag?.id !== e.pointerId) return
  if (!drag.orbit && (phase === 'dive' || phase === 'return')) {
    // A held lateral key must not become an unintended turn on release.
    keys.delete('a')
    keys.delete('d')
  }
  drag = null
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = releaseSteering

canvas.onpointermove = e => {
  if (!started || paused() || drag?.id !== e.pointerId) return
  const rawDx = e.clientX - drag.x
  const rawDy = e.clientY - drag.y
  drag.x = e.clientX
  drag.y = e.clientY
  if (scenic.active) { scenic.look(rawDx, rawDy); return }
  const wet = phase === 'dive' || phase === 'return'
  if (drag.orbit || auto) {
    const gain = wet ? .0036 : .005
    lookYaw = T.MathUtils.clamp(lookYaw + rawDx * gain, -Math.PI, Math.PI)
    lookPitch = T.MathUtils.clamp(lookPitch + rawDy * gain * .8, -1.1, 1.1)
  } else if (wet) {
    const gain = swimPointerScale(canvas.clientHeight)
    applySteerDelta(rawDx * gain, rawDy * gain * .8)
  } else {
    const scale = T.MathUtils.clamp(920 / Math.max(320, canvas.clientHeight), 0.85, 1.45)
    applySteerDelta(rawDx * 0.0068 * scale, rawDy * 0.0058 * scale)
  }
}

canvas.addEventListener('wheel', e => {
  e.preventDefault()
  if (!started || paused() || scenic.active || menu.open || auto || (phase !== 'dive' && phase !== 'return')) return
  const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY
  const impulse = T.MathUtils.clamp(dy / 120, -1, 1) * 0.65
  wheelTrim = T.MathUtils.clamp(wheelTrim + impulse, -1, 1)
}, { passive: false })
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
}
onresize = resize; resize()

const distance = m => Math.hypot(m.x - pos.x, m.z - pos.z)
const rot = a => Math.atan2(Math.sin(a), Math.cos(a))
const held = k => Number(keys.has(k))

function updateShimmerRibbon(t, swell, show) {
  ribbonPoints.visible = show
  if (!show) return
  ribbonNodes.length = 0
  for (let i = 0; i < stars.length; i++) {
    if (stars[i].visible) ribbonNodes.push(stars[i].position)
  }
  if (ribbonNodes.length <= 3) ribbonNodes.push(gate.position)
  const segs = ribbonNodes.length - 1
  if (segs <= 0) {
    ribbonPoints.visible = false
    return
  }
  for (let i = 0; i < RIBBON_COUNT; i++) {
    const u = ((i / RIBBON_COUNT) + t * 0.035) % 1
    const scaled = u * segs
    const sIdx = Math.min(segs - 1, Math.floor(scaled))
    const f = scaled - sIdx
    const a = ribbonNodes[sIdx]
    const b = ribbonNodes[sIdx + 1]
    const x = a.x + (b.x - a.x) * f
    const z = a.z + (b.z - a.z) * f
    const arc = Math.sin(f * Math.PI) * 0.65
    const y = 1.15 + wave(x, z, t, swell) * 0.55 + arc + Math.sin(t * 2.4 + i * 0.7) * 0.16
    ribbonPos[i * 3] = x
    ribbonPos[i * 3 + 1] = y
    ribbonPos[i * 3 + 2] = z
    ribbonAlpha[i] = Math.sin(f * Math.PI) * (0.45 + 0.55 * (1 - u * 0.5))
  }
  ribbonPosAttr.needsUpdate = true
  ribbonAlphaAttr.needsUpdate = true
}

function frame(now) {
  const dt = T.MathUtils.clamp((now - prev) / 1000, 0, 0.08)
  prev = now
  if (finale) {
    showFinale(dt)
    requestAnimationFrame(frame)
    return
  }
  if (album.open || paused() || (menu.open && !gallery)) {
    requestAnimationFrame(frame)
    return
  }
  if (gallery && exhibition) {
    const progress = exhibition(dt, running)
    veil.style.opacity = T.MathUtils.smoothstep(progress, .958, 1)
    if (progress === 1) {
      leaveGallery()
      note(587, 1.7)
      prev = now
    }
    requestAnimationFrame(frame)
    return
  }
  // Keep the gallery and free camera on real time. Split fast simulation
  // frames so navigation, collisions and animal motion keep their 80 ms cap.
  const duration = dt * (started ? gameSpeed : 1)
  const steps = Math.max(1, Math.ceil(duration / 0.08))
  if (scenic.active) scenic.step(held, dt)
  for (let i = 0; i < steps; i++) {
    simulate(duration / steps, i === steps - 1)
    if (finale) break
  }
  requestAnimationFrame(frame)
}

let activeReefs
function simulate(dt, draw) {
  const nearby = getReefs(stage, pos.x, pos.z)
  if (nearby !== activeReefs) {
    syncReefs(stage, nearby)
    activeReefs = nearby
  }
  elapsed += dt
  const t = elapsed
  const zone = biomes[stage]
  const submarine = zone.terrain === 'canyon'

  // In-place scan of remaining stars (zero allocation!) + ordered constellation lock.
  let remainingCount = 0
  let activeStar = null
  for (let i = 0; i < stars.length; i++) {
    if (stars[i].visible) {
      if (!activeStar) activeStar = stars[i]
      remainingCount++
    }
  }

  const inWater = phase === 'dive' || phase === 'return'
  // Resolve against this frame's bobbing keel, including while the diver is still.
  if (inWater) surge = floatShip(dt, t, zone.swell, 0, 0)
  const path = route(stage, step, inWater, t, scenic.active)
  const goal = path[0]
  const target = inWater ? goal : (activeStar ? activeStar.position : gate.position)
  let d = distance(target)
  const aim = guide(stage, inWater, pos, depth, auto && !scenic.active && phase !== 'return' ? target : null, dt, ship) ?? target

  if (started && !scenic.active) {
    const dive = inWater
    const oldHeading = swimHeading
    const viewControl = dive && !auto && drag?.orbit === false
    const horizontal = auto ? 0 : held('d') - held('a')
    const steer = viewControl ? 0 : horizontal
    let throttle = auto ? 0 : held('w') - held('s')
    let autoCmd = null

    if (auto) {
      pitch *= Math.exp(-dt * 4)
      autoCmd = computeAutopilot({ phase, dive, submarine, pos, depth, verticalSpeed, heading, aim, target, ship })
      throttle = autoCmd.throttle
    }
    if ((!dive && steer) || auto) aimOffset = 0
    const correction = auto ? autoCmd.correction : aimOffset
    if (dive) {
      const limit = auto ? (autoCmd.turnLimit ?? (submarine ? 2.15 : 2.85)) : submarine ? 2.1 : 4.3
      if (!auto) pitch += (pitchTarget - pitch) * (1 - Math.exp(-dt * (submarine ? 8 : 12)))
      const steerRate = submarine ? 1.1 : 1.82
      const turnAccel = steer === 0 ? (submarine ? 5.5 : 9) : (submarine ? 4 : 7)
      turn += (steer * steerRate - turn) * (1 - Math.exp(-dt * turnAccel))
      const change = T.MathUtils.clamp(correction * (1 - Math.exp(-dt * (auto ? 12 : submarine ? 5.5 : 9))), -limit * dt, limit * dt)
      if (viewControl) turn = 0
      heading += change + turn * dt
      if (!auto) aimOffset -= change
    } else {
      const command = steer || (correction * 4.6 - turn * 0.35)
      turn = stepHelm(turn, command, vel.length(), dt)
      heading += turn * dt
      if (!auto && !steer && aimOffset) {
        aimOffset -= turn * dt
        if (Math.abs(aimOffset) < 0.0015 && Math.abs(turn) < 0.02) aimOffset = 0
      }
    }

    const oldTilt = bodyTilt
    if (!dive) {
      wheelTrim = 0
      stepSailing({ vel, heading, throttle, turn, surge, dt }, sailOut)
      bodyTilt += (0 - bodyTilt) * (1 - Math.exp(-dt * 5))
      diverRoll *= Math.exp(-dt * 5)
    } else {
      wheelTrim = auto ? 0 : wheelTrim * Math.exp(-dt * 3.2)
      if (Math.abs(wheelTrim) < 0.015) wheelTrim = 0
      const verticalInput = auto
        ? autoCmd.verticalInput
        : T.MathUtils.clamp((held('shift') - held(' ')) + wheelTrim, -1, 1)
      stepDiving({
        submarine,
        vel,
        heading,
        pitch,
        viewControl,
        sideInput: horizontal,
        throttle,
        verticalInput,
        verticalSpeed,
        depth,
        auto,
        targetY: aim.y,
        kickPhase,
        dt
      }, diveOut)
      // Align the diver and the swept collision hull to the stroke while
      // keeping the camera facing along the independently steered view.
      const bearing = !submarine && viewControl && horizontal
        ? Math.atan2(horizontal * .8, Math.abs(throttle) * Math.cos(pitch)) * (throttle < 0 ? -1 : 1) : 0
      swimBearing += (bearing - swimBearing) * (1 - Math.exp(-dt * 8))
      verticalSpeed = diveOut.verticalSpeed
      bodyTilt += (diveOut.bodyTiltTarget - bodyTilt) * (1 - Math.exp(-dt * (auto ? 5.2 : submarine ? 8.5 : 17)))
      diverRoll += (diveOut.rollTarget - diverRoll) * (1 - Math.exp(-dt * 5.5))
    }

    verticalSpeed = applyAnimalCurrent(vel, verticalSpeed, dive, dt)
    if (phase === 'dive' && depth < 0.25 && verticalSpeed < 0) {
      verticalSpeed *= T.MathUtils.smoothstep(depth, 0.04, 0.25)
    }
    swimHeading = dive ? heading + swimBearing : heading
    const result = moveBody({ pos, vel, depth, verticalSpeed, heading: swimHeading, oldHeading, stage, dive, dt, ground, oldTilt, tilt: bodyTilt, ship, submarine })
    depth = result.depth
    verticalSpeed = result.verticalSpeed
    d = distance(target)

    const hit = result.impact
    if (hit.strength > 1.2 && t - lastImpact > 0.65) {
      lastImpact = t
      knock = hit.side * Math.min(1, hit.strength / 5)
      if (!dive) ship.userData.impact = Math.min(1, hit.strength / 7)
      if (!dive) note(92, 0.7, 0.08)
      const names = { rock: '礁石', cliff: '岩壁', root: '树根', mast: '桅杆', wreck: '沉船', pier: '码头', island: '岸礁', sand: '海床' }
      tell(hit.kind === 'animal' ? '水流推移 · 顺势从侧面游过' : '触碰' + (hit.kind === 'hull' ? '船底' : names[hit.kind] || '障碍') + ' · 转向绕行')
    }

    if (phase === 'sail') {
      // Ordered guidance + free-roam pickup: collect ANY remaining visible star within 2.9m!
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]
        if (!s.visible) continue
        if (distance(s.position) < 2.9) {
          s.visible = false
          remainingCount--
          spawnBurst(s.position.x, s.position.y, s.position.z, 0xffdf72, 28, 4.6)
          note(392 * Math.pow(2, (10 - remainingCount - 1) / 10), 1.5, 0.085)
          if (remainingCount <= 0) {
            phase = 'gate'
            tell('星光集齐 · 潜水旋涡已开启')
          }
          break
        }
      }
    } else if (phase === 'gate' && d < 4.1) {
      phase = 'dive'
      swimBearing = pitchTarget = aimOffset = pitch = turn = wheelTrim = 0
      depth = 0.05
      ship.position.set(pos.x, ship.position.y, pos.z)
      ship.rotation.y = -heading
      pos.x += 1.94 * Math.cos(heading)
      pos.z += 1.94 * Math.sin(heading)
      vel.setScalar(0)
      spawnBurst(gate.position.x, 1.0, gate.position.z, 0x8af7ff, 38, 5.4)
      tell(submarine ? '潜水器已启动 · L 探照灯 · R 声呐' : '按住鼠标左键转动视角 · WASD 随视角游动')
      note(196, 1.8, 0.09)
    } else if (dive) {
      if (phase === 'dive' && step < pearlCount && Math.hypot(d, target.y + depth) < 1.75) {
        spawnBurst(target.x, target.y, target.z, submarine ? 0x50969a : 0x99ffe8, submarine ? 9 : 22, 3.6)
        step++
        note(440 + (step % 6) * 55, 1.3, 0.075)
        if (step === pearlCount) tell('星珠集齐 · 前往星盘遗迹')
      } else if (phase === 'dive' && step === pearlCount && d < 3.6 && Math.abs(depth + target.y) < 3.4) {
        phase = 'return'
        step = pearlCount + 1
        spawnBurst(target.x, target.y, target.z, 0xfff09e, 46, 6.2)
        spawnBurst(target.x, target.y + 0.8, target.z, 0x7ef8e6, 36, 5.2)
        tell('遗迹已唤醒 · 上浮返回海面')
        playAwakenChord()
      } else if (phase === 'return' && depth <= 0.05) {
        progression.unlockNext(stage)
        if (stage === biomes.length - 1) {
          finishVoyage()
          return
        } else {
          stage++; arrival = 1; chapter(); tell('解锁新海域 · ' + biomes[stage].name)
        }
      }
    }
  }

  const swim = phase === 'dive' || phase === 'return'
  if (swim && !auto && drag?.orbit === false) yaw = heading
  else yaw += rot(heading + (swim ? aimOffset * .28 : 0) - yaw) * (1 - Math.exp(-dt * (swim ? auto ? 7 : submarine ? 9 : 14 : 4.6)))
  if (!swim) {
    ship.position.set(pos.x, ship.position.y, pos.z)
    ship.rotation.y = -heading
  }
  if (!inWater) surge = floatShip(dt, t, zone.swell, swim ? 0 : vel.length(), turn)
  ship.userData.billow(t, swim ? 0 : turn, swim ? 0 : vel.length())
  trimBoat(t, turn, swim)

  swimmer = submarine ? sub : human
  human.visible = swim && !submarine
  sub.visible = swim && submarine
  swimmer.position.set(pos.x, -depth, pos.z)
  swimmer.rotation.y = -swimHeading
  swimmer.rotation.x = bodyTilt

  pulse.visible = swim && t - echo < 1.7
  if (pulse.visible) {
    pulse.scale.setScalar((t - echo) * 8)
    pulse.material.opacity = 0.15 * (1 - T.MathUtils.smoothstep(t - echo, 0.27, 0.65))
  }

  bubbles.visible = swim && !submarine && (!firstPerson || scenic.active)
  if (bubbles.visible) {
    bubbles.position.copy(swimmer.position)
    const bChildren = bubbles.children
    for (let i = 0; i < bChildren.length; i++) {
      const bubble = bChildren[i]
      const rise = (t * (1.2 + (i % 4) * 0.27) + i * 0.87) % 5
      bubble.position.set(0.55 * Math.sin(i * 7 + rise) + 0.09 * rise, rise, 0.52 * Math.cos(i * 3) + rise * 0.23)
      bubble.material.opacity = Math.min(0.48, (5 - rise) * 0.2, Math.max(0, depth - rise))
    }
  }

  kickPhase = swimmer.userData.animate(dt, vel.length() + Math.abs(verticalSpeed), turn, bodyTilt)
  knock *= Math.exp(-dt * 5)
  if (submarine) sub.rotation.z = diverRoll * 0.4 + knock * 0.14
  else if (swim) human.rotation.z += diverRoll + knock * 0.38

  if (scenic.active) {
    const eye = scenic.position
    eye.y = Math.max(eye.y, ground(eye.x, eye.z) - zone.depth - 2.55)
  }
  const whale = updateReef(t, stage, swim || (scenic.active && scenic.position.y < 2), swimmer.position, Math.min(1, step / pearlCount), phase === 'return', swimmer, scenic.active ? scenic.position : swimmer.position, density)
  if (swim && !scenic.active && hasCloseContact()) {
    const bob = swimmer.position.y + depth
    const resolved = moveBody({ pos, vel, depth, verticalSpeed, heading: swimHeading, oldHeading: swimHeading, stage,
      dive: true, dt: 0, ground, oldTilt: bodyTilt, tilt: bodyTilt, ship, submarine, animated: true })
    depth = resolved.depth
    verticalSpeed = resolved.verticalSpeed
    swimmer.position.set(pos.x, bob - depth, pos.z)
    bubbles.position.copy(swimmer.position)
  }

  // Animate surface Starlights + accent active next target star.
  for (let i = 0; i < stars.length; i++) {
    const m = stars[i]
    if (!m.visible) continue
    const isActive = m === activeStar
    m.position.y = 1.65 + wave(m.position.x, m.position.z, t, zone.swell) * 0.63 + Math.sin(t * 2 + i) * 0.22
    m.rotation.y = -yaw
    m.rotation.z = 0.16 * Math.sin(t + i)
    const sc = isActive ? 1.35 + 0.12 * Math.sin(t * 4.2) : 0.94
    const visibility = submarine ? (isActive ? 1 - T.MathUtils.smoothstep(distance(m.position), 8, 16) : 0) : 1
    m.scale.setScalar(sc * visibility)
    for (const part of m.children) part.visible = !scenic.active && visibility > 0.001
    const { haloRing, aura } = m.userData
    haloRing.rotation.z = t * (isActive ? 2.4 : 0.9) + i
    haloRing.rotation.y = t * (isActive ? 1.3 : 0.5)
    haloRing.material.opacity = isActive ? 0.96 : 0.52
    aura.scale.setScalar(isActive ? 6.6 + 0.8 * Math.sin(t * 4) : 4.6)
  }

  updateShimmerRibbon(t, zone.swell, phase === 'sail' && !submarine && !scenic.active)
  updateBursts(dt)

  gate.visible = !scenic.active && phase === 'gate' && (!submarine || distance(gate.position) < 16)
  gateBeam.visible = !submarine
  gate.scale.setScalar(submarine ? 1 - T.MathUtils.smoothstep(distance(gate.position), 10, 16) : 1)
  if (gate.visible) {
    gate.rotation.y = t
    gateRingA.rotation.z = t * 1.4
    gateRingB.rotation.z = -t * 2.1
    gateRingB.position.y = 0.92 + Math.sin(t * 2.8) * 0.22
  }

  // Orbit around the pilot. A shallow swimmer can look below the waves
  // without moving the camera through the seabed or losing the avatar.
  if (!drag?.orbit) {
    lookYaw *= Math.exp(-dt * 5)
    lookPitch *= Math.exp(-dt * 5)
  }
  afloat += ((swim ? 1 : 0) - afloat) * (1 - Math.exp(-dt * 3.5))
  const blend = swim ? afloat : 0
  const orbit = yaw + lookYaw
  const arm = T.MathUtils.lerp(innerWidth < 700 ? 14 : 11, submarine ? 4.15 : 5.35, blend)
  const autoPitch = phase === 'return' ? -0.18 : T.MathUtils.clamp(Math.atan2(-target.y - depth, d + 3) * 0.55, -0.45, 0.42)
  tilt = swim && !auto ? pitch : T.MathUtils.lerp(tilt, auto && swim ? autoPitch : pitch, 1 - Math.exp(-dt * 7))
  const inclination = T.MathUtils.clamp(0.425 - 0.18 * blend + tilt + lookPitch, swim ? -1.12 : 0.1, 1.28)
  cameraPitch += (inclination - cameraPitch) * (1 - Math.exp(-dt * (swim && !auto ? 24 : 11)))
  const radius = arm * Math.cos(cameraPitch)
  // Look past the sub's shoulder, so the hull doesn't hide the illuminated water.
  const shoulder = submarine ? -blend * 1.48 : 0
  const cx = pos.x - Math.sin(orbit) * radius + Math.cos(orbit) * shoulder
  const cz = pos.z + Math.cos(orbit) * radius + Math.sin(orbit) * shoulder
  let height = arm * Math.sin(cameraPitch)
  if (swim) {
    height = computeSwimCameraHeight({
      arm,
      cameraPitch,
      depth,
      groundY: ground(cx, cz) - zone.depth - 3,
      waveY: wave(cx, cz, t, zone.swell),
      blend,
      returning: phase === 'return'
    })
  }
  camera.position.set(cx, height - depth, cz)
  camera.rotation.order = 'YXZ'
  camera.rotation.y = -orbit + Math.atan2(shoulder, radius + 3.7)
  const focusAngle = Math.atan2(height, radius)
  const trim = swim && !auto ? T.MathUtils.clamp(cameraPitch - focusAngle, -0.31, 0.42) * blend : 0
  camera.rotation.x = -focusAngle - trim + T.MathUtils.lerp(0.25, 0.105, blend)

  camera.rotation.z = 0
  if (scenic.active) scenic.restore(camera)
  else if (firstPerson) {
    // Anchor the eye to the actual swimmer or deck. Dampen hull roll to
    // keep the horizon readable without detaching the eye from the boat.
    if (swim) {
      camera.position.copy(swimmer.position)
      camera.position.y += submarine ? .08 : .13
      camera.rotation.set(T.MathUtils.clamp(-tilt-lookPitch,-1.48,1.48), -orbit, 0, 'YXZ')
    } else {
      ship.localToWorld(camera.position.set(-.52,1.49,.31))
      camera.rotation.set(-.116 + ship.rotation.x*.23 - lookPitch, -orbit, ship.rotation.z*.22, 'YXZ')
      ship.userData.helmsman.sailor.visible = false
    }
  }
  arrival = Math.max(0, arrival - dt * 1.45)
  if (!draw) return
  const line = wave(camera.position.x, camera.position.z, t, zone.swell) - camera.position.y
  showCoast(line > 0 ? -1 : stage, t)
  const wet = T.MathUtils.smoothstep(line, -0.68, 0.72)
  const surfacing = phase === 'return' && stage < biomes.length - 1 ? 1 - T.MathUtils.smoothstep(depth, 0, 1.45) : 0
  veil.style.opacity = Math.max(arrival, surfacing, 0.89 * Math.exp(-line * line * 6))
  const abyss = submarine ? wet * T.MathUtils.smoothstep(scenic.active ? -camera.position.y : depth, 0, 6) : 0
  scene.fog.density = T.MathUtils.lerp(submarine ? 0.065 : 0.006, 0.043, wet) + 0.095 * abyss
  ambient.intensity = 2 - 1.91 * abyss
  sun.intensity = 2.3 - 2.25 * abyss
  fogColorScratch.setHex(zone.fog)
  scene.fog.color.setHex(zone.sky).lerp(fogColorScratch, wet)
  scene.background.copy(scene.fog.color)

  updateWater(t, camera, zone, wet, ship, swim ? 0 : vel.length())
  updateDrift(t, stage, camera.position)
  fly(t, stage === 3 && !swim, ship, vel.length(), zone.swell, density)

  $('objective').textContent = { sail: '寻找散落的星光', gate: '驶入金色旋涡', dive: step < pearlCount ? '循星珠潜游' : '唤醒海底遗迹', return: '返回海面' }[phase]
  $('hint').textContent = {
    sail: submarine ? '浓雾航行 · 按小地图偏角转舵，接近后星光显现。' : '沿着星光航线航行，集齐 10 颗星光后解锁下潜。',
    gate: submarine ? '驶入金色旋涡，换乘深海潜水器。' : '靠近金色旋涡中心，自动潜入水下世界。',
    dive: '目标深度 ' + (-target.y).toFixed(1) + ' 米 · ' + (step === pearlCount ? '靠近发光星盘晶石' : submarine ? 'L 探照灯' + (sub.userData.lamp.visible ? '开' : '关') + ' · R 声呐' : '按住左键 + WASD 浮潜 · X 回平'),
    return: '按住左键抬头，按 W 上浮，也可按空格上浮。'
  }[phase]
  $('bar').style.width = (swim ? Math.min(pearlCount, step) * 100 / pearlCount : (10 - remainingCount) * 10) + '%'
  $('count').textContent = swim ? Math.min(pearlCount, step) + ' / ' + pearlCount : (10 - remainingCount) + ' / 10'
  $('progressText').textContent = swim ? '星珠' : '星光'
  $('depthLabel').textContent = swim ? (submarine ? '潜水器' : depth < 1 ? '浮潜' : '水下') : '海面'
  $('depth').innerHTML = depth.toFixed(1) + ' <small>m</small>'

  protect(camera, swim, swimmer, scenic.active)
  if (soundscape && started && !muted && !document.hidden) {
    let proximity = 0, pan = 0
    if (whale) {
      whale.getWorldPosition(whaleOffset).sub(camera.position)
      proximity = (1 - T.MathUtils.smoothstep(whaleOffset.length(), 8, 52)) * (whale.userData.fade ?? 1)
      pan = 0.68 * whaleOffset.normalize().dot(cameraRight.set(1,0,0).applyQuaternion(camera.quaternion))
    }
    soundscape.update({
      stage, wet, proximity, pan, swell: zone.swell,
      swim, scenic: scenic.active, beat: kickPhase,
      pitch: ship.rotation.x, roll: ship.rotation.z,
      range: Math.hypot(d, target.y + depth),
      bearing: cameraRight.set(1,0,0).applyQuaternion(camera.quaternion)
        .dot(whaleOffset.subVectors(target,swimmer.position).normalize())*.73,
      speed: scenic.active ? 0 : vel.length() + (swim ? Math.abs(verticalSpeed) : 0),
      slam: swim || scenic.active ? 0 : ship.userData.slam || 0
    })
  } else if (!started) soundscape?.quiet()
  illuminate(camera, abyss, t)
  const manualVertical = Math.abs((held('shift') - held(' ')) + wheelTrim) > 0.02
  const effectivePitch = !swim
    ? 0
    : (auto || manualVertical)
      ? Math.atan2(verticalSpeed, Math.max(0.35, vel.length()))
      : T.MathUtils.clamp(pitch + lookPitch, -1.28, 1.28)
  if (started && !scenic.active) drawChart({ pos, heading, stage, phase, stars, route: path, target, depth, scan: t - echo, source: pulse.position, pitch: effectivePitch })
  $('action').hidden = !started
  $('action').textContent = auto ? '停止领航' : '自动领航'

  if (gallery) {
    exhibition = opening(renderer, scene, camera, resize, stars, ribbonPoints)
    if (cover) exhibition.table?.setPhoto(cover)
    exhibition(0, false)
    $('start').disabled = false
    $('start').firstElementChild.textContent = '点击进入画中'
    prev = performance.now()
  } else {
    // Suppress only the avatar geometry. Its lights and collision probes stay active.
    const hideBody = firstPerson && swim && !scenic.active
    if (hideBody) swimmer.traverse(hideSurface)
    renderer.render(scene, camera)
    if (hideBody) swimmer.traverse(restoreSurface)
    if (pendingPhoto) {
      pendingPhoto = false
      album.capture(canvas, zone.name + ' · ' + (scenic.active ? '观景' : swim ? '水下' : '海面'))
    }
  }
}
requestAnimationFrame(frame)
import './depthProfile.css'
import './overlay.css'
