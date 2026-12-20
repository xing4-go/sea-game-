import { ground } from './seabed.js'
import { biomes } from './biomes.js'
import { obstaclesAt } from './collision.js'
import { forEachEcho } from './encounters.js'
import { createProfile } from './depthProfile.js'
import './depthProfile.css'

const tau = Math.PI * 2
const gold = '#ffda7b', ivory = '#fff5cd', mint = '#8beada'

// All chapters share the same relief. Their sea levels differ by whole metres,
// so the one-metre contour lines and shading can use the same raster.
const extent = 110
function relief(cx = 0, cz = 0) {
  const tile = document.createElement('canvas')
  const size = tile.width = tile.height = 660
  const context = tile.getContext('2d')
  const pixels = context.createImageData(size, size)
  const stride = 2 * extent / size
  const previousRow = new Float32Array(size)
  for (let row = 0; row < size; row++) {
    let left = 0
    for (let col = 0; col < size; col++) {
      const h = ground(cx + (col + 0.5) * stride - extent, cz + (row + 0.5) * stride - extent)
      const above = previousRow[col]
      const slope = (h - left + h - above) / stride
      const line = Math.floor(h) !== Math.floor(left) || Math.floor(h) !== Math.floor(above)
      const light = Math.max(0, Math.min(1, (h + 0.45) / 6 + 0.12 * slope))
      const i = (row * size + col) * 4
      pixels.data[i] = 17 + light * 40
      pixels.data[i + 1] = 71 + light * 87
      pixels.data[i + 2] = 93 + light * 56
      pixels.data[i + 3] = 100 + light * 95
      if (line) {
        pixels.data[i] = 117
        pixels.data[i + 1] = 201
        pixels.data[i + 2] = 192
        pixels.data[i + 3] = 103
      }
      previousRow[col] = left = h
    }
  }
  context.putImageData(pixels, 0, 0)
  // The surface view spans three times as far. Prefilter it once to avoid
  // subpixel contour shimmer during heading changes.
  const wide = document.createElement('canvas')
  wide.width = wide.height = size / 2
  const overview = wide.getContext('2d')
  overview.imageSmoothingQuality = 'high'
  overview.drawImage(tile, 0, 0, wide.width, wide.height)
  return { wide, tile, cx, cz }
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
  canvas.setAttribute('aria-label', '航向小地图，白色为自己，金色为目标，橙红为同层障碍，灰蓝为异层地形，等深线间距一米')
  compass.prepend(canvas)
  let terrain = relief()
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

  return ({ pos, heading, stage, phase, stars, route, target, depth, scan, source }) => {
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
    circle(0, 0, 36, null, '#c5e1de32')

    c.save()
    circle(0, 0, 72); c.clip()
    c.save()
    c.rotate(-heading); c.scale(scale, scale); c.translate(-pos.x, -pos.z)
    // Recenter the contour raster before its edge enters the compass.
    if (Math.abs(pos.x - terrain.cx) > 58 || Math.abs(pos.z - terrain.cz) > 58) {
      terrain = relief(Math.round(pos.x), Math.round(pos.z))
    }
    c.drawImage(dive ? terrain.tile : terrain.wide, terrain.cx - extent, terrain.cz - extent, extent * 2, extent * 2)
    drawObstacles(c, scale, pos, stage, depth, dive)
    c.restore()

    if (dive && scan < 3) {
      c.save()
      const reach = Math.min(13, scan * 8)
      project(source)
      c.globalAlpha = Math.max(0, 1 - scan / 1.7)
      circle(pt[0], pt[1], reach * scale, '#4cffdf25', mint)
      c.globalAlpha = Math.min(1, 3 - scan)
      forEachEcho((position, size) => {
        if (source.distanceToSquared(position) > reach * reach) return
        project(position)
        circle(pt[0], pt[1], size > 2 ? 4 : size > 0.3 ? 2.3 : 1, size > 2 ? '#ffab76' : mint)
      })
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

    const profile = drawProfile(pos, heading, stage, phase, target, depth)
    const vertical = profile.targetDepth - depth
    const cue = Math.abs(vertical) > 0.8 && phase === 'dive' ? (vertical > 0 ? ' ↓' : ' ↑') + Math.round(Math.abs(vertical)) + ' m' : ''
    const label = phase === 'gate' ? '旋涡' : phase === 'return' ? '↑ 上浮' : dive ? (route.length > 1 ? '星珠' : '遗迹') : '星光'
    const dist = profile.distance
    const text = label + ' ' + (dist < 10 ? dist.toFixed(1) : Math.round(dist)) + ' m' + cue
    if (destination.data !== text) destination.data = text

    const clearance = Math.max(0, biomes[stage].depth + 3 - ground(pos.x, pos.z) - depth)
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
