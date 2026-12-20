import { speciesNames, speciesInfo, speciesModel } from './species.js'
import { fishGrounds, schoolSlots, groupLimit } from './fishgrounds.js'
import { avoidDiver, displaceDiver, forecastDiver } from './encounters.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { group } from './world.js'
import { biomes } from './biomes.js'
import { ground, getUnderwaterRoute } from './routes.js'
import { addPart, bakeTiered } from './craft.js'

const { sin, cos, PI, atan2, hypot, abs, pow, max, min, sqrt } = Math
const clamp = T.MathUtils.clamp
const smoothstep = T.MathUtils.smoothstep
const hasDOM = typeof document !== 'undefined'

// Keep a fixed world-space circuit until its nearest copy is beyond the fog.
// Each animal crosses its own tile boundary, never the whole population at once.
export function habitatAxis(value, observer) {
  return value + 96 * Math.round((observer - value) / 96)
}

// Smoothly scale/fade habitat-wrapped fauna to zero before the ±48 m wrap seam.
export function habitatFade(x, z, observer, inner = 33, outer = 46.5) {
  return (1 - smoothstep(abs(x - observer.x), inner, outer)) *
    (1 - smoothstep(abs(z - observer.z), inner, outer))
}

// Build homes along the normals of the actual collision-corrected pearl trail.
// Always reserve the entire drift radius, including at bends.
export function habitatHomes(stage, count, stride, drift) {
  const { start, pearls, finish } = getUnderwaterRoute(stage)
  const points = [start, ...pearls, finish]
  const segments = points.slice(1).map((b,i) => new T.Line3(points[i], b))
  const nearest = new T.Vector3()
  const homes = []
  const jelly = stage === 4
  for (let i = 0; i < count; i++) {
    const index = 1 + ((i * stride + 3) % pearls.length)
    const dir = new T.Vector3().subVectors(points[index+1], points[index-1])
    const normal = new T.Vector3(dir.z,0,-dir.x).normalize()
    const side = (i + Math.floor(i / pearls.length)) % 2 ? -1 : 1
    const offset = jelly ? 4.2 + (i * 7 % 5) * .58 + Math.floor(i / 24) * 3.7
      : 3.6 + (i * 3 % 5) * .53 + Math.floor(i / 8) * 3.8
    const home = new T.Vector3()
    for (let j = 0; j < 12; j++) {
      home.copy(points[index]).addScaledVector(normal, side * (offset + j * 1.7))
      home.y += (jelly ? 1.35 : .8) * sin(i * 2.37)
      home.y = clamp(home.y, ground(home.x,home.z) - biomes[stage].depth - 3 + drift + 1.5, -2.2)
      if (segments.every(line => line.closestPointToPoint(home,true,nearest).distanceToSquared(home) > (drift + 1.95)**2)
        && homes.every(p => p.distanceToSquared(home) > (2*drift + 0.3)**2)) break
    }
    homes.push(home)
  }
  return homes
}

const info = {
  ...speciesInfo,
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

// Generate a plate once, on first inspection, using the same anatomy and
// pigments as the live animal. Only the tiny 2D prints are retained per species.
const plates = new Map()
let studio
function modelPlate(name) {
  if (plates.has(name)) return plates.get(name)
  if (!studio) {
    studio = new T.WebGLRenderer({alpha:true,antialias:true})
    studio.setSize(180,110,false)
  }
  const display = new T.Scene()
  const animal = speciesModel(name)
  animal.userData.animate(.25, name === '飞鱼' ? 1 : 0)
  animal.rotation.x = name === '飞鱼' ? .65 : .16
  const light = new T.DirectionalLight(0xffe9bd,2.15)
  light.position.set(3,4,3)
  display.add(animal,light,new T.HemisphereLight(0xf6fcff,0x99bbde,1.8))
  const bounds = new T.Box3().setFromObject(animal)
  const size = bounds.getSize(new T.Vector3())
  const w = Math.max(size.x,size.y*18/11)*.58
  animal.position.sub(bounds.getCenter(new T.Vector3()))
  const camera = new T.OrthographicCamera(-w,w,w*11/18,-w*11/18,.01,10)
  camera.position.z=4
  studio.render(display,camera)
  const print = document.createElement('canvas')
  print.width=180
  print.height=110
  print.getContext('2d').drawImage(studio.domElement,0,0)
  plates.set(name,print)
  animal.children[0].geometry.dispose()
  animal.children[0].material.dispose()
  return print
}
function plate(canvas) {
  const name = canvas.dataset.name
  const c = canvas.getContext('2d')
  if (speciesInfo[name]) return c.drawImage(modelPlate(name),0,0)
  c.save()
  c.clearRect(0, 0, canvas.width, canvas.height)
  // Soft parchment vignette background
  const bg = c.createRadialGradient(90, 55, 10, 90, 55, 92)
  bg.addColorStop(0, 'rgba(255, 245, 218, 0.16)')
  bg.addColorStop(1, 'rgba(12, 32, 54, 0.08)')
  c.fillStyle = bg
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.translate(90, 55)

  if (name === '座头鲸') {
    // Swept notched tail fluke
    c.fillStyle = '#1b3856'
    c.beginPath()
    c.moveTo(42, -2)
    c.quadraticCurveTo(64, -18, 76, -24)
    c.quadraticCurveTo(68, -6, 61, -1)
    c.lineTo(56, 2)
    c.lineTo(62, 5)
    c.quadraticCurveTo(70, 12, 77, 22)
    c.quadraticCurveTo(60, 14, 42, 4)
    c.closePath()
    c.fill()
    // Main arched body + falcate dorsal hump + broad rostrum
    const grad = c.createLinearGradient(0, -24, 0, 22)
    grad.addColorStop(0, '#183452')
    grad.addColorStop(0.55, '#2b5478')
    grad.addColorStop(0.75, '#b8d3dc')
    grad.addColorStop(1, '#d3e4ea')
    c.fillStyle = grad
    c.beginPath()
    c.moveTo(-74, 2)
    c.quadraticCurveTo(-52, -14, -18, -17)
    c.quadraticCurveTo(8, -18, 20, -14)
    c.quadraticCurveTo(26, -22, 30, -19)
    c.quadraticCurveTo(29, -11, 35, -7)
    c.quadraticCurveTo(46, -4, 52, -1)
    c.lineTo(52, 4)
    c.quadraticCurveTo(36, 10, 16, 14)
    c.quadraticCurveTo(-18, 21, -56, 15)
    c.quadraticCurveTo(-72, 11, -74, 2)
    c.closePath()
    c.fill()
    // Ventral rorqual throat pleats
    c.strokeStyle = '#6b8da0'
    c.lineWidth = 1
    for (let i = 0; i < 6; i++) {
      c.beginPath()
      c.moveTo(-66 + i * 2, 7 + i * 1.6)
      c.quadraticCurveTo(-30, 14 + i * 1.4, 8 - i * 3, 12 + i * 0.6)
      c.stroke()
    }
    // Rostral tubercles
    c.fillStyle = '#4c718c'
    for (let i = 0; i < 5; i++) {
      c.beginPath()
      c.arc(-67 + i * 7, -3 - i * 1.6, 1.8, 0, 2 * PI)
      c.fill()
    }
    // Long scalloped pectoral flipper
    c.fillStyle = '#cbe0e7'
    c.strokeStyle = '#1b3856'
    c.lineWidth = 1.2
    c.beginPath()
    c.moveTo(-22, 8)
    c.bezierCurveTo(-16, 22, 6, 36, 26, 38)
    c.bezierCurveTo(18, 28, 4, 16, -8, 7)
    c.closePath()
    c.fill()
    c.stroke()
    // Eye
    c.fillStyle = '#06101c'
    c.beginPath()
    c.arc(-40, 1, 2.3, 0, 2 * PI)
    c.fill()
  } else if (name === '绿海龟') {
    // Swept hydrofoil front flippers & rear rudder flippers
    c.fillStyle = '#618548'
    c.strokeStyle = '#2d4522'
    c.lineWidth = 1.1
    for (const s of [-1, 1]) {
      // Front hydrofoil
      c.beginPath()
      c.moveTo(-22, s * 14)
      c.bezierCurveTo(-10, s * 38, 12, s * 46, 22, s * 40)
      c.bezierCurveTo(10, s * 32, 0, s * 22, -6, s * 16)
      c.closePath()
      c.fill(); c.stroke()
      // Rear rudder
      c.beginPath()
      c.moveTo(28, s * 10)
      c.quadraticCurveTo(45, s * 23, 52, s * 17)
      c.quadraticCurveTo(44, s * 8, 34, s * 5)
      c.closePath()
      c.fill(); c.stroke()
    }
    // Neck & sculpted head with bilateral eyes
    c.fillStyle = '#739856'
    c.beginPath()
    c.ellipse(-48, 0, 16, 10, 0, 0, 2 * PI)
    c.fill(); c.stroke()
    c.fillStyle = '#08121a'
    for (const s of [-1, 1]) {
      c.beginPath(); c.arc(-53, s * 5.2, 2.1, 0, 2 * PI); c.fill()
    }
    // Heart-shaped domed carapace
    c.fillStyle = '#3d5d2b'
    c.beginPath()
    c.moveTo(-36, 0)
    c.bezierCurveTo(-34, -26, 6, -32, 34, -14)
    c.quadraticCurveTo(46, -5, 48, 0)
    c.quadraticCurveTo(46, 5, 34, 14)
    c.bezierCurveTo(6, 32, -34, 26, -36, 0)
    c.closePath()
    c.fill()
    c.strokeStyle = '#243519'
    c.lineWidth = 1.5
    c.stroke()
    // 5 hexagonal vertebral scutes + 4 pairs costal sunburst scutes
    c.fillStyle = '#8da74c'
    for (let i = 0; i < 5; i++) {
      const cx = -23 + i * 14
      c.beginPath()
      c.ellipse(cx, 0, 6.2, 7.2 - abs(i - 2) * 0.9, 0, 0, 2 * PI)
      c.fill(); c.stroke()
    }
    c.fillStyle = '#6f8e3d'
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const cx = -16 + i * 14.5
        c.beginPath()
        c.ellipse(cx, s * (13.5 - abs(i - 1.5) * 1.8), 6.4, 5.8, s * 0.15, 0, 2 * PI)
        c.fill(); c.stroke()
      }
    }
  } else if (name === '蝠鲼') {
    // Tapered whip tail
    c.strokeStyle = '#142d4a'
    c.lineWidth = 2.6
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(24, 0)
    c.quadraticCurveTo(50, -3, 76, 3)
    c.stroke()
    // Paired pelvic fins
    c.fillStyle = '#24476b'
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(16, s * 4)
      c.quadraticCurveTo(30, s * 13, 35, s * 7)
      c.quadraticCurveTo(28, s * 3, 20, s * 2)
      c.closePath()
      c.fill()
    }
    // Swept diamond pectoral hydrofoil wings
    c.fillStyle = '#112a48'
    c.beginPath()
    c.moveTo(-36, -12)
    c.quadraticCurveTo(-18, -22, 6, -46)
    c.quadraticCurveTo(10, -24, 24, -4)
    c.lineTo(24, 4)
    c.quadraticCurveTo(10, 24, 6, 46)
    c.quadraticCurveTo(-18, 22, -36, 12)
    c.closePath()
    c.fill()
    // Symmetrical bi-lobed pale shoulder chevrons
    c.fillStyle = '#d8f1f4'
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(-26, s * 5)
      c.quadraticCurveTo(-12, s * 12, -2, s * 24)
      c.quadraticCurveTo(-8, s * 22, -16, s * 17)
      c.quadraticCurveTo(-24, s * 13, -29, s * 9)
      c.closePath()
      c.fill()
    }
    // Curled cephalic horn lobes + dark eyes
    c.strokeStyle = '#8db4c6'
    c.lineWidth = 3.5
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(-34, s * 10)
      c.quadraticCurveTo(-48, s * 14, -58, s * 10)
      c.stroke()
      c.fillStyle = '#07111d'
      c.beginPath(); c.arc(-36, s * 12, 2.2, 0, 2 * PI); c.fill()
    }
  } else if (name === '太平洋黄金水母') {
    // 20 fine marginal tentacles
    c.strokeStyle = 'rgba(255, 198, 108, 0.72)'
    c.lineWidth = 1.1
    for (let j = -5; j <= 5; j++) {
      c.beginPath()
      for (let k = 0; k <= 16; k++) {
        const u = k / 16
        const x = j * 6.5 + sin(u * 6.5 + j) * 4.5
        const y = -10 + u * 58
        if (k === 0) c.moveTo(x, y); else c.lineTo(x, y)
      }
      c.stroke()
    }
    // 4 broad ruffled spiraled ribbon oral arms
    for (let arm = -1.5; arm <= 1.5; arm += 1) {
      c.strokeStyle = arm === -0.5 || arm === 0.5 ? '#ffbe62' : '#ff983d'
      c.lineWidth = 5.2
      c.beginPath()
      for (let k = 0; k <= 20; k++) {
        const u = k / 20
        const x = arm * 8 + sin(u * 11 + arm * 1.4) * 7.5
        const y = -12 + u * 54
        if (k === 0) c.moveTo(x, y); else c.lineTo(x, y)
      }
      c.stroke()
    }
    // Scalloped translucent amber-gold dome
    const bellGrad = c.createRadialGradient(-8, -28, 4, 0, -18, 42)
    bellGrad.addColorStop(0, 'rgba(255, 240, 178, 0.92)')
    bellGrad.addColorStop(0.55, 'rgba(255, 152, 42, 0.78)')
    bellGrad.addColorStop(1, 'rgba(220, 96, 22, 0.92)')
    c.fillStyle = bellGrad
    c.beginPath()
    c.moveTo(-38, -10)
    c.bezierCurveTo(-38, -48, 38, -48, 38, -10)
    for (let s = 8; s >= -8; s--) {
      const lx = (s / 8) * 38
      const ly = -10 + (s % 2 === 0 ? 3.5 : -1.5)
      c.lineTo(lx, ly)
    }
    c.closePath()
    c.fill()
    // 4-lobed horseshoe gonads visible inside translucent upper dome
    c.strokeStyle = '#ff6d18'
    c.lineWidth = 3.2
    for (const gx of [-14, -5, 5, 14]) {
      c.beginPath()
      c.arc(gx, -22, 5.2, PI * 0.9, PI * 2.1)
      c.stroke()
    }
  } else if (name === '海马') {
    // Upright S-curved armored seahorse with coiled prehensile tail
    c.strokeStyle = '#f3a634'
    c.lineWidth = 9.5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(-2, -26)
    c.bezierCurveTo(-12, -12, 12, -4, 4, 14)
    c.bezierCurveTo(-4, 28, -2, 42, 12, 42)
    c.bezierCurveTo(22, 42, 22, 30, 13, 30)
    c.stroke()
    // Bony armor rings
    c.strokeStyle = '#b45c16'
    c.lineWidth = 1.2
    for (let i = 0; i < 11; i++) {
      const y = -16 + i * 5.2
      c.beginPath(); c.moveTo(-5, y); c.lineTo(8, y); c.stroke()
    }
    // Fluttering fan dorsal fin
    c.fillStyle = 'rgba(255, 222, 132, 0.85)'
    c.beginPath()
    c.moveTo(-6, -4); c.lineTo(-22, -10); c.lineTo(-20, 8); c.lineTo(-5, 6); c.closePath()
    c.fill()
    // Equine head + flared pipette snout + coronet crown + eye
    c.fillStyle = '#f8b948'
    c.beginPath()
    c.ellipse(2, -28, 12, 9, -0.2, 0, 2 * PI)
    c.fill()
    c.strokeStyle = '#f8b948'
    c.lineWidth = 4.5
    c.beginPath(); c.moveTo(10, -28); c.lineTo(31, -24); c.stroke()
    // Coronet crown
    c.fillStyle = '#d97c1e'
    c.beginPath()
    c.moveTo(-6, -34); c.lineTo(-9, -43); c.lineTo(-2, -37); c.lineTo(2, -44); c.lineTo(6, -35)
    c.closePath(); c.fill()
    c.fillStyle = '#0e1326'
    c.beginPath(); c.arc(4, -30, 2.6, 0, 2 * PI); c.fill()
  } else if (name === '草海龙') {
    // Sleek horizontal arched leafy seadragon with branching golden-olive kelp fronds
    c.strokeStyle = '#dea436'
    c.lineWidth = 6.5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(-64, 6)
    c.bezierCurveTo(-34, 8, -14, -14, 14, -10)
    c.bezierCurveTo(28, -8, 38, -2, 48, -6)
    c.stroke()
    // Long slender pipette snout
    c.lineWidth = 3.2
    c.beginPath(); c.moveTo(46, -6); c.lineTo(72, -3); c.stroke()
    // Eye
    c.fillStyle = '#0c1424'
    c.beginPath(); c.arc(44, -9, 2.4, 0, 2 * PI); c.fill()
    // 14 branching golden-ochre & olive kelp-leaf appendages
    const leaves = [
      [34, -12, -0.6, -16], [20, -14, -0.3, -22], [4, -14, 0.2, -24], [-14, -10, 0.4, -20],
      [-32, -2, 0.6, -16], [-48, 3, 0.8, -12],
      [26, -2, -0.5, 18], [8, 2, -0.2, 24], [-10, 4, 0.2, 22], [-28, 8, 0.5, 18], [-44, 10, 0.7, 14]
    ]
    for (let i = 0; i < leaves.length; i++) {
      const [lx, ly, ang, len] = leaves[i]
      c.save()
      c.translate(lx, ly)
      c.rotate(ang)
      c.strokeStyle = '#9b7b28'
      c.lineWidth = 1.4
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, len); c.stroke()
      c.fillStyle = i % 2 ? '#8cb648' : '#ebb83c'
      c.beginPath()
      c.ellipse(0, len * 0.75, 4.5, abs(len) * 0.42, 0.25, 0, 2 * PI)
      c.fill()
      c.beginPath()
      c.ellipse(4, len * 0.5, 3.2, abs(len) * 0.28, -0.4, 0, 2 * PI)
      c.fill()
      c.restore()
    }
  } else if (name === '小丑鱼') {
    // Deep rounded clownfish with 3 crisp black-edged white anatomical bands & rounded fan fins
    // Rounded fan caudal fin + dorsal + anal + pectoral fins with black rim
    const drawFin = (pts) => {
      c.fillStyle = '#f86818'; c.strokeStyle = '#12141a'; c.lineWidth = 2.2
      c.beginPath()
      pts.forEach(([x, y], idx) => (idx === 0 ? c.moveTo(x, y) : c.lineTo(x, y)))
      c.closePath(); c.fill(); c.stroke()
    }
    drawFin([[36, 0], [64, -18], [70, 0], [64, 18]]) // rounded fan tail
    drawFin([[-22, -16], [-6, -34], [24, -28], [32, -12]]) // dorsal fin
    drawFin([[2, 16], [14, 30], [32, 24], [30, 12]]) // anal fin
    // Rounded orange body
    c.fillStyle = '#fb6916'
    c.beginPath()
    c.ellipse(-6, 0, 48, 25, 0, 0, 2 * PI)
    c.fill()
    // 3 crisp black-edged white bands clipped to body
    c.save()
    c.beginPath(); c.ellipse(-6, 0, 48, 25, 0, 0, 2 * PI); c.clip()
    for (const bx of [-30, -3, 27]) {
      c.fillStyle = '#12141a'
      c.beginPath(); c.ellipse(bx, 0, 7.5, 29, 0.14, 0, 2 * PI); c.fill()
      c.fillStyle = '#ffffff'
      c.beginPath(); c.ellipse(bx, 0, 5.2, 28, 0.14, 0, 2 * PI); c.fill()
    }
    c.restore()
    // Pectoral fin + eye
    drawFin([[-16, 4], [-2, 16], [-18, 20]])
    c.fillStyle = '#ffd670'; c.beginPath(); c.arc(-38, -5, 4.2, 0, 2 * PI); c.fill()
    c.fillStyle = '#08101a'; c.beginPath(); c.arc(-38, -5, 2.5, 0, 2 * PI); c.fill()
  } else if (name === '沙丁鱼') {
    // Sleek silver torpedo with metallic teal-indigo back & deeply forked swallowtail
    c.fillStyle = '#7ea8be'
    // Forked swallowtail
    c.beginPath()
    c.moveTo(42, 0); c.lineTo(74, -21); c.lineTo(58, 0); c.lineTo(74, 21); c.closePath(); c.fill()
    // Dorsal, anal, pelvic fins
    c.beginPath(); c.moveTo(-8, -12); c.lineTo(6, -26); c.lineTo(16, -12); c.closePath(); c.fill()
    c.beginPath(); c.moveTo(16, 11); c.lineTo(28, 20); c.lineTo(34, 10); c.closePath(); c.fill()
    // Torpedo body gradient
    const g = c.createLinearGradient(0, -16, 0, 16)
    g.addColorStop(0, '#0d3b5c'); g.addColorStop(0.38, '#4696b4'); g.addColorStop(0.52, '#d8eef4'); g.addColorStop(1, '#eef8fa')
    c.fillStyle = g
    c.beginPath(); c.ellipse(-6, 0, 54, 14, 0, 0, 2 * PI); c.fill()
    // Gill operculum arc & swept pectoral fin
    c.strokeStyle = '#38647c'; c.lineWidth = 1.4
    c.beginPath(); c.arc(-28, 0, 10, -0.7, 0.9); c.stroke()
    c.fillStyle = 'rgba(180, 220, 232, 0.85)'
    c.beginPath(); c.moveTo(-24, 4); c.lineTo(-4, 18); c.lineTo(-14, 16); c.closePath(); c.fill()
    c.fillStyle = '#071422'; c.beginPath(); c.arc(-44, -2, 3.2, 0, 2 * PI); c.fill()
  } else if (name === '射水鱼') {
    // Flat-backed archerfish with upturned snout & 5 dark vertical wedge bars
    c.fillStyle = '#9aa88a'
    c.beginPath(); c.moveTo(40, 0); c.lineTo(68, -16); c.lineTo(62, 0); c.lineTo(68, 16); c.closePath(); c.fill()
    c.beginPath(); c.moveTo(8, -11); c.lineTo(26, -23); c.lineTo(34, -9); c.closePath(); c.fill()
    c.beginPath(); c.moveTo(4, 14); c.lineTo(24, 24); c.lineTo(36, 10); c.closePath(); c.fill()
    // Flat dorsal silhouette + upturned mouth
    const g = c.createLinearGradient(0, -14, 0, 20)
    g.addColorStop(0, '#6a7446'); g.addColorStop(0.35, '#d7ddc4'); g.addColorStop(1, '#eef0e2')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(-58, -8)
    c.lineTo(32, -10)
    c.quadraticCurveTo(46, -6, 46, 0)
    c.quadraticCurveTo(36, 16, -2, 18)
    c.quadraticCurveTo(-36, 16, -58, -8)
    c.closePath()
    c.fill()
    // 5 bold dark vertical wedge bars descending from the flat back
    c.fillStyle = '#18242e'
    for (let i = 0; i < 5; i++) {
      const bx = -36 + i * 16.5
      c.beginPath()
      c.moveTo(bx - 4.5, -10)
      c.lineTo(bx + 4.5, -10)
      c.lineTo(bx + 1.2, 5 - i * 0.6)
      c.closePath()
      c.fill()
    }
    c.fillStyle = '#071018'; c.beginPath(); c.arc(-41, -3, 3.2, 0, 2 * PI); c.fill()
  } else {
    // 灯笼鱼: midnight-indigo body, large reflective eye, forked tail, glowing cyan-teal ventral photophore beads
    c.fillStyle = '#1c3058'
    c.beginPath(); c.moveTo(38, 0); c.lineTo(68, -20); c.lineTo(54, 0); c.lineTo(68, 20); c.closePath(); c.fill()
    c.beginPath(); c.moveTo(-10, -14); c.lineTo(6, -27); c.lineTo(14, -12); c.closePath(); c.fill()
    c.beginPath(); c.moveTo(6, 13); c.lineTo(22, 23); c.lineTo(30, 10); c.closePath(); c.fill()
    const g = c.createLinearGradient(0, -18, 0, 18)
    g.addColorStop(0, '#09142c'); g.addColorStop(0.55, '#162d5a'); g.addColorStop(1, '#0b1c3c')
    c.fillStyle = g
    c.beginPath(); c.ellipse(-6, 0, 48, 17, 0, 0, 2 * PI); c.fill()
    // Large reflective deep-sea eye
    c.fillStyle = '#92d8f0'; c.beginPath(); c.arc(-36, -3, 6.2, 0, 2 * PI); c.fill()
    c.fillStyle = '#040914'; c.beginPath(); c.arc(-36, -3, 3.8, 0, 2 * PI); c.fill()
    c.fillStyle = '#e0ffff'; c.beginPath(); c.arc(-38, -5, 1.3, 0, 2 * PI); c.fill()
    // Glowing cyan-teal ventral photophore bead rows
    for (let i = 0; i < 8; i++) {
      const px = -30 + i * 8.5
      const py = 10 - abs(i - 3.5) * 0.9
      c.fillStyle = 'rgba(40, 255, 240, 0.35)'
      c.beginPath(); c.arc(px, py, 4.4, 0, 2 * PI); c.fill()
      c.fillStyle = '#56fff2'
      c.beginPath(); c.arc(px, py, 2.0, 0, 2 * PI); c.fill()
    }
  }
  c.restore()
}

function refresh() {
  if (!book || !toggle) return
  toggle.textContent = '生物图鉴'
  toggle.dataset.keycap = seen.size + '/' + Object.keys(info).length
  toggle.title = '生物图鉴 · B'
  book.innerHTML = '<button id="closeBook">关闭 ×</button><h2>海洋生物图鉴</h2><p>靠近生物，自动记录观察。</p>' + biomes.map((zone,stage) => '<h3>' + zone.name + '</h3>' + [...zone.species,...speciesNames[stage]].map(name => seen.has(name) ? '<p><canvas width="180" height="110" data-name="' + name + '"></canvas><b>' + name + '</b>　' + info[name] + '</p>' : '<p>◇　尚未发现</p>').join('')).join('')
  if (book.open) book.querySelectorAll('canvas').forEach(plate)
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
    toggle.onclick = () => {
      if (book.open) return book.close()
      book.showModal()
      book.querySelectorAll('canvas').forEach(plate)
    }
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

function wrapAngle(a) {
  return atan2(sin(a), cos(a))
}

// ============================================================================
// SPEC 1: HUMPBACK WHALE (Megaptera novaeangliae) — <= 6 draw calls
// ============================================================================

function whaleTorsoSurface(u, theta) {
  const z = -5.55 + u * 7.10
  // Broad slightly flattened rostrum tapering smoothly to muscular thorax & caudal root
  let rx, ryTop, ryBot, yc
  if (u < 0.42) {
    const f = u / 0.42
    const bow = pow(sin(f * PI * 0.5), 0.58)
    rx = 0.04 + 1.54 * bow
    ryTop = 0.03 + 1.04 * pow(f, 0.72)
    ryBot = 0.04 + 1.38 * pow(sin(f * PI * 0.5), 0.62)
    yc = 0.14 * (1 - f)
  } else {
    const f = (u - 0.42) / 0.58
    const aft = cos(f * PI * 0.43)
    rx = 0.90 + 0.68 * pow(aft, 1.35)
    ryTop = 0.72 + 0.35 * pow(aft, 1.15)
    ryBot = 0.78 + 0.64 * pow(aft, 1.45)
    yc = 0.02 * f
  }
  // Close nose pole cleanly at u = 0
  const tipPinch = smoothstep(u, 0, 0.025)
  rx *= 0.02 + 0.98 * tipPinch
  ryTop *= 0.02 + 0.98 * tipPinch
  ryBot *= 0.02 + 0.98 * tipPinch

  const st = sin(theta)
  const ct = cos(theta)
  const ry = ct >= 0 ? ryTop : ryBot

  // Subtle dorsal arch + authentic fleshy dorsal hump around z = +0.65 (u = 0.87)
  const dorsalHump = 0.19 * Math.exp(-pow((u - 0.87) / 0.075, 2)) * pow(max(0, ct), 3)
  // Twin blowhole splashguard ridge + twin nasal slits at z ≈ -3.2 (u ≈ 0.33)
  const blowEnv = Math.exp(-pow((u - 0.33) / 0.042, 2)) * smoothstep(ct, 0.80, 0.97)
  const nostrilSlit = Math.exp(-pow((abs(st) - 0.13) / 0.055, 2))
  const blowBump = blowEnv * (0.085 - 0.115 * nostrilSlit)

  // Chin knob / mandibular boss near snout tip underside
  const chinKnob = 0.11 * Math.exp(-pow((u - 0.07) / 0.045, 2)) * pow(max(0, -ct), 2.5)

  // Arched rorqual jawline / mouthline crease along head flanks (z = -5.4 .. -2.9)
  const jawU = clamp((u - 0.02) / 0.34, 0, 1)
  const jawCenterCt = 0.10 - 0.16 * sin(jawU * PI)
  const jawCrease = (u > 0.015 && u < 0.38)
    ? Math.exp(-pow((ct - jawCenterCt) / 0.085, 2)) * smoothstep(abs(st), 0.58, 0.86) * sin(jawU * PI)
    : 0

  // 18 ventral rorqual throat pleats sculpted into ventral throat (z = -5.1 .. -0.3, u = 0.06..0.74)
  const throatU = smoothstep(u, 0.06, 0.14) * (1 - smoothstep(u, 0.62, 0.74))
  const throatV = smoothstep(-ct, 0.12, 0.42)
  const throatMask = throatU * throatV
  const ventralAngle = theta - PI // [-PI, PI], 0 at bottom
  const pleatWave = cos(ventralAngle * 38) // ~18 ridges/troughs across ventral throat
  const pleatTrough = (0.5 - 0.5 * pleatWave) * throatMask
  const pleatDepth = -0.046 * pleatTrough

  const x = rx * st * (1 - 0.055 * jawCrease)
  const y = yc + ry * ct + dorsalHump + blowBump - chinKnob + pleatDepth * max(0, -ct)
  return { x, y, z, ct, st, u, jawCrease, pleatTrough, throatMask, blowEnv, nostrilSlit }
}

function createWhaleTorsoGeometry() {
  const Nu = 36
  const Nv = 28
  const stride = Nv + 1
  const positions = []
  const colors = []
  const indices = []

  const cDorsal = new T.Color(0x1b3856)
  const cMidFlank = new T.Color(0x3a6180)
  const cBelly = new T.Color(0xc2d8df)
  const cPleatDark = new T.Color(0x6b8da0)
  const cJaw = new T.Color(0x0d1e32)
  const col = new T.Color()

  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu
    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI
      const s = whaleTorsoSurface(u, theta)
      positions.push(s.x, s.y, s.z)

      // Slate-navy dorsal countershading blending into mottled pale flanks & pleated cream belly
      const bellyMix = smoothstep(-s.ct, -0.05, 0.45)
      const mottle = 0.5 + 0.5 * sin(u * 23 + s.st * 7.5) * cos(u * 13 - s.ct * 5)
      col.copy(cDorsal).lerp(cMidFlank, smoothstep(-s.ct, -0.25, 0.25) * (0.45 + 0.35 * mottle))
      col.lerp(cBelly, bellyMix * (0.82 + 0.18 * mottle))
      // Ventral rorqual throat pleat ridge/trough contrast
      if (s.throatMask > 0.01) {
        col.lerp(cPleatDark, s.pleatTrough * 0.85)
      }
      // Jawline & blowhole dark crease accent
      col.lerp(cJaw, max(s.jawCrease * 0.72, s.blowEnv * s.nostrilSlit * 0.78))
      colors.push(col.r, col.g, col.b)
    }
  }

  // Smooth rounded rear dome cap (4 extra rings tucked inside peduncle root z = 1.55..1.74)
  // so pitching peduncle never reveals a hollow interior.
  const capRings = 4
  for (let k = 1; k <= capRings; k++) {
    const f = k / capRings
    const phi = f * PI * 0.5
    const rScale = max(0.005, cos(phi))
    const zCap = 1.55 + 0.19 * sin(phi)
    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI
      const s = whaleTorsoSurface(1, theta)
      positions.push(s.x * rScale, 0.02 + (s.y - 0.02) * rScale, zCap)
      col.copy(cDorsal).lerp(cMidFlank, smoothstep(-s.ct, -0.25, 0.25) * 0.45)
      col.lerp(cBelly, smoothstep(-s.ct, -0.05, 0.45) * 0.65)
      colors.push(col.r, col.g, col.b)
    }
  }

  const totalRings = Nu + capRings
  for (let i = 0; i < totalRings; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      indices.push(a, b, c, a, c, d)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Sculpted falcate humpback dorsal fin mounted seamlessly on the dorsal hump (z ≈ +0.65).
function createWhaleDorsalFinGeo() {
  const shape = new T.Shape()
  shape.moveTo(-0.55, 0)
  shape.bezierCurveTo(-0.22, 0.14, 0.02, 0.34, 0.22, 0.46)
  shape.bezierCurveTo(0.18, 0.26, 0.28, 0.14, 0.54, 0)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.14,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 2
  })
  geo.translate(0, 0, -0.07)
  geo.rotateY(-PI / 2)
  geo.computeVertexNormals()
  return geo
}

// Shoulder-pivoted cambered hydrofoil pectoral flipper with 9 leading-edge scalloped tubercles.
function createWhaleFlipperGeometry(sign) {
  const Nu = 28
  const Nv = 14
  const stride = Nv + 1
  const positions = []
  const colors = []
  const indices = []

  const cDorsal = new T.Color(0x1b3856)
  const cVentral = new T.Color(0xd6e6ec)
  const cMottle = new T.Color(0xc5dce4)
  const cTubercle = new T.Color(0x88a8ba)
  const col = new T.Color()

  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu // 0 inside shoulder root -> 1 wingtip (~3.4m span)
    const x = sign * (-0.22 + u * 3.38)
    // Graceful backward sweep + gentle downward arch
    const zCenter = -0.10 + 1.88 * pow(u, 1.18) - 0.18 * sin(u * PI)
    const yCenter = -0.08 * pow(u, 1.4) + 0.06 * sin(u * PI)
    // Authentic slender paddle chord profile tapering cleanly to tip
    const tipClose = sin(min(1, (1 - u) * 7) * PI * 0.5)
    const halfChord = (0.48 * (0.58 + 0.42 * sin(pow(u, 0.65) * PI)) * (1 - 0.58 * u) + 0.02) * (0.06 + 0.94 * tipClose)
    const halfThick = (0.14 * (1 - 0.72 * pow(u, 0.85))) * (0.08 + 0.92 * tipClose)
    // 9 prominent leading-edge scalloped tubercle knobs along span (u = 0.14 .. 0.94)
    const tubMask = smoothstep(u, 0.12, 0.22) * (1 - smoothstep(u, 0.90, 0.98))
    const tubBump = 0.095 * pow(max(0, sin(u * 9 * PI)), 1.6) * tubMask

    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI // 0 = trailing (+Z), PI = leading (-Z), PI/2 = dorsal (+Y)
      const ct = cos(theta)
      const st = sin(theta)
      // Cambered hydrofoil cross-section + scalloped leading edge bulge around theta = PI (ct = -1)
      const leadMask = pow(max(0, -ct), 3.2)
      const z = zCenter + halfChord * ct - tubBump * leadMask
      const camber = 0.025 * (1 - ct * ct) * (1 - u * 0.6)
      const y = yCenter + halfThick * st + camber
      positions.push(x, y, z)

      const mottle = smoothstep(sin(u * 14 + ct * 3.5) * cos(u * 7.5 - st * 2), 0.05, 0.65)
      if (st >= 0) {
        // Dark slate-navy dorsal surface with pale mottled patches & light tubercle tips
        col.copy(cDorsal).lerp(cMottle, mottle * 0.34 + smoothstep(u, 0.76, 0.98) * 0.25)
        col.lerp(cTubercle, leadMask * tubMask * 0.75)
      } else {
        // Mottled creamy-white ventral surface
        col.copy(cVentral).lerp(cDorsal, smoothstep(abs(ct), 0.78, 1.0) * 0.38 * (1 - mottle * 0.5))
      }
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let i = 0; i < Nu; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      if (sign > 0) indices.push(a, b, c, a, c, d)
      else indices.push(a, c, b, a, d, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Watertight dome-capped laterally compressed caudal peduncle loft segment along +Z.
function createWhaleTailSegmentGeo(zStart, zEnd, rx0, ry0, rx1, ry1, keel0 = 0.04, keel1 = 0.14) {
  const Nu = 14
  const Nv = 18
  const capRings = 3
  const stride = Nv + 1
  const positions = []
  const colors = []
  const indices = []
  const cDorsal = new T.Color(0x1b3856)
  const cVentral = new T.Color(0x88aab8)
  const col = new T.Color()

  function pushRing(z, rx, ry, keelAmp) {
    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI
      const st = sin(theta), ct = cos(theta)
      const keel = 1 + keelAmp * pow(abs(ct), 4)
      positions.push(rx * st, ry * ct * keel, z)
      col.copy(cDorsal).lerp(cVentral, smoothstep(-ct, 0.25, 0.92) * 0.72)
      colors.push(col.r, col.g, col.b)
    }
  }

  // Front dome cap (smoothly closes ball-joint end inside parent segment)
  for (let k = capRings; k >= 1; k--) {
    const phi = (k / capRings) * PI * 0.5
    const rScale = max(0.006, cos(phi))
    pushRing(zStart - 0.11 * sin(phi), rx0 * rScale, ry0 * rScale, keel0)
  }

  // Main lofted caudal keel segment
  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu
    const z = zStart + u * (zEnd - zStart)
    const rx = rx0 + (rx1 - rx0) * u
    const ry = ry0 + (ry1 - ry0) * u
    const keelAmp = keel0 + (keel1 - keel0) * u
    pushRing(z, rx, ry, keelAmp)
  }

  // Rear dome cap (smoothly closes ball-joint end inside child segment / fluke root)
  for (let k = 1; k <= capRings; k++) {
    const phi = (k / capRings) * PI * 0.5
    const rScale = max(0.006, cos(phi))
    pushRing(zEnd + 0.09 * sin(phi), rx1 * rScale, ry1 * rScale, keel1)
  }

  const totalRings = Nu + capRings * 2
  for (let i = 0; i < totalRings; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      indices.push(a, b, c, a, c, d)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Swept crescent humpback tail flukes (~4.4m wingspan) with sharp median notch & serrated trailing edge.
function createWhaleFlukeGeometry() {
  const Nx = 40
  const Nz = 12
  const colsPerRow = Nx + 1
  const surfVerts = (Nx + 1) * (Nz + 1)
  const positions = new Float32Array(surfVerts * 2 * 3)
  const colors = new Float32Array(surfVerts * 2 * 3)
  const indices = []

  const cDorsal = new T.Color(0x183452)
  const cVentral = new T.Color(0xdbe9ee)
  const cVentralDark = new T.Color(0x214162)
  const col = new T.Color()

  for (let surface = 0; surface < 2; surface++) {
    const isTop = surface === 0
    const offset = surface * surfVerts
    for (let iz = 0; iz <= Nz; iz++) {
      const v = iz / Nz // 0 leading edge -> 1 trailing edge
      const chordEnv = sin(pow(v, 0.72) * PI)
      for (let ix = 0; ix <= Nx; ix++) {
        const sx = (ix / Nx) * 2 - 1 // -1..+1
        const edge = abs(sx)
        const x = sx * 2.22 // ~4.44m full wingspan
        const zLead = -0.14 + 0.98 * pow(edge, 1.24)
        // Sharp median notch at x = 0 + subtle scalloped/serrated trailing edge
        const medianNotch = 0.29 * Math.exp(-edge * edge * 130)
        const serration = 0.044 * sin(edge * 22 * PI) * smoothstep(edge, 0.08, 0.82) * (1 - smoothstep(edge, 0.85, 0.98))
        const zTrail = 0.86 + 0.34 * sin(edge * PI * 0.75) - 0.38 * pow(edge, 1.9) - medianNotch + serration
        const z = zLead + v * max(0.01, zTrail - zLead)
        const halfThick = (0.145 * Math.exp(-edge * edge * 20) + 0.055 * (1 - edge)) * chordEnv
        const y = isTop ? halfThick : -halfThick * 0.88

        const idx = offset + iz * colsPerRow + ix
        positions[idx * 3] = x
        positions[idx * 3 + 1] = y
        positions[idx * 3 + 2] = z

        if (isTop) {
          col.copy(cDorsal)
        } else {
          // Authentic mottled white/slate ventral fluke ID pattern
          const blotch = smoothstep(sin(edge * 16 + v * 5) * cos(sx * 9 - v * 7), -0.1, 0.55)
          const edgeDark = smoothstep(v, 0.72, 1.0) * 0.65 + smoothstep(edge, 0.78, 1.0) * 0.55
          col.copy(cVentral).lerp(cVentralDark, clamp(blotch * 0.38 + edgeDark, 0, 0.88))
        }
        colors[idx * 3] = col.r
        colors[idx * 3 + 1] = col.g
        colors[idx * 3 + 2] = col.b
      }
    }
    for (let iz = 0; iz < Nz; iz++) {
      for (let ix = 0; ix < Nx; ix++) {
        const a = offset + iz * colsPerRow + ix
        const b = a + 1
        const c = a + colsPerRow + 1
        const d = a + colsPerRow
        if (isTop) indices.push(a, d, c, a, c, b)
        else indices.push(a, c, d, a, b, c)
      }
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function whale(g) {
  g.rotation.order = 'YXZ'

  // 1. Torso + head + falcate dorsal fin + rostral/mandibular tubercles + recessed eyes -> 1 baked skin draw call
  const torso = group(g)
  addPart(torso, createWhaleTorsoGeometry(), 0xffffff, 0, 0, 0, 'skin')
  addPart(torso, createWhaleDorsalFinGeo(), 0x1a3654, 0, 0.78, 0.64, 'skin')

  // Sculpted rostral tubercles (midline + left/right jaw margins) & mandibular chin tubercles
  for (let j = 0; j < 6; j++) {
    const u = 0.045 + j * 0.048
    const mid = whaleTorsoSurface(u, 0)
    const tm = addPart(torso, new T.SphereGeometry(0.068, 8, 6), 0x3b5c76, mid.x, mid.y + 0.02, mid.z, 'skin')
    tm.scale.set(1.05, 0.72, 1.25)
    for (const s of [-1, 1]) {
      const lat = whaleTorsoSurface(u, s * 0.88)
      const tl = addPart(torso, new T.SphereGeometry(0.068, 8, 6), 0x4b6e86, lat.x, lat.y + 0.015, lat.z, 'skin')
      tl.scale.set(0.95, 0.68, 1.15)
    }
  }
  for (let j = 0; j < 4; j++) {
    const u = 0.035 + j * 0.025
    for (const s of [-1, 1]) {
      const chin = whaleTorsoSurface(u, PI - s * (0.28 + j * 0.14))
      const tc = addPart(torso, new T.SphereGeometry(0.068, 8, 6), 0x5c7e92, chin.x, chin.y - 0.01, chin.z, 'skin')
      tc.scale.set(0.88, 0.65, 1.0)
    }
  }
  // Recessed glossy dark eyes with curved brow ridges positioned proudly outside head surface (z = -3.05)
  const eyeU = (-3.05 + 5.55) / 7.10
  for (const s of [-1, 1]) {
    const surf = whaleTorsoSurface(eyeU, s * PI * 0.5)
    const browSurf = whaleTorsoSurface(eyeU, s * 1.36)
    const brow = addPart(torso, new T.SphereGeometry(0.16, 10, 8), 0x162f4a, browSurf.x + s * 0.03, browSurf.y + 0.04, -3.05, 'skin')
    brow.scale.set(0.78, 0.58, 1.65)
    const eye = addPart(torso, new T.SphereGeometry(0.115, 12, 10), 0x050b14, surf.x + s * 0.015, surf.y + 0.01, -3.05, 'skin')
    eye.scale.set(0.72, 0.88, 1.08)
  }
  bakeTiered(torso, 'skin')

  // 2. Shoulder-pivoted hydrofoil pectoral flippers (Left & Right -> 2 baked draw calls)
  const flippers = []
  for (const s of [-1, 1]) {
    const finGroup = group(g, s * 1.42, -0.38, -1.65)
    addPart(finGroup, createWhaleFlipperGeometry(s), 0xffffff, 0, 0, 0, 'skin')
    bakeTiered(finGroup, 'skin')
    flippers.push(finGroup)
  }

  // 3. 3-segment articulated peduncle -> tailMid -> flukeGroup (3 baked draw calls; total = 6!)
  // Radii & keel factors match torso cross-section at z=1.45..1.55 (rx~0.99, ry~0.82) and taper cleanly into fluke root.
  const peduncle = group(g, 0, 0.02, 1.45)
  addPart(peduncle, createWhaleTailSegmentGeo(-0.12, 1.64, 1.01, 0.80, 0.50, 0.56, 0.04, 0.14), 0xffffff, 0, 0, 0, 'skin')
  bakeTiered(peduncle, 'skin')

  const tailMid = group(peduncle, 0, 0, 1.55)
  addPart(tailMid, createWhaleTailSegmentGeo(-0.10, 1.50, 0.51, 0.56, 0.20, 0.155, 0.13, 0.06), 0xffffff, 0, 0, 0, 'skin')
  bakeTiered(tailMid, 'skin')

  const flukeGroup = group(tailMid, 0, 0, 1.45)
  addPart(flukeGroup, createWhaleFlukeGeometry(), 0xffffff, 0, 0, 0, 'skin')
  bakeTiered(flukeGroup, 'skin')

  // Encounter collision probes: torso + shoulder-pivoted flippers + all 3 tail/fluke segments (zero alloc!)
  const profile = [
    [0, 0, -5.25, 0.92], [0, -0.1, -3.95, 1.44], [0, -0.1, -2.45, 1.72],
    [0, -0.1, -0.95, 1.76], [0, 0, 0.50, 1.58], [0, 0, 1.45, 1.24],
    [0, 0, 0.72, 0.92, peduncle], [0, 0, 1.45, 0.74, peduncle]
  ]
  for (let fi = 0; fi < 2; fi++) {
    const sign = fi ? 1 : -1
    const joint = flippers[fi]
    for (let j = 0; j < 5; j++) {
      const u = (j + 1) / 5
      profile.push([sign * (u * 3.05), -0.06 * u, -0.05 + 1.65 * pow(u, 1.15), 0.58, joint])
    }
  }
  // Pre-allocated dynamic whale-local probes for tailMid & flukeGroup (updated in-place via 3-joint chain)
  const midLocalSpecs = [[0, 0, 0.65, 0.62], [0, 0, 1.35, 0.50]]
  const midProbes = midLocalSpecs.map(([x, y, z, r]) => {
    const entry = [x, y, 3.0 + z, r]
    profile.push(entry)
    return { lx: x, ly: y, lz: z, entry }
  })
  const flukeLocalSpecs = [
    [0, 0, 0.35, 0.56],
    [-0.65, 0, 0.45, 0.56], [-1.35, 0, 0.68, 0.52], [-2.00, 0, 0.92, 0.46],
    [0.65, 0, 0.45, 0.56], [1.35, 0, 0.68, 0.52], [2.00, 0, 0.92, 0.46]
  ]
  const flukeProbes = flukeLocalSpecs.map(([x, y, z, r]) => {
    const entry = [x, y, 4.45 + z, r]
    profile.push(entry)
    return { lx: x, ly: y, lz: z, entry }
  })

  function syncTailProbes() {
    const a1 = peduncle.rotation.x
    const c1 = cos(a1), s1 = sin(a1)
    // Position of tailMid hinge in whale-local space
    const mY = 0.02 - 1.55 * s1
    const mZ = 1.45 + 1.55 * c1
    const a2 = a1 + tailMid.rotation.x
    const c2 = cos(a2), s2 = sin(a2)
    for (let i = 0; i < midProbes.length; i++) {
      const mp = midProbes[i]
      mp.entry[0] = mp.lx
      mp.entry[1] = mY + mp.ly * c2 - mp.lz * s2
      mp.entry[2] = mZ + mp.ly * s2 + mp.lz * c2
    }
    // Position of flukeGroup hinge in whale-local space
    const fY = mY - 1.45 * s2
    const fZ = mZ + 1.45 * c2
    const a3 = a2 + flukeGroup.rotation.x
    const c3 = cos(a3), s3 = sin(a3)
    for (let i = 0; i < flukeProbes.length; i++) {
      const fp = flukeProbes[i]
      fp.entry[0] = fp.lx
      fp.entry[1] = fY + fp.ly * c3 - fp.lz * s3
      fp.entry[2] = fZ + fp.ly * s3 + fp.lz * c3
    }
  }
  syncTailProbes()

  g.userData.whaleRig = { torso, flippers, peduncle, tailMid, flukeGroup, profile }

  // Smooth steering state (zero per-frame allocations)
  const target = new T.Vector3(0, 12, -32)
  const toTarget = new T.Vector3()
  let initialized = false
  let lastT = 0
  let heading = 0
  let pitch = 0
  let roll = 0
  let whaleVis = 1

  return (t, player, observer) => {
    const dt = initialized ? clamp(t - lastT, 0.001, 0.08) : 0.016
    lastT = t
    const a = t * 0.121
    target.set(habitatAxis(-18 + 11 * sin(a), observer.x), 18.6 + sin(a * 2) * 2.2,
      habitatAxis(-18 + 24 * cos(a), observer.z))
    const needsWrap = initialized && (abs(g.position.x - target.x) > 72 || abs(g.position.z - target.z) > 72)
    if (needsWrap) {
      whaleVis = max(0, whaleVis - dt * 1.8)
      if (whaleVis <= 0.015) initialized = false
    }
    if (signal > 0.01) {
      target.lerp(player, 0.38 * signal)
      target.y = clamp(target.y + 2.5 * signal, 15, 22)
    }

    if (!initialized) {
      g.position.copy(target)
      heading = atan2(-11 * cos(a), 24 * sin(a))
      whaleVis = habitatFade(g.position.x, g.position.z, observer, 35, 47)
      initialized = true
    } else if (!needsWrap) {
      const targetFade = habitatFade(g.position.x, g.position.z, observer, 35, 47)
      whaleVis += (targetFade - whaleVis) * (1 - Math.exp(-dt * 4.5))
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

    const proximity = 1 - smoothstep(player.distanceTo(g.position), 4, 14)
    g.position.y += proximity * 1.6 * dt
    const targetPitch = clamp(atan2(dy, max(3, speed * 2)), -0.32, 0.32)
    const targetRoll = clamp(-yawDiff * 0.35 + proximity * 0.2, -0.35, 0.35)
    pitch += (targetPitch - pitch) * (1 - Math.exp(-dt * 2.2))
    roll += (targetRoll - roll) * (1 - Math.exp(-dt * 2.4))

    g.rotation.y = heading
    g.rotation.x = pitch
    g.rotation.z = roll

    // 3-segment phase-delayed traveling caudal wave (0 -> -0.65 -> -1.35)
    const waveAmp = 0.17 + 0.08 * proximity
    const wavePhase = 1.65 * t
    peduncle.rotation.x = waveAmp * 0.65 * sin(wavePhase)
    tailMid.rotation.x = waveAmp * 0.95 * sin(wavePhase - 0.65)
    flukeGroup.rotation.x = waveAmp * 1.35 * sin(wavePhase - 1.35)
    syncTailProbes()

    // Shoulder-pivoted pectoral hydrofoil glide & subtle pitch feathering
    for (let i = 0; i < flippers.length; i++) {
      const sign = i ? 1 : -1
      flippers[i].rotation.z = sign * (0.20 + 0.07 * sin(t * 0.85)) * sin(t * 0.95)
      flippers[i].rotation.x = 0.08 * cos(t * 0.95)
      flippers[i].rotation.y = sign * 0.06 * sin(t * 0.7)
    }

    g.scale.setScalar(max(0.008, whaleVis))
    g.userData.fade = whaleVis
    if (whaleVis > 0.25) {
      displaceDiver(g, profile, g.parent, 7.3, 0.985)
      if (player.distanceTo(g.position) < 17) discover('座头鲸')
    }
  }
}

// ============================================================================
// SPEC 2: GREEN SEA TURTLE (Chelonia mydas) — <= 6 draw calls
// ============================================================================

const TURTLE_SCUTES = [
  // 5 central hexagonal vertebral scutes
  [0, -0.60], [0, -0.30], [0, 0.00], [0, 0.30], [0, 0.60],
  // 4 pairs of lateral costal scutes
  [-0.50, -0.46], [0.50, -0.46],
  [-0.54, -0.15], [0.54, -0.15],
  [-0.52, 0.16], [0.52, 0.16],
  [-0.44, 0.47], [0.44, 0.47]
]

function createTurtleCarapaceGeometry() {
  const Nu = 28 // angular around shell rim
  const Nv = 24 // radial from apex (0) -> flared marginal skirt (0.86) -> underside rim tuck (1.0)
  const stride = Nu + 1
  const positions = []
  const colors = []
  const indices = []

  const cCenter = new T.Color(0x8ea84c)
  const cPlate = new T.Color(0x3e5e2c)
  const cSeam = new T.Color(0x283a1c)
  const cRim = new T.Color(0x5b7537)
  const col = new T.Color()

  for (let iv = 0; iv <= Nv; iv++) {
    const v = iv / Nv
    const isUnderTuck = v > 0.88
    const rNorm = isUnderTuck ? 1.0 - (v - 0.88) / 0.12 * 0.22 : v / 0.88

    for (let iu = 0; iu <= Nu; iu++) {
      const theta = (iu / Nu) * 2 * PI // 0 = front (-Z), PI/2 = right (+X), PI = rear (+Z)
      const st = sin(theta)
      const ct = cos(theta)
      // Heart-shaped carapace planform: gentle nuchal notch in front, widest mid-anterior, tapering aft
      const zUnit = -ct // -1 front -> +1 rear
      const rearTaper = zUnit > 0 ? (1 - 0.32 * pow(zUnit, 1.55)) : (1 - 0.06 * pow(-zUnit, 2.0))
      const nuchalNotch = zUnit < -0.7 ? (1 - 0.06 * pow((-zUnit - 0.7) / 0.3, 2)) : 1
      const rxMax = 0.46 * rearTaper
      const rzMax = (zUnit < 0 ? 0.56 : 0.63) * nuchalNotch

      const nx = rNorm * st
      const nz = rNorm * zUnit
      const x = nx * rxMax
      const z = nz * rzMax

      let y
      if (isUnderTuck) {
        const tuck = (v - 0.88) / 0.12
        y = -0.025 - tuck * 0.055
      } else {
        // Domed vault + upturned flared marginal skirt near outer rim
        const dome = 0.245 * pow(max(0, 1 - rNorm * rNorm), 0.74)
        const flare = 0.024 * smoothstep(rNorm, 0.76, 0.98)
        y = -0.025 + dome + flare
      }

      // Sculpted raised hexagonal vertebral (5) + costal (4 pairs) + marginal rim scutes
      let scuteLift = 0
      if (!isUnderTuck && rNorm < 0.84) {
        let d1 = 99, d2 = 99
        for (let s = 0; s < TURTLE_SCUTES.length; s++) {
          const dx = (nx - TURTLE_SCUTES[s][0]) * 1.08
          const dz = (nz - TURTLE_SCUTES[s][1]) * 0.96
          const d = hypot(dx, dz)
          if (d < d1) { d2 = d1; d1 = d }
          else if (d < d2) d2 = d
        }
        const seamGap = d2 - d1
        const seamGroove = 1 - smoothstep(seamGap, 0.015, 0.068)
        const centerDome = 1 - smoothstep(d1, 0.0, 0.28)
        scuteLift = 0.016 * centerDome - 0.012 * seamGroove
        // Warm olive / amber / dark-seam sunburst coloring
        col.copy(cPlate).lerp(cCenter, centerDome * 0.86)
        col.lerp(cSeam, seamGroove * 0.92)
      } else {
        // Marginal rim scutes (22 segments around perimeter)
        const margSeam = 1 - smoothstep(abs(sin(theta * 11)), 0.0, 0.18)
        scuteLift = isUnderTuck ? 0 : -0.005 * margSeam
        col.copy(cRim).lerp(cSeam, margSeam * 0.75)
      }
      positions.push(x, y + scuteLift, z)
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let iv = 0; iv < Nv; iv++) {
    for (let iu = 0; iu < Nu; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = a + stride + 1
      const d = a + stride
      // theta=0 is -Z, +theta is +X; (+X) x (-Z) = +Y (OUTWARD!) -> (b-a) x (d-a) -> (a, b, c), (a, c, d)
      indices.push(a, b, c, a, c, d)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Ventral creamy-yellow plastron sealing the turtle underside with subtle scute sutures.
function createTurtlePlastronGeometry() {
  const Nu = 24
  const Nv = 10
  const stride = Nu + 1
  const positions = []
  const colors = []
  const indices = []

  const cBase = new T.Color(0xe3d69d)
  const cSuture = new T.Color(0xb8a062)
  const col = new T.Color()

  for (let iv = 0; iv <= Nv; iv++) {
    const r = iv / Nv
    for (let iu = 0; iu <= Nu; iu++) {
      const theta = (iu / Nu) * 2 * PI
      const st = sin(theta), ct = cos(theta)
      const zUnit = -ct
      const rx = 0.36 * (1 - 0.22 * abs(zUnit))
      const rz = 0.49
      const x = r * st * rx
      const z = r * zUnit * rz
      const y = -0.105 + 0.036 * r * r
      positions.push(x, y, z)

      // Midline + 4 transverse plastron scute sutures
      const midLine = 1 - smoothstep(abs(x), 0.004, 0.022)
      const trans = pow(max(0, cos((z + 0.04) * 14.5)), 14) * smoothstep(r, 0.05, 0.25)
      col.copy(cBase).lerp(cSuture, clamp(midLine * 0.65 + trans * 0.55, 0, 0.85))
      colors.push(col.r, col.g, col.b)
    }
  }
  for (let iv = 0; iv < Nv; iv++) {
    for (let iu = 0; iu < Nu; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = a + stride + 1
      const d = a + stride
      // Downward-facing plastron (-Y outward): reverse of carapace -> (a, d, c), (a, c, b)
      indices.push(a, d, c, a, c, b)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Parametric turtle head + neck surface shared between loft & eye placement.
function turtleHeadSurface(u, theta) {
  const z = -0.42 - u * 0.42
  const headBulge = Math.exp(-pow((u - 0.66) / 0.20, 2))
  const tipClose = sin(min(1, (1 - u) * 5.5) * PI * 0.5)
  const wrinkle = u < 0.44 ? 1 + 0.045 * sin(u * 42) : 1
  const rx = (0.082 * wrinkle + 0.044 * headBulge) * (0.08 + 0.92 * tipClose)
  const ry = (0.074 * wrinkle + 0.038 * headBulge) * (0.08 + 0.92 * tipClose)
  const yc = -0.038 + 0.030 * sin(u * PI * 0.85) - 0.022 * pow(max(0, u - 0.72) / 0.28, 1.5)
  const st = sin(theta), ct = cos(theta)
  const flatCrown = ct > 0.65 ? 0.92 : 1.0
  const jawCrease = (u > 0.58 && u < 0.94)
    ? Math.exp(-pow((ct + 0.22) / 0.12, 2)) * smoothstep(abs(st), 0.5, 0.85)
    : 0
  return {
    x: rx * st * (1 - 0.12 * jawCrease),
    y: yc + ry * ct * flatCrown,
    z, st, ct, jawCrease
  }
}

// Sculpted turtle neck + reptilian head with horny beak, brow scales & jawline.
function createTurtleHeadNeckGeo() {
  const Nu = 20
  const Nv = 14
  const stride = Nv + 1
  const positions = []
  const colors = []
  const indices = []

  const cDorsal = new T.Color(0x55773c)
  const cScale = new T.Color(0x3a5429)
  const cThroat = new T.Color(0xdcd39c)
  const cBeak = new T.Color(0x8a8c58)
  const col = new T.Color()

  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu // 0 inside shell neck root (z=-0.42) -> 1 beak tip (z=-0.84)
    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI // 0 = top (+Y), PI/2 = +X, PI = bottom (-Y)
      const s = turtleHeadSurface(u, theta)
      positions.push(s.x, s.y, s.z)

      const scaleMot = smoothstep(sin(u * 30 + s.st * 9) * cos(u * 18 - s.ct * 7), 0.1, 0.75)
      col.copy(cDorsal).lerp(cScale, scaleMot * 0.48 * smoothstep(s.ct, -0.1, 0.6))
      col.lerp(cThroat, smoothstep(-s.ct, 0.15, 0.68))
      col.lerp(cBeak, smoothstep(u, 0.76, 0.95) * 0.52)
      col.lerp(cScale, s.jawCrease * 0.85)
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let i = 0; i < Nu; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      // z decreases with u (-Z), at theta=0 (+Y), d/dtheta = (+X). (-Z) x (+X) = -Y (INWARD!).
      // So reverse -> (a, c, b), (a, d, c) faces OUTWARD!
      indices.push(a, c, b, a, d, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Shoulder-pivoted swept hydrofoil turtle front flipper (~0.68m span).
function createTurtleFlipperGeometry(sign, span = 0.68, maxChord = 0.165, sweep = 0.36) {
  const Nu = 22
  const Nv = 12
  const stride = Nv + 1
  const positions = []
  const colors = []
  const indices = []

  const cLead = new T.Color(0x3a582e)
  const cDorsal = new T.Color(0x638847)
  const cVentral = new T.Color(0xd2d5a4)
  const col = new T.Color()

  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu
    const x = sign * (-0.06 + u * span)
    const zCenter = sweep * pow(u, 1.32) - 0.05 * sin(u * PI)
    const yCenter = -0.025 * pow(u, 1.5)
    const tipClose = sin(min(1, (1 - u) * 6.5) * PI * 0.5)
    const halfChord = maxChord * (0.48 + 0.52 * sin(pow(u, 0.58) * PI)) * (1 - 0.45 * u) * (0.06 + 0.94 * tipClose)
    const halfThick = 0.036 * (1 - 0.72 * pow(u, 0.8)) * (0.10 + 0.90 * tipClose)

    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI
      const ct = cos(theta), st = sin(theta)
      const z = zCenter + halfChord * ct
      const y = yCenter + halfThick * st + 0.008 * (1 - ct * ct)
      positions.push(x, y, z)

      if (st >= 0) {
        const scale = smoothstep(sin(u * 26 + ct * 6), 0.15, 0.8)
        col.copy(cDorsal).lerp(cLead, smoothstep(-ct, 0.25, 0.92) * 0.78 + scale * 0.28)
      } else {
        col.copy(cVentral).lerp(cLead, smoothstep(-ct, 0.55, 1.0) * 0.45)
      }
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let i = 0; i < Nu; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      if (sign > 0) indices.push(a, b, c, a, c, d)
      else indices.push(a, c, b, a, d, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function turtle(g) {
  g.rotation.order = 'YXZ'

  // 1. Body group: keratin carapace + plastron (1 draw call) & skin neck/head/eyes/tail/bridge (1 draw call)
  const body = group(g)
  addPart(body, createTurtleCarapaceGeometry(), 0xffffff, 0, 0, 0, 'keratin')
  addPart(body, createTurtlePlastronGeometry(), 0xffffff, 0, 0, 0, 'keratin')
  // Soft tissue core bridging carapace & plastron cleanly
  const core = addPart(body, new T.SphereGeometry(1, 16, 12), 0x4b6a38, 0, -0.02, 0.02, 'skin')
  core.scale.set(0.36, 0.095, 0.48)
  // Sculpted wrinkled neck, reptilian head, horny beak
  addPart(body, createTurtleHeadNeckGeo(), 0xffffff, 0, 0, 0, 'skin')
  // Bilateral glossy dark eyes & pale olive-cream eyelid rings protruding cleanly outside skull flanks
  const turtleEyeU = (-0.42 - (-0.716)) / 0.42
  for (const s of [-1, 1]) {
    const skull = turtleHeadSurface(turtleEyeU, s * 1.46)
    const lid = addPart(body, new T.SphereGeometry(0.032, 10, 8), 0xb8c482, skull.x - s * 0.008, skull.y + 0.002, -0.712, 'skin')
    lid.scale.set(0.78, 0.92, 1.15)
    const eye = addPart(body, new T.SphereGeometry(0.024, 10, 8), 0x070e16, skull.x + s * 0.002, skull.y + 0.002, -0.716, 'skin')
    eye.scale.set(0.75, 0.92, 0.98)
  }
  // Small tapered rear tail beneath pygal notch
  const tailCone = addPart(body, new T.ConeGeometry(0.036, 0.19, 8), 0x52723c, 0, -0.045, 0.65, 'skin')
  tailCone.rotation.x = PI * 0.52
  bakeTiered(body, 'skin') // -> 2 draw calls (1 keratin + 1 skin)

  // 2. Shoulder-pivoted hydrofoil front flippers (2 draw calls)
  const frontFins = []
  for (const s of [-1, 1]) {
    const finGroup = group(g, s * 0.34, -0.02, -0.26)
    addPart(finGroup, createTurtleFlipperGeometry(s, 0.68, 0.165, 0.36), 0xffffff, 0, 0, 0, 'skin')
    bakeTiered(finGroup, 'skin')
    frontFins.push(finGroup)
  }

  // 3. Articulated rear rudder flippers (2 draw calls; total = 6!)
  const rearFins = []
  for (const s of [-1, 1]) {
    const rearGroup = group(g, s * 0.22, -0.04, 0.44)
    const rf = addPart(rearGroup, createTurtleFlipperGeometry(s, 0.26, 0.095, 0.19), 0xffffff, 0, 0, 0, 'skin')
    rf.rotation.y = -s * 0.48
    bakeTiered(rearGroup, 'skin')
    rearFins.push(rearGroup)
  }

  // Live collision probes tracking shoulder-pivoted front flippers
  const shape = [
    [0, 0.02, 0.02, 0.54],
    [0, -0.02, -0.70, 0.22],
    [0, 0.01, 0.42, 0.30],
    [-0.28, 0, 0.08, 0.24, frontFins[0]],
    [-0.58, 0, 0.24, 0.20, frontFins[0]],
    [0.28, 0, 0.08, 0.24, frontFins[1]],
    [0.58, 0, 0.24, 0.20, frontFins[1]]
  ]
  g.userData.turtleRig = { body, frontFins, rearFins, shape }

  // Asymmetric power-stroke (fast downstroke) + extended hydro-glide cycle with feathering pitch.
  let orbitPhase = 0
  let lastT = 0
  let prevY = 6

  return (t, observer) => {
    const dt = lastT > 0 ? clamp(t - lastT, 0.001, 0.08) : 0.016
    lastT = t
    const cycle = (t * 0.52) % 1
    let strokeAngle
    let featherPitch
    let surgeBoost
    if (cycle < 0.34) {
      // Fast downward power stroke with leading edge pitched down for forward thrust
      const u = cycle / 0.34
      const ease = 0.5 - 0.5 * cos(u * PI)
      strokeAngle = 0.48 - 1.12 * ease
      featherPitch = -0.36 * sin(u * PI)
      surgeBoost = 1.45 * sin(u * PI)
    } else {
      // Slower extended hydro-glide & feathered recovery lift
      const u = (cycle - 0.34) / 0.66
      const glide = u < 0.45 ? 0 : (u - 0.45) / 0.55
      const recover = 0.5 - 0.5 * cos(glide * PI)
      strokeAngle = -0.64 + 1.12 * recover
      featherPitch = 0.24 * sin(glide * PI)
      surgeBoost = 0.32 * (1 - u)
    }

    orbitPhase += dt * (0.118 + 0.057 * surgeBoost)
    const nx = habitatAxis(7.6 + 3 * sin(orbitPhase), observer.x)
    const nz = habitatAxis(-8 + 14 * cos(orbitPhase), observer.z)
    const ny = max(ground(nx,nz)+1.6, 6.7 + sin(orbitPhase * 1.8) * 1.65)
    const dy = (ny - prevY) / dt
    prevY = ny

    const fade = habitatFade(nx, nz, observer, 33, 46.5)
    g.userData.fade = fade
    g.scale.setScalar(max(0.008, fade))
    g.position.set(nx, ny, nz)
    const vx = 3 * cos(orbitPhase)
    const vz = -14 * sin(orbitPhase)
    g.rotation.y = atan2(-vx, -vz)
    g.rotation.x = clamp(atan2(dy, 2.2), -0.42, 0.42)
    g.rotation.z = -0.14 * cos(orbitPhase)

    for (let i = 0; i < frontFins.length; i++) {
      const sign = i ? 1 : -1
      frontFins[i].rotation.z = sign * strokeAngle
      frontFins[i].rotation.x = featherPitch
      frontFins[i].rotation.y = sign * (0.16 - 0.24 * (cycle < 0.34 ? sin((cycle / 0.34) * PI) : 0))
    }
    const rudderTrim = 0.16 * cos(orbitPhase)
    for (let i = 0; i < rearFins.length; i++) {
      const sign = i ? 1 : -1
      rearFins[i].rotation.x = 0.08 * sin(t * 1.4 + i)
      rearFins[i].rotation.z = sign * rudderTrim
    }
  }
}

// ============================================================================
// SPEC 4A: DISTINCT SEAHORSE vs HORIZONTAL LEAFY SEADRAGON (<= 2 draw calls/inst)
// ============================================================================

// Variable-radius octagonal armored bony-ring loft along a 3D CatmullRomCurve3.
function ringedSpineGeo(points, radiusFn, tubularSegs = 46, radialSegs = 8, rings = 18, colorFn) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], p[1], p[2])))
  const frames = curve.computeFrenetFrames(tubularSegs, false)
  const stride = radialSegs + 1
  const positions = []
  const colors = []
  const indices = []
  const pt = new T.Vector3()
  const col = new T.Color()

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs
    curve.getPointAt(u, pt)
    const N = frames.normals[i]
    const B = frames.binormals[i]
    const ringBump = 1 + 0.15 * pow(max(0, sin(u * rings * PI)), 1.5)
    const [rN, rB] = radiusFn(u)
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * 2 * PI
      const ca = cos(a), sa = sin(a)
      // Octagonal armor ridge facet emphasis
      const facet = 1 + 0.06 * cos(a * 4)
      const rn = rN * ringBump * facet
      const rb = rB * ringBump * facet
      positions.push(
        pt.x + rn * ca * N.x + rb * sa * B.x,
        pt.y + rn * ca * N.y + rb * sa * B.y,
        pt.z + rn * ca * N.z + rb * sa * B.z
      )
      colorFn(u, ringBump, col)
      colors.push(col.r, col.g, col.b)
    }
  }
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      indices.push(a, d, c, a, c, b)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Sculpted branching 3D kelp-leaf appendage for Leafy Seadragon.
function kelpLeafGeo(len, width, colorA, colorB) {
  const shape = new T.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(width * 0.18, len * 0.25)
  shape.quadraticCurveTo(width * 0.92, len * 0.42, width * 0.48, len * 0.62)
  shape.quadraticCurveTo(width * 1.05, len * 0.78, 0, len)
  shape.quadraticCurveTo(-width * 0.95, len * 0.76, -width * 0.42, len * 0.58)
  shape.quadraticCurveTo(-width * 0.85, len * 0.40, -width * 0.18, len * 0.25)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, { depth: 0.008, steps: 1, bevelEnabled: false })
  geo.translate(0, 0, -0.004)
  const pos = geo.attributes.position
  const cols = new Float32Array(pos.count * 3)
  const c0 = new T.Color(colorA), c1 = new T.Color(colorB), col = new T.Color()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const u = clamp(y / max(0.01, len), 0, 1)
    // Gentle 3D organic curl along leaf blade
    pos.setZ(i, pos.getZ(i) + 0.025 * sin(u * PI * 1.4) + 0.018 * pow(u, 2))
    col.copy(c0).lerp(c1, u)
    cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  return geo
}

function fanDorsalFinGeo(w, h, color) {
  const shape = new T.Shape()
  shape.moveTo(0, -h * 0.45)
  shape.quadraticCurveTo(-w * 0.95, -h * 0.65, -w, 0)
  shape.quadraticCurveTo(-w * 0.95, h * 0.65, 0, h * 0.45)
  shape.closePath()
  const geo = new T.ShapeGeometry(shape, 8)
  const mat = new T.MeshStandardMaterial({
    color,
    transparent: true,
    opacity: 0.84,
    roughness: 0.36,
    metalness: 0.06,
    side: T.DoubleSide
  })
  return { geo, mat }
}

let seahorseShared = null
let seadragonShared = null

function getDragonShared(leafy) {
  if (!leafy && seahorseShared) return seahorseShared
  if (leafy && seadragonShared) return seadragonShared

  const builder = new T.Group()
  if (!leafy) {
    // --- UPRIGHT SEAHORSE (Hippocampus) ---
    const spine = [
      [0.02, 0.33, 0], [-0.03, 0.24, 0], [0.06, 0.11, 0], [0.07, -0.02, 0],
      [-0.01, -0.14, 0], [-0.05, -0.27, 0], [-0.01, -0.39, 0], [0.09, -0.43, 0],
      [0.16, -0.37, 0], [0.11, -0.30, 0]
    ]
    const cGold = new T.Color(0xf4a632)
    const cRidge = new T.Color(0xffd272)
    const cDark = new T.Color(0xb85e1a)
    addPart(builder, ringedSpineGeo(
      spine,
      u => {
        const belly = 0.062 * Math.exp(-pow((u - 0.30) / 0.16, 2))
        const taper = 0.038 * (1 - 0.78 * pow(u, 0.92))
        return [taper + belly * 1.15, taper + belly * 0.78]
      },
      48, 8, 18,
      (u, bump, out) => {
        out.copy(cGold).lerp(cRidge, clamp((bump - 1) * 5.5, 0, 0.85)).lerp(cDark, u * 0.35)
      }
    ), 0xffffff, 0, 0, 0, 'keratin')

    // Equine angled head + flared pipette snout + 5-pointed coronet crown
    const head = addPart(builder, new T.SphereGeometry(0.068, 14, 10), 0xf8b53e, 0.068, 0.345, 0, 'keratin')
    head.scale.set(1.22, 0.88, 0.78)
    head.rotation.z = -0.22
    // Flared trumpet pipette snout facing +X
    const snout = addPart(builder, new T.CylinderGeometry(0.022, 0.016, 0.18, 10), 0xf4a836, 0.20, 0.31, 0, 'keratin')
    snout.rotation.z = -PI * 0.58
    const snoutLip = addPart(builder, new T.TorusGeometry(0.021, 0.006, 6, 12), 0xffcf70, 0.285, 0.288, 0, 'keratin')
    snoutLip.rotation.y = PI / 2
    // 5-pointed coronet crest crown
    for (let k = -2; k <= 2; k++) {
      const sp = addPart(builder, new T.ConeGeometry(0.014, 0.055, 6), 0xd87c22, 0.025 + k * 0.015, 0.415, 0, 'keratin')
      sp.rotation.z = -k * 0.22
    }
    // BILATERAL eyes (z = ±0.044) with golden iris + glossy dark pupil + tiny ear-like pectoral fins
    for (const s of [-1, 1]) {
      const iris = addPart(builder, new T.SphereGeometry(0.020, 10, 8), 0xf4cc5e, 0.085, 0.36, s * 0.044, 'keratin')
      iris.scale.set(1, 1, 0.65)
      addPart(builder, new T.SphereGeometry(0.013, 10, 8), 0x0b0f1e, 0.089, 0.362, s * 0.052, 'keratin')
      const ear = addPart(builder, new T.ConeGeometry(0.024, 0.048, 5), 0xf0be62, 0.005, 0.28, s * 0.054, 'keratin')
      ear.rotation.x = s * 1.15
      ear.rotation.z = 0.65
    }
    bakeTiered(builder, 'keratin')
    const baked = builder.children[0]
    const fin = fanDorsalFinGeo(0.11, 0.14, 0xffd578)
    seahorseShared = {
      bodyGeo: baked.geometry,
      bodyMat: baked.material,
      finGeo: fin.geo,
      finMat: fin.mat,
      finPos: [-0.024, 0.04, 0],
      scale: 0.44
    }
    return seahorseShared
  }

  // --- SLEEK HORIZONTAL ARCHED LEAFY SEADRAGON (Phycodurus eques) ---
  const spine = [
    [0.52, 0.08, 0], [0.34, 0.14, 0], [0.10, 0.11, 0], [-0.14, 0.04, 0],
    [-0.36, -0.04, 0], [-0.56, -0.07, 0], [-0.74, -0.04, 0]
  ]
  const curve = new T.CatmullRomCurve3(spine.map(p => new T.Vector3(p[0], p[1], p[2])))
  const cOchre = new T.Color(0xe2a634)
  const cKelp = new T.Color(0x7ea242)
  const cBand = new T.Color(0xf4da88)
  addPart(builder, ringedSpineGeo(
    spine,
    u => {
      const torso = 0.042 * Math.exp(-pow((u - 0.38) / 0.22, 2))
      const base = 0.026 * (1 - 0.70 * pow(u, 0.88))
      return [base + torso * 1.12, base + torso * 0.72]
    },
    46, 8, 22,
    (u, bump, out) => {
      const stripe = 0.5 + 0.5 * sin(u * 26)
      out.copy(cOchre).lerp(cKelp, stripe * 0.48).lerp(cBand, clamp((bump - 1) * 4.5, 0, 0.65))
    }
  ), 0xffffff, 0, 0, 0, 'keratin')

  // Head + long slender tubular pipette snout facing +X
  const head = addPart(builder, new T.SphereGeometry(0.052, 12, 10), 0xe6ac3c, 0.51, 0.095, 0, 'keratin')
  head.scale.set(1.38, 0.76, 0.74)
  const snout = addPart(builder, new T.CylinderGeometry(0.011, 0.018, 0.30, 10), 0xdfa234, 0.70, 0.082, 0, 'keratin')
  snout.rotation.z = -PI * 0.52
  // BILATERAL eyes (z = ±0.042) with golden iris + dark glossy pupil
  for (const s of [-1, 1]) {
    const iris = addPart(builder, new T.SphereGeometry(0.019, 10, 8), 0xf2ca5a, 0.515, 0.112, s * 0.040, 'keratin')
    iris.scale.set(1, 1, 0.65)
    addPart(builder, new T.SphereGeometry(0.012, 10, 8), 0x0b101e, 0.519, 0.114, s * 0.047, 'keratin')
  }

  // 16 sculpted 3D branching kelp-leaf appendages projecting asymmetrically in 3D!
  const leafSpecs = [
    // [uAlongSpine, yOff, zOff, rotX, rotY, rotZ, len, width, colA, colB]
    [0.08, 0.03, 0.01, 0.32, 0.45, -0.35, 0.18, 0.048, 0x8ea93f, 0xe8b93d],
    [0.14, -0.02, -0.02, -0.42, -0.35, 2.75, 0.21, 0.054, 0xd89630, 0x7ba142],
    [0.20, 0.04, 0.02, 0.55, 0.28, -0.18, 0.26, 0.062, 0x86ab44, 0xf1c244],
    [0.25, 0.04, -0.03, -0.62, -0.40, 0.25, 0.24, 0.058, 0xe3a734, 0x7d9e3f],
    [0.31, -0.04, 0.03, 0.58, 0.50, 2.88, 0.28, 0.068, 0x789c3e, 0xeeb83b],
    [0.36, 0.05, 0.01, 0.28, -0.25, 0.12, 0.29, 0.066, 0xe9b43b, 0x89ae45],
    [0.42, -0.04, -0.03, -0.68, 0.32, -2.85, 0.27, 0.064, 0x84a842, 0xda9830],
    [0.48, 0.04, 0.03, 0.74, 0.45, 0.38, 0.25, 0.060, 0xebb73e, 0x799f40],
    [0.54, -0.03, 0.02, 0.46, -0.52, 2.72, 0.23, 0.055, 0x7da241, 0xe6ad36],
    [0.60, 0.03, -0.03, -0.58, 0.25, 0.48, 0.22, 0.052, 0xdf9f32, 0x8bb147],
    [0.66, -0.02, -0.02, -0.45, -0.38, -2.68, 0.20, 0.048, 0x88ad44, 0xf0be42],
    [0.72, 0.02, 0.02, 0.65, 0.40, 0.62, 0.19, 0.046, 0xe5aa35, 0x789c3e],
    [0.78, -0.02, 0.02, 0.52, -0.30, 2.52, 0.17, 0.042, 0x7fa643, 0xeab53c],
    [0.84, 0.02, -0.02, -0.50, 0.35, 0.78, 0.16, 0.040, 0xd9962e, 0x8db248],
    [0.90, -0.01, 0.01, 0.38, -0.22, 2.38, 0.15, 0.038, 0x83a942, 0xedb93e],
    [0.96, 0.01, 0, 0.15, 0.20, 1.15, 0.14, 0.036, 0xe8b238, 0x7ca140]
  ]
  const tmpPt = new T.Vector3()
  for (let i = 0; i < leafSpecs.length; i++) {
    const [u, dy, dz, rx, ry, rz, len, wid, colA, colB] = leafSpecs[i]
    curve.getPointAt(u, tmpPt)
    const leaf = addPart(builder, kelpLeafGeo(len, wid, colA, colB), 0xffffff, tmpPt.x, tmpPt.y + dy, tmpPt.z + dz, 'keratin')
    leaf.rotation.set(rx, ry, rz)
  }

  bakeTiered(builder, 'keratin')
  const baked = builder.children[0]
  const fin = fanDorsalFinGeo(0.14, 0.12, 0xdfe48c)
  seadragonShared = {
    bodyGeo: baked.geometry,
    bodyMat: baked.material,
    finGeo: fin.geo,
    finMat: fin.mat,
    finPos: [-0.16, 0.07, 0],
    scale: 0.78
  }
  return seadragonShared
}

function dragon(g, leafy) {
  g.rotation.order = 'YXZ'
  const shared = getDragonShared(leafy)
  const bodyMesh = new T.Mesh(shared.bodyGeo, shared.bodyMat)
  bodyMesh.userData.pbrTier = 'keratin'
  const dorsalFin = new T.Mesh(shared.finGeo, shared.finMat)
  dorsalFin.position.set(shared.finPos[0], shared.finPos[1], shared.finPos[2])
  g.add(bodyMesh, dorsalFin)
  g.scale.setScalar(shared.scale)
  g.userData.dragonRig = { leafy, bodyMesh, dorsalFin }
  return dorsalFin
}

const dragonShape = [[0, 0, 0, 0.51]]
const fishShape = [[0, 0, 0, 0.8]]

export function wildlife(bed) {
  const whaleGroup = group(bed), swim = whale(whaleGroup)
  const shell = group(bed), flap = turtle(shell)
  const turtleShape = shell.userData.turtleRig.shape
  function makeDragon(leafy, index) {
    const g = group(bed)
    const dorsalFin = dragon(g, leafy)
    return { g, dorsalFin, leafy, index, size:g.scale.x, intensity:0 }
  }
  const dragons = Array.from({ length: 10 }, (_, i) => makeDragon(i < 5, i % 5))
  const habitats = []
  const p = new T.Vector3()
  let previousTime = 0
  let previousZone
  return (t, zone, player, observer = player, density = 1) => {
    const dt = clamp(t - previousTime, 0, 0.08)
    signal *= Math.exp(-0.91 * dt)
    previousTime = t
    p.copy(player)
    p.y += zone.depth + 3
    if (zone.terrain === 'wreck') {
      swim(t, p, observer)
      whaleGroup.visible = (whaleGroup.userData.fade ?? 1) > 0.012
    } else {
      whaleGroup.visible = false
    }
    if (zone.terrain === 'garden') {
      flap(t, observer)
      const turtleFade = shell.userData.fade ?? 1
      shell.visible = turtleFade > 0.012
      if (turtleFade > 0.25) {
        avoidDiver(shell, turtleShape, 1.1)
        if (shell.position.distanceTo(p) < 8) discover('绿海龟')
      }
    } else {
      shell.visible = false
    }
    const stage = zone.terrain === 'kelp' ? 1 : zone.terrain === 'mangrove' ? 2 : 0
    const count = stage ? Math.round(5 * clamp(density, .25, 4.5)) : 0
    if (stage) habitats[stage] ??= habitatHomes(stage, 23, 7, 1.45)
    while (dragons.length < 2 * count) {
      const index = dragons.length / 2
      dragons.push(makeDragon(true,index),makeDragon(false,index))
    }
    for (const d of dragons) {
      const { g: m, dorsalFin, leafy, index:i } = d
      const enabled = stage === (leafy ? 1 : 2) && i < count ? 1 : 0
      d.intensity += (enabled - d.intensity) * (zone === previousZone ? 1 - Math.exp(-dt*2.8) : 1)
      if (d.intensity <= .01) { m.visible = false; continue }
      const home = habitats[stage][i]
      const ax = t * (.21 + .021*(i%5)) + i * 3
      const az = ax + .21 * sin(i)
      const rx = leafy ? 1.36 : .83
      const x = habitatAxis(home.x + rx * cos(ax), observer.x)
      const z = habitatAxis(home.z + 1.12 * sin(az), observer.z)
      const fade = smoothstep(d.intensity, 0, 1) * habitatFade(x, z, observer, 31, 45.5)
      m.visible = fade > .01
      if (!m.visible) continue
      m.scale.setScalar(d.size * fade)
      m.position.set(x, max(ground(x,z)+.9, zone.depth + 3 + home.y + .43 * sin(.74*t + i)), z)
      // Smooth orbital tangent heading alignment + subtle pitch/roll & rapid dorsal fin flutter
      const vx = -rx * sin(ax)
      const vz = 1.12 * cos(az)
      m.rotation.y = atan2(-vz, vx)
      m.rotation.z = (leafy ? 0.14 : 0.18) * sin(t * 1.8 + i)
      m.rotation.x = 0.09 * cos(t * 1.3 + i)
      dorsalFin.rotation.y = (leafy ? 0.36 : 0.46) * sin(t * (leafy ? 11.5 : 15.0) + i * 2.1)
      if (fade < .25) continue
      avoidDiver(m, dragonShape, 0.4)
      if (m.position.distanceTo(p) < 3.1) discover(leafy ? '草海龙' : '海马')
    }
    previousZone = zone
    return whaleGroup.visible ? whaleGroup : null
  }
}

// ============================================================================
// SPEC 4B: 4 SCHOOLING FISH SPECIES — 3D Fins + Built-in MeshStandardMaterial
// ============================================================================

function createSchoolFishGeometry() {
  const pieces = []

  // Helper to attach scalar aPart attribute to a non-indexed geometry
  function tagPart(geo, partId) {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo
    nonIdx.deleteAttribute('uv')
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals()
    const count = nonIdx.attributes.position.count
    const arr = new Float32Array(count)
    arr.fill(partId)
    nonIdx.setAttribute('aPart', new T.BufferAttribute(arr, 1))
    return nonIdx
  }

  // 1. Smooth lofted fusiform body (24 x 12) with sculpted gill operculum crease (aPart = 0)
  const Nu = 24
  const Nv = 12
  const stride = Nv + 1
  const bPos = []
  const bIdx = []
  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu // 0 caudal peduncle (x=-0.44) -> 1 nose (x=+0.52)
    const x = -0.44 + u * 0.96
    // Streamlined fusiform envelope peaking near anterior midbody (u ≈ 0.62)
    const env = pow(sin(clamp(u, 0.001, 0.999) * PI), 0.62) * (0.58 + 0.64 * u)
    const operculum = Math.exp(-pow((x - 0.17) / 0.028, 2))
    for (let j = 0; j <= Nv; j++) {
      const a = (j / Nv) * 2 * PI // 0 = top (+Y), PI/2 = +Z, PI = bottom (-Y)
      const ca = cos(a), sa = sin(a)
      const gillIndent = 1 - 0.08 * operculum * smoothstep(abs(sa), 0.35, 0.9)
      const ry = 0.152 * env
      const rz = 0.086 * env * gillIndent
      bPos.push(x, ry * ca, rz * sa)
    }
  }
  for (let i = 0; i < Nu; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      // u increases +X, at theta=0 (+Y), d/dtheta = +Z. (+X) x (+Z) = -Y (INWARD!).
      // So reverse -> (a, c, b), (a, d, c) faces OUTWARD!
      bIdx.push(a, c, b, a, d, c)
    }
  }
  const bodyGeo = new T.BufferGeometry()
  bodyGeo.setAttribute('position', new T.Float32BufferAttribute(bPos, 3))
  bodyGeo.setIndex(bIdx)
  bodyGeo.computeVertexNormals()
  pieces.push(tagPart(bodyGeo, 0))

  // Helper to create a multi-segment double-sided fin quad grid
  function buildFinGrid(rows, cols, evalPt, partId) {
    const pos = []
    const idx = []
    const st = cols + 1
    for (let r = 0; r <= rows; r++) {
      const v = r / rows
      for (let c = 0; c <= cols; c++) {
        const u = c / cols
        const [x, y, z] = evalPt(u, v)
        pos.push(x, y, z)
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * st + c
        const b = a + 1
        const d = a + st
        const e = d + 1
        idx.push(a, b, e, a, e, d)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return tagPart(g, partId)
  }

  // 2. Multi-segment forked caudal tail fin (aPart = 1)
  pieces.push(buildFinGrid(4, 4, (u, v) => {
    // u: 0 root (x=-0.40) -> 1 trailing edge; v: 0 bottom lobe -> 1 top lobe
    const s = v * 2 - 1 // -1..+1
    const fork = 1 - 0.34 * (1 - abs(s)) // V-fork notch in center
    const x = -0.40 - u * 0.40 * fork
    const y = s * (0.045 + u * 0.195)
    const z = 0.008 * sin(u * PI) * s
    return [x, y, z]
  }, 1))

  // 3. Sculpted dorsal fin (aPart = 2)
  pieces.push(buildFinGrid(2, 4, (u, v) => {
    // u: 0 rear (-0.28) -> 1 front (+0.16); v: 0 root -> 1 crest tip
    const xBase = -0.28 + u * 0.44
    const h = 0.135 * sin(pow(u, 0.72) * PI)
    const x = xBase - v * 0.10
    const y = 0.115 * (0.75 + 0.25 * sin(u * PI)) + v * h
    return [x, y, 0]
  }, 2))

  // 4. Paired swept 3D pectoral fins angled out along ±Z (aPart = 3)
  for (const side of [-1, 1]) {
    pieces.push(buildFinGrid(2, 3, (u, v) => {
      // u: 0 root -> 1 swept outer tip; v: 0 trailing edge -> 1 leading edge
      const x = 0.12 - u * 0.21 + (v - 0.5) * 0.095 * (1 - 0.45 * u)
      const y = -0.025 - u * 0.068 + (v - 0.5) * 0.055 * (1 - 0.35 * u)
      const z = side * (0.068 + u * 0.175)
      return [x, y, z]
    }, 3))
  }

  // 5. Paired ventral pelvic fins (aPart = 4)
  for (const side of [-1, 1]) {
    pieces.push(buildFinGrid(2, 2, (u, v) => {
      const x = -0.01 - u * 0.17 + (v - 0.5) * 0.06 * (1 - 0.5 * u)
      const y = -0.105 - u * 0.082
      const z = side * (0.032 + u * 0.078)
      return [x, y, z]
    }, 4))
  }

  // 6. Anal fin (aPart = 4)
  pieces.push(buildFinGrid(2, 3, (u, v) => {
    const xBase = -0.35 + u * 0.21
    const h = 0.095 * sin(pow(u, 0.65) * PI)
    const x = xBase - v * 0.07
    const y = -0.088 - v * h
    return [x, y, 0]
  }, 4))

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

const TERRAIN_TO_FISH_KIND = { garden: 0, kelp: 1, mangrove: 2, wreck: 1, canyon: 3 }
const FISH_SPECIES_NAMES = ['小丑鱼', '沙丁鱼', '射水鱼', '灯笼鱼']
const FISH_SPECIES_SIZES = [0.135, 0.23, 0.24, 0.23]

export function school(bed) {
  const MAX_FISH = schoolSlots * groupLimit
  const grounds = fishGrounds(), fade = new Float32Array(MAX_FISH)
  const shape = createSchoolFishGeometry()

  const visibility = new T.InstancedBufferAttribute(new Float32Array(MAX_FISH * 2), 2)
  shape.setAttribute('fishData', visibility)
  const kind = { value: 0 }, clock = { value: 0 }
  // Built-in MeshStandardMaterial (NOT ShaderMaterial!) preserving ALL #include anchors!
  const material = new T.MeshStandardMaterial({
    transparent: true,
    roughness: 0.34,
    metalness: 0.18,
    side: T.DoubleSide
  })
  material.customProgramCacheKey = () => 'school-fish-pbr-v2'
  material.onBeforeCompile = shader => {
    shader.uniforms.kind = kind
    shader.uniforms.clock = clock
    shader.vertexShader = 'attribute vec2 fishData; varying float fishFade; attribute float aPart; varying vec3 vFishLocal; varying float vFishPart; uniform float clock; uniform float kind;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        fishFade = fishData.x;
        vFishLocal = position;
        vFishPart = aPart;
        // Species silhouette morphs
        if (kind < 0.5) {
          // Clownfish: deeper rounded body + rounded fan tail
          transformed.y *= 1.18;
          if (aPart > 0.5 && aPart < 1.5) {
            float centerFill = 1.0 - smoothstep(0.0, 0.22, abs(position.y));
            transformed.x -= centerFill * 0.14 * (1.0 - smoothstep(-0.68, -0.42, position.x));
          }
        } else if (kind < 1.5) {
          // Sardine: sleek torpedo + deeply forked swallowtail
          transformed.y *= 0.86;
          transformed.x *= 1.06;
          if (aPart > 0.5 && aPart < 1.5) {
            transformed.x -= abs(position.y) * 0.28;
          }
        } else if (kind < 2.5) {
          // Archerfish: flat dorsal line + upturned snout
          if (transformed.y > 0.04 && aPart < 0.5) {
            transformed.y = mix(transformed.y, 0.088, 0.45);
          }
          if (transformed.x > 0.22) {
            transformed.y += (transformed.x - 0.22) * 0.15;
          }
        } else {
          // Lanternfish: deeper head + sleek peduncle
          if (transformed.x > 0.0 && aPart < 0.5) {
            transformed.y *= 1.08;
          }
        }
        float swimPhase = clock * 11.5 + fishData.y * 1.73;
        float tailWeight = 1.0 - smoothstep(-0.78, 0.28, position.x);
        transformed.z += 0.145 * tailWeight * tailWeight * sin(swimPhase + position.x * 5.2);
        // Gentle 3D pectoral fin flutter
        if (aPart > 2.5 && aPart < 3.5) {
          float finSpan = max(0.0, abs(position.z) - 0.065);
          float sideSign = position.z >= 0.0 ? 1.0 : -1.0;
          transformed.y += finSpan * 0.36 * sin(swimPhase * 0.72 + sideSign * 0.5);
          transformed.x += finSpan * 0.18 * cos(swimPhase * 0.72);
        }
      `)
    shader.fragmentShader = 'varying float fishFade; varying vec3 vFishLocal; varying float vFishPart; uniform float kind;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          diffuseColor.a *= fishFade;
          vec3 paint;
          float isFin = step(0.5, vFishPart);
          if (kind < 0.5) {
            // Clownfish: vivid orange + 3 crisp black-edged white anatomical bands + black-rimmed fins
            paint = vec3(0.98, 0.34, 0.03);
            float b1 = abs(vFishLocal.x - 0.21 + vFishLocal.y * 0.12);
            float b2 = abs(vFishLocal.x + 0.04 - abs(vFishLocal.y) * 0.14);
            float b3 = abs(vFishLocal.x + 0.33);
            float bandDist = min(b1, min(b2, b3));
            float blackEdge = 1.0 - smoothstep(0.052, 0.068, bandDist);
            float whiteCore = 1.0 - smoothstep(0.034, 0.048, bandDist);
            paint = mix(paint, vec3(0.03, 0.03, 0.04), blackEdge * (1.0 - isFin));
            paint = mix(paint, vec3(0.98, 0.99, 1.0), whiteCore * (1.0 - isFin));
            if (isFin > 0.5) {
              float finOuter = smoothstep(0.14, 0.24, max(abs(vFishLocal.y), max(abs(vFishLocal.z), -vFishLocal.x - 0.52)));
              paint = mix(vec3(0.96, 0.40, 0.06), vec3(0.03, 0.03, 0.04), finOuter * 0.92);
            }
          } else if (kind < 1.5) {
            // Sardine: metallic teal-indigo back, iridescent lateral line, silver-chrome flank & belly
            float dorsal = smoothstep(-0.02, 0.11, vFishLocal.y);
            float latD = (vFishLocal.y - 0.02) / 0.025;
            float latLine = exp(-latD * latD);
            paint = mix(vec3(0.84, 0.92, 0.96), vec3(0.04, 0.24, 0.40), dorsal);
            paint = mix(paint, vec3(0.28, 0.78, 0.90), latLine * 0.42 * (1.0 - isFin));
            float gillDot = 1.0 - smoothstep(0.018, 0.032, length(vFishLocal.xy - vec2(0.16, 0.015)));
            paint = mix(paint, vec3(0.08, 0.16, 0.24), gillDot * 0.55);
            if (isFin > 0.5) paint = vec3(0.56, 0.72, 0.80);
          } else if (kind < 2.5) {
            // Archerfish: silvery-gold flank + olive-gold back + 5 bold dark vertical wedge bars
            paint = mix(vec3(0.86, 0.89, 0.78), vec3(0.38, 0.44, 0.24), smoothstep(0.01, 0.11, vFishLocal.y));
            float barDist = min(
              min(abs(vFishLocal.x - 0.25), abs(vFishLocal.x - 0.11)),
              min(abs(vFishLocal.x + 0.03), min(abs(vFishLocal.x + 0.17), abs(vFishLocal.x + 0.31)))
            );
            float wedgeW = mix(0.012, 0.044, smoothstep(-0.04, 0.10, vFishLocal.y));
            float wedge = (1.0 - smoothstep(wedgeW * 0.65, wedgeW, barDist)) * smoothstep(-0.045, 0.02, vFishLocal.y);
            paint = mix(paint, vec3(0.06, 0.10, 0.14), wedge * 0.90 * (1.0 - isFin));
            if (isFin > 0.5) paint = vec3(0.62, 0.66, 0.52);
          } else {
            // Lanternfish: deep midnight-indigo metallic body + dark smoky fins
            paint = mix(vec3(0.025, 0.055, 0.14), vec3(0.07, 0.14, 0.28), smoothstep(-0.08, 0.08, vFishLocal.y));
            if (isFin > 0.5) paint = vec3(0.08, 0.14, 0.24);
          }
          // Anatomical glossy dark eye + metallic iris ring (larger on lanternfish!)
          float eyeR = kind > 2.5 ? 0.056 : 0.040;
          float eyeDist = length(vFishLocal.xy - vec2(0.34, 0.030));
          float irisMask = (1.0 - smoothstep(eyeR * 0.82, eyeR, eyeDist)) * (1.0 - isFin);
          float pupilMask = (1.0 - smoothstep(eyeR * 0.48, eyeR * 0.64, eyeDist)) * (1.0 - isFin);
          vec3 irisCol = kind > 2.5 ? vec3(0.58, 0.88, 0.98) : vec3(0.92, 0.84, 0.52);
          paint = mix(paint, irisCol, irisMask);
          paint = mix(paint, vec3(0.01, 0.02, 0.04), pupilMask);
          diffuseColor.rgb = paint;
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float photophores = 0.;
          if (kind > 2.5 && vFishPart < 0.5) {
            float inSpan = step(-0.39, vFishLocal.x) * step(vFishLocal.x, 0.26);
            float bx1 = fract((vFishLocal.x + 0.40) * 11.5) - 0.5;
            float bx2 = fract((vFishLocal.x + 0.35) * 8.5) - 0.5;
            float d1 = length(vec2(bx1 * 0.088, vFishLocal.y + 0.084));
            float d2 = length(vec2(bx2 * 0.112, vFishLocal.y + 0.048));
            float beads = (1.0 - smoothstep(0.009, 0.022, d1)) + 0.72 * (1.0 - smoothstep(0.008, 0.019, d2));
            photophores = beads * inSpan;
            totalEmissiveRadiance += vec3(0.10, 0.98, 0.94) * photophores * 1.75;
          }
        `)
        .replace('#include <fog_fragment>', `
          #include <fog_fragment>
          // Only the abdominal organs remain visible just outside the lamp.
          float glimmer = photophores * (1. - smoothstep(3., 8.5, length(vViewPosition)));
          gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(.08,.71,.68) * glimmer);
        `)
  }

  const shoal = new T.InstancedMesh(shape, material, MAX_FISH)
  shoal.frustumCulled = false
  shoal.userData.pbrTier = 'scales'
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

  return (t, zone, player, observer = player, density = 1) => {
    const kVal = TERRAIN_TO_FISH_KIND[zone.terrain]
    kind.value = kVal
    clock.value = t
    shoal.count = 0
    const name = FISH_SPECIES_NAMES[kVal]
    const size = FISH_SPECIES_SIZES[kVal]
    const stage = biomes.findIndex(b => b.terrain === zone.terrain)
    const radius = [1.15, 1.95, 1.45, 1.03][kVal]
    const playerLocalY = player.y + zone.depth + 3
    const avoid = 3.3 + signal * 4.5
    forecast.copy(player)
    forecastDiver(forecast)
    forecast.y += zone.depth + 3

    const reset = zone !== activeZone
    const dt = reset ? 0.016 : clamp(t - lastT, 0.001, 0.08)
    lastT = t
    activeZone = zone

    for (const cell of grounds.update(stage, zone, observer, t)) {
      const first = cell.id * groupLimit, limit = first + groupLimit
      if (reset || cell.reset || cell.range > 54) fade.fill(0, first, limit)
      if (cell.range > 54) continue
      const count = Math.round(cell.population * density * cell.coverage)
      const clearance = stage === 3 ? 4.8 : stage === 4 ? 3.35 : 3.75
      const spread = stage === 4 && cell.anchor ? .68 : 1
      for (let i = first; i < limit; i++) {
        const entering = !fade[i]
        fade[i] = clamp(fade[i] + dt * (i-first < count ? .65 : -.72), 0, 1)
        if (!fade[i]) continue
        const a = t * .52 + cell.phase + sin(i * 1.7) * .9
        const tx = cell.center.x + radius * sin(a) + cos(i * 3) * 1.45 * spread
        const ty = zone.depth + 3 + cell.center.y + sin(i * 7 + t * .67) * 1.05
        const tz = cell.center.z + radius * cos(a) + sin(i * 13) * 1.55 * spread

        if (entering) {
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
          const gap = grounds.clearance(px[i], py[i] - zone.depth - 3, pz[i])
          if (gap < clearance) {
            const force = (clearance - gap) * 4 / max(.1, gap)
            ax += grounds.offset.x * force
            ay += grounds.offset.y * force
            az += grounds.offset.z * force
          }
          const fx = px[i] - forecast.x, fy = py[i] - forecast.y, fz = pz[i] - forecast.z
          const predicted = hypot(fx, fy, fz)
          if (predicted < avoid && predicted > 0.001) {
            const strength = 14 * (1 - predicted / avoid) ** 2 / predicted
            ax += fx * strength
            ay += fy * strength
            az += fz * strength
          }
          // Local same-school neighbourhood separation & alignment
          for (let j = max(first, i - 6); j <= min(limit - 1, i + 6); j++) {
            if (j === i || !fade[j]) continue
            const mx = px[i] - px[j], my = py[i] - py[j], mz = pz[i] - pz[j]
            const gap = mx * mx + my * my + mz * mz
            if (gap > 2.25) continue
            const separate = max(0, 0.42 - sqrt(gap)) * 13
            ax += (vx[j] - vx[i]) * 0.19 + mx * separate
            ay += (vy[j] - vy[i]) * 0.19 + my * separate
            az += (vz[j] - vz[i]) * 0.19 + mz * separate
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

        const floor = ground(px[i], pz[i]) + 0.55
        if (py[i] < floor) {
          py[i] = floor
          vy[i] = max(0, vy[i])
        }
        py[i] = min(py[i], zone.depth + 2.45)
        obj.position.set(px[i], py[i], pz[i])
        const y = py[i] - zone.depth - 3
        const range = hypot(px[i]-observer.x, y-observer.y, pz[i]-observer.z)
        const gap = grounds.clearance(px[i], y, pz[i])
        const alpha = T.MathUtils.smoothstep(fade[i], 0, 1) *
          (1 - T.MathUtils.smoothstep(range, 23, 38)) * T.MathUtils.smoothstep(gap, 2.25, stage === 3 ? 4.25 : 3.65)
        if (alpha < .005) continue
        if (alpha > .2 && hypot(px[i]-player.x, y-player.y, pz[i]-player.z) < 3.6) discover(name)
        // Fish mesh faces local +X under YXZ order: rotation.x is roll, rotation.z is pitch.
        obj.rotation.set(rollArr[i], yawArr[i], clamp(vy[i] * 0.14, -0.45, 0.45))
        const length = stage === 4 ? size * (1 + .13 * sin(i * 2.7)) : size
        obj.scale.set(length, kVal === 0 ? length * 1.24 : length, length)
        avoidDiver(obj, fishShape, 0.25, false)
        px[i] = obj.position.x
        py[i] = obj.position.y
        pz[i] = obj.position.z
        obj.updateMatrix()
        visibility.setXY(shoal.count, alpha, i)
        shoal.setMatrixAt(shoal.count++, obj.matrix)
      }
    }
    visibility.needsUpdate = true
    shoal.instanceMatrix.needsUpdate = true
  }
}
