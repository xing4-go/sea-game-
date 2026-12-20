import { ground } from './seabed.js'
import { bankDistance, mudDepth } from './estuary.js'

function waterDepth(stage,base,x,z) {
  const bottom = Math.max(0,base-ground(x,z))
  return stage === 2 ? Math.min(bottom,mudDepth(bankDistance(x,z))) : bottom
}
import { biomes } from './biomes.js'
import { obstaclesAt } from './collision.js'
import { forEachEcho } from './encounters.js'
import { createProfile } from './depthProfile.js'

const tau = Math.PI * 2
const gold = '#ffda7b', ivory = '#fff5cd', mint = '#8beada'

export const SONAR_DURATION = 4.2
export const SONAR_SPEED = 15
export const SONAR_MAX_REACH = 22

const DIVE_EXTENT = 28
const DIVE_SIZE = 504
const WIDE_EXTENT = 104
const WIDE_SIZE = 520

function smoothstep(x, edge0, edge1) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export function sampleContourPixel(d, gx, gz, baseDepth, majorStep, out = [0, 0, 0, 0]) {
  const grad = Math.hypot(gx, gz)
  const shallow = Math.max(0, Math.min(1, 1 - d / (baseDepth + 2.5)))
  const hill = (-gx - gz) / Math.max(0.055, grad * 1.65)
  const light = Math.max(0, Math.min(1, shallow * 0.78 + 0.14 + 0.14 * hill))

  let r = 11 + light * 51
  let g = 52 + light * 110
  let b = 74 + light * 82
  let a = 115 + light * 90

  const slopeVis = smoothstep(grad, 0.003, 0.018)
  if (slopeVis > 0) {
    const denom = Math.max(0.03, grad)
    const minorDistPx = Math.abs(d - Math.round(d)) / denom
    const majorDistPx = (Math.abs(d / majorStep - Math.round(d / majorStep)) * majorStep) / denom
    const minorLine = slopeVis * (1 - smoothstep(minorDistPx, 0.35, 1.25))
    const majorLine = slopeVis * (1 - smoothstep(majorDistPx, 0.55, 1.65))
    if (minorLine > 0) {
      const w = minorLine * 0.52
      r += (138 - r) * w
      g += (224 - g) * w
      b += (216 - b) * w
      a += (168 - a) * w
    }
    if (majorLine > 0) {
      const w = majorLine * 0.85
      r += (222 - r) * w
      g += (248 - g) * w
      b += (236 - b) * w
      a += (224 - a) * w
    }
  }
  out[0] = Math.round(r)
  out[1] = Math.round(g)
  out[2] = Math.round(b)
  out[3] = Math.round(a)
  return out
}

export function renderBathymetry(size, halfExtent, cx, cz, stage) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = size
  const context = tile.getContext('2d')
  const pixels = context.createImageData(size, size)
  const baseDepth = biomes[stage].depth + 3
  const majorStep = baseDepth > 22 ? 4 : 3
  const step = (2 * halfExtent) / size
  const stride = size + 2
  const grid = new Float32Array(stride * stride)

  for (let row = 0; row < stride; row++) {
    const wz = cz + (row - 0.5) * step - halfExtent
    const rowOff = row * stride
    for (let col = 0; col < stride; col++) {
      const wx = cx + (col - 0.5) * step - halfExtent
      grid[rowOff + col] = waterDepth(stage,baseDepth,wx,wz)
    }
  }

  const rgba = [0, 0, 0, 0]
  for (let row = 0; row < size; row++) {
    const gRow = (row + 1) * stride
    for (let col = 0; col < size; col++) {
      const idx = gRow + col + 1
      const d = grid[idx]
      const gx = (grid[idx + 1] - grid[idx - 1]) * 0.5
      const gz = (grid[idx + stride] - grid[idx - stride]) * 0.5
      sampleContourPixel(d, gx, gz, baseDepth, majorStep, rgba)
      const p = (row * size + col) * 4
      pixels.data[p] = rgba[0]
      pixels.data[p + 1] = rgba[1]
      pixels.data[p + 2] = rgba[2]
      pixels.data[p + 3] = rgba[3]
    }
  }
  context.putImageData(pixels, 0, 0)
  return { canvas: tile, extent: halfExtent, cx, cz, stage }
}

export function filterSonarContacts(contacts, source, scan, shoalGrid = new Uint8Array(24 * 24)) {
  const detected = []
  if (!(scan >= 0 && scan < SONAR_DURATION)) return detected
  const reach = Math.min(SONAR_MAX_REACH, scan * SONAR_SPEED)
  const reachSq = reach * reach
  const fadeOut = 1 - smoothstep(scan, 2.6, SONAR_DURATION)
  if (fadeOut <= 0.01) return detected
  shoalGrid.fill(0)

  const visit = (position, size) => {
    const dx = position.x - source.x
    const dy = (position.y ?? 0) - (source.y ?? 0)
    const dz = position.z - source.z
    const dSq = dx * dx + dy * dy + dz * dz
    if (dSq > reachSq) return
    const dist = Math.sqrt(dSq)
    const hitAge = scan - dist / SONAR_SPEED
    if (hitAge < 0) return
    if (size <= 0.35) {
      const gx = Math.floor((dx + SONAR_MAX_REACH) / 2)
      const gz = Math.floor((dz + SONAR_MAX_REACH) / 2)
      if (gx < 0 || gx >= 24 || gz < 0 || gz >= 24) return
      const cell = gz * 24 + gx
      if (shoalGrid[cell]) return
      shoalGrid[cell] = 1
    }
    const alpha = Math.min(1, hitAge / 0.08) * fadeOut
    if (alpha <= 0.02) return
    detected.push({ position, size, alpha, color: '#ff3b3b' })
  }

  if (typeof contacts === 'function') {
    contacts(visit)
  } else {
    for (let i = 0; i < contacts.length; i++) {
      visit(contacts[i].position, contacts[i].size)
    }
  }
  return detected
}

function traceObstacle(c, o) {
  const { kind, x, z, rx, rz, angle = 0 } = o
  if (kind === 'pier' || kind === 'wreck') {
    const dx = Math.cos(angle) * rx, dz = Math.sin(angle) * rx
    const vx = -Math.sin(angle) * rz, vz = Math.cos(angle) * rz
    c.moveTo(x - dx - vx, z - dz - vz)
    c.lineTo(x + dx - vx, z + dz - vz)
    c.lineTo(x + dx + vx, z + dz + vz)
    c.lineTo(x - dx + vx, z - dz + vz)
  } else {
    c.moveTo(x + rx * Math.cos(angle), z + rx * Math.sin(angle))
    c.ellipse(x, z, rx, rz, angle, 0, tau)
  }
  c.closePath()
}

// Draw each layer in one beginPath/fill pass (zero per-frame Path2D allocation, no opacity stacking).
function drawObstacles(c, scale, pos, stage, depth, dive) {
  const range = 73 / scale

  c.beginPath()
  for (const o of obstaclesAt(stage, depth, dive)) {
    if (o.active) continue
    const reach = range + o.rx + o.rz
    if (Math.abs(o.x - pos.x) > reach || Math.abs(o.z - pos.z) > reach) continue
    traceObstacle(c, o)
  }
  c.fillStyle = '#6599a455'
  c.fill()

  c.beginPath()
  for (const o of obstaclesAt(stage, depth, dive)) {
    if (!o.active) continue
    const reach = range + o.rx + o.rz
    if (Math.abs(o.x - pos.x) > reach || Math.abs(o.z - pos.z) > reach) continue
    traceObstacle(c, o)
  }
  c.strokeStyle = '#ffbf94'
  c.lineWidth = 1.8 / scale
  c.lineJoin = 'round'
  c.stroke()
  c.fillStyle = '#a95241'
  c.fill()
}

export function createChart() {
  const compass = document.querySelector('.compass')
  const canvas = document.createElement('canvas')
  canvas.id = 'chart'
  canvas.width = canvas.height = 420
  canvas.setAttribute('aria-label', '等深线声呐小地图，白色为自己，金色为目标，橙红为同层障碍，按 R 主动声呐探测生物显示红点')
  compass.prepend(canvas)
  let diveTerrain = null
  let wideTerrain = null
  const shoalGrid = new Uint8Array(24 * 24)
  const distance = document.getElementById('distance')
  const sounding = document.createElement('span')
  const destination = document.createTextNode('')
  distance.replaceChildren(destination, sounding)
  const drawProfile = createProfile(compass)
  const c = canvas.getContext('2d')
  c.setTransform(2.5, 0, 0, 2.5, 210, 210)
  const water = c.createRadialGradient(0, 0, 4, 0, 0, 82)
  water.addColorStop(0, '#113d50eb')
  water.addColorStop(1, '#04172eef')

  const pt = [0, 0]
  function circle(x, y, r, fill, stroke) {
    c.beginPath(); c.arc(x, y, r, 0, tau)
    if (fill) { c.fillStyle = fill; c.fill() }
    if (stroke) { c.strokeStyle = stroke; c.stroke() }
  }
  function segment(x1, y1, x2, y2, color, width = 1) {
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(x2, y2)
    c.lineWidth = width; c.strokeStyle = color; c.stroke(); c.lineWidth = 1
  }
  function star(x, y, r, fill = gold) {
    c.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = i * tau / 8, size = i % 2 ? r * 0.33 : r
      const px = x + size * Math.cos(a), py = y + size * Math.sin(a)
      if (i === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    c.fillStyle = fill; c.fill()
  }

  const dashPattern = [3, 3]
  const emptyDash = []

  return ({ pos, heading, stage, phase, stars, route, target, depth, scan, source, pitch = 0 }) => {
    const dive = phase === 'dive' || phase === 'return'
    const scale = dive ? 5.4 : 1.62
    const cs = Math.cos(heading), sn = Math.sin(heading)
    function project(p) {
      const dx = p.x - pos.x, dz = p.z - pos.z
      pt[0] = scale * (dx * cs + dz * sn)
      pt[1] = scale * (dz * cs - dx * sn)
      return pt
    }

    c.clearRect(-84, -84, 168, 168)
    circle(0, 0, 81, water, '#edd396aa')
    circle(0, 0, 73, null, '#c5e1de45')
    circle(0, 0, 54, null, '#c5e1de26')
    circle(0, 0, 36, null, '#c5e1de32')

    c.save()
    circle(0, 0, 72); c.clip()
    c.save()
    c.rotate(-heading); c.scale(scale, scale); c.translate(-pos.x, -pos.z)
    if (dive) {
      if (!diveTerrain || diveTerrain.stage !== stage || Math.abs(pos.x - diveTerrain.cx) > 12 || Math.abs(pos.z - diveTerrain.cz) > 12) {
        diveTerrain = renderBathymetry(DIVE_SIZE, DIVE_EXTENT, Math.round(pos.x), Math.round(pos.z), stage)
      }
      c.drawImage(diveTerrain.canvas, diveTerrain.cx - diveTerrain.extent, diveTerrain.cz - diveTerrain.extent, diveTerrain.extent * 2, diveTerrain.extent * 2)
    } else {
      if (!wideTerrain || wideTerrain.stage !== stage || Math.abs(pos.x - wideTerrain.cx) > 50 || Math.abs(pos.z - wideTerrain.cz) > 50) {
        wideTerrain = renderBathymetry(WIDE_SIZE, WIDE_EXTENT, Math.round(pos.x), Math.round(pos.z), stage)
      }
      c.drawImage(wideTerrain.canvas, wideTerrain.cx - wideTerrain.extent, wideTerrain.cz - wideTerrain.extent, wideTerrain.extent * 2, wideTerrain.extent * 2)
    }
    drawObstacles(c, scale, pos, stage, depth, dive)
    c.restore()

    // Active sonar sweep & red contact blips (creatures ONLY show after pressing R).
    if (dive && scan >= 0 && scan < SONAR_DURATION) {
      c.save()
      const reach = Math.min(SONAR_MAX_REACH, scan * SONAR_SPEED)
      if (scan < 1.8) {
        project(source)
        c.globalAlpha = Math.max(0, 1 - scan / 1.8)
        circle(pt[0], pt[1], reach * scale, '#ff3b3b12', '#8beada99')
      }
      const contacts = filterSonarContacts(forEachEcho, source, scan, shoalGrid)
      for (let i = 0; i < contacts.length; i++) {
        const { position, size, alpha } = contacts[i]
        project(position)
        c.globalAlpha = alpha
        circle(pt[0], pt[1], size > 2 ? 6.0 : size > 0.35 ? 4.3 : 2.8, '#ff33333b')
        circle(pt[0], pt[1], size > 2 ? 3.1 : size > 0.35 ? 2.15 : 1.45, '#ff3b3b', '#ffd6d6aa')
      }
      c.restore()
    }

    if (phase === 'sail') {
      // Faint golden dashed constellation polyline connecting remaining stars in order.
      c.save()
      c.setLineDash(dashPattern)
      c.beginPath()
      let startedLine = false
      let firstStar = null
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]
        if (!s.visible) continue
        if (!firstStar) firstStar = s
        project(s.position)
        if (!startedLine) { c.moveTo(pt[0], pt[1]); startedLine = true }
        else c.lineTo(pt[0], pt[1])
      }
      if (startedLine) {
        c.lineWidth = 1.05
        c.strokeStyle = '#ffd97a70'
        c.stroke()
      }
      c.setLineDash(emptyDash)
      c.restore()

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]
        if (!s.visible) continue
        project(s.position)
        const isActive = s === firstStar
        if (isActive) {
          circle(pt[0], pt[1], 6.4, '#ffe58c42', '#fff1b5')
          star(pt[0], pt[1], 5.1, '#fff6c7')
        } else {
          star(pt[0], pt[1], 3.8, gold)
        }
      }
    } else if (phase === 'dive') {
      c.beginPath()
      for (let i = 0; i < route.length; i++) {
        project(route[i])
        if (i === 0) c.moveTo(pt[0], pt[1])
        else c.lineTo(pt[0], pt[1])
      }
      c.lineWidth = 1.2; c.strokeStyle = '#f6d79580'; c.stroke(); c.lineWidth = 1
      for (let i = 0; i < route.length; i++) {
        project(route[i])
        const isFinish = i === route.length - 1
        circle(pt[0], pt[1], isFinish ? 3.2 : (i === 0 ? 2.4 : 1.75), isFinish ? mint : (i === 0 ? ivory : gold))
      }
    }
    c.restore()

    for (let i = 0; i < 36; i++) {
      const a = i * tau / 36 - heading
      const s = Math.sin(a), b = -Math.cos(a)
      segment(74 * s, 74 * b, 78 * s, 78 * b, i % 9 ? '#cbdac560' : gold)
    }

    c.font = 'bold 11px Georgia'
    c.textAlign = 'center'; c.textBaseline = 'middle'
    const nx = -sn * 67, ny = -cs * 67
    circle(nx, ny, 7, '#092236')
    c.fillStyle = ivory; c.fillText('N', nx, ny)

    if (phase !== 'return') {
      project(target)
      let x = pt[0], y = pt[1]
      const dist2D = Math.hypot(x, y)
      const shrink = dist2D > 0.1 ? Math.min(62, Math.max(13, dist2D)) / dist2D : 1
      x *= shrink; y *= shrink
      segment(0, 0, x, y, '#ffe19785')
      circle(x, y, 5.5, '#f7ce5244', gold)
      if (dist2D > 71 || phase === 'gate') star(x, y, 4)
    }

    c.beginPath()
    c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3.5); c.lineTo(-5.5, 6); c.closePath()
    c.fillStyle = ivory; c.fill(); c.strokeStyle = '#062234'; c.stroke()

    const profile = drawProfile(pos, heading, stage, phase, target, depth, pitch)
    const vertical = profile.targetDepth - depth
    const cue = Math.abs(vertical) > 0.8 && phase === 'dive' ? (vertical > 0 ? ' ↓' : ' ↑') + Math.round(Math.abs(vertical)) + ' m' : ''
    const label = phase === 'gate' ? '旋涡' : phase === 'return' ? '↑ 上浮' : dive ? (route.length > 1 ? '星珠' : '遗迹') : '星光'
    const dist = profile.distance
    const text = label + ' ' + (dist < 10 ? dist.toFixed(1) : Math.round(dist)) + ' m' + cue
    if (destination.data !== text) destination.data = text

    const clearance = Math.max(0, waterDepth(stage,biomes[stage].depth+3,pos.x,pos.z)-depth)
    const bearing = Math.atan2(target.x - pos.x, pos.z - target.z) - heading
    const error = Math.round(Math.atan2(Math.sin(bearing), Math.cos(bearing)) * 180 / Math.PI)
    const reading = !dive && biomes[stage].terrain === 'canyon'
      ? (Math.abs(error) <= 4 ? '保持航向' : (error > 0 ? '右转 ' : '左转 ') + Math.abs(error) + '°')
      : (dive ? '距底 ' : '水深 ') + clearance.toFixed(1) + ' m'
    if (sounding.textContent !== reading) {
      sounding.textContent = reading
      sounding.style.color = clearance < 1.5 ? '#ffad83' : '#c8f3eb'
    }
  }
}
