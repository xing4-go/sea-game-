import { ground } from './routes.js'
import { biomes } from './biomes.js'
import { getObstacles } from './collision.js'

const clamp01 = v => Math.max(0, Math.min(1, v))

// Intersect one vertical sounding with the same oriented primitives as moveBody.
// Output is depth below sea level. A gap below a beam stays swimmable.
export function verticalSection(a, x, z, out) {
  if (a.segment) {
    const { start, axis, r, lengthSq } = a.segment
    const dx = x - start.x, dz = z - start.z
    const planar = axis.x ** 2 + axis.z ** 2
    if (planar < 1e-10) {
      const d = r*r - dx*dx - dz*dz
      if (d < 0) return false
      out.top = -start.y - Math.max(axis.y, 0) - Math.sqrt(d)
      out.bottom = -start.y - Math.min(axis.y, 0) + Math.sqrt(d)
      return true
    }
    const center = (dx*axis.x + dz*axis.z) / planar
    if ((dx-axis.x*clamp01(center))**2 + (dz-axis.z*clamp01(center))**2 > r*r) return false
    // Extremise the upper and lower arcs of the swept sphere along the rod.
    const radiusSq = r*r - (dx-axis.x*center)**2 - (dz-axis.z*center)**2
    const delta = axis.y*Math.sqrt(Math.max(0,radiusSq)/(planar*lengthSq))
    const hi = clamp01(center + delta), lo = clamp01(center - delta)
    out.top = -start.y-axis.y*hi-Math.sqrt(Math.max(0,radiusSq-planar*(hi-center)**2))
    out.bottom = -start.y-axis.y*lo+Math.sqrt(Math.max(0,radiusSq-planar*(lo-center)**2))
    return true
  }
  const dx = x-a.x, dz = z-a.z
  const u = (dx*a.c + dz*a.s)/a.rx
  const v = (dz*a.c - dx*a.s)/a.rz
  if (a.box) {
    if (Math.abs(u)>1 || Math.abs(v)>1) return false
    out.top = -a.high
    out.bottom = -a.low
    return true
  }
  const d = 1-u*u-v*v
  if (d<0) return false
  const center = -(a.high+a.low)*.5, rise = (a.high-a.low)*.5*Math.sqrt(d)
  out.top = center-rise
  out.bottom = center+rise
  return true
}

const N = 240
// The abscissa follows the bearing to the objective, not the instantaneous
// look direction. During ascent the objective is directly above the diver.
export function profileSampler() {
  const bed = new Float32Array(N+1)
  const section = {top:0,bottom:0}
  const result = {bed}
  return function sample(pos, heading, stage, phase, target, depth, span) {
    const ascent = phase==='return'
    const dx = ascent ? 0 : target.x-pos.x
    const dz = ascent ? 0 : target.z-pos.z
    const distance = Math.hypot(dx,dz)
    const ux = distance > .001 ? dx/distance : Math.sin(heading)
    const uz = distance > .001 ? dz/distance : -Math.cos(heading)
    const dive = phase==='dive' || ascent
    const targetDepth = phase==='dive' ? -target.y : 0
    const base = biomes[stage].depth+3
    const range = Math.max(dive ? 8 : 26, distance*1.34)
    const origin = ascent ? .5 : .12
    const goal = origin + distance/range
    result.origin = origin
    result.goal = goal
    result.range = range
    result.targetDepth = targetDepth
    result.distance = Math.hypot(distance,targetDepth-depth)
    const step = range/N
    for(let i=0; i<=N; i++) {
      const s = step*i-origin*range
      bed[i] = base-ground(pos.x+s*ux,pos.z+s*uz)
    }
    for(const a of getObstacles(stage)) {
      const x=a.x-pos.x, z=a.z-pos.z
      if (Math.abs(x*uz-z*ux)>a.extent) continue
      const along = x*ux+z*uz+origin*range
      const first = Math.max(0, Math.ceil((along-a.extent)/step))
      const last = Math.min(N, Math.floor((along+a.extent)/step))
      for(let i=first; i<=last; i++) {
        const s = step*i-origin*range
        if (!verticalSection(a,pos.x+s*ux,pos.z+s*uz,section)) continue
        const bottom = Math.min(bed[i],section.bottom)
        if (bottom>section.top) span(i/N, section.top, bottom)
      }
    }
    return result
  }
}

export function predictPitchRay({ origin, goal, range, depth, targetDepth, pitch = 0, maxDepth }) {
  const maxSpan = Math.max(0.001, (1 - origin) * range)
  const clampedPitch = Math.max(-1.38, Math.min(1.38, pitch))
  const slope = Math.tan(clampedPitch)
  let endSpan = maxSpan
  if (slope > 1e-6) {
    endSpan = depth >= maxDepth ? 0 : Math.min(endSpan, (maxDepth - depth) / slope)
  } else if (slope < -1e-6) {
    endSpan = depth <= 0 ? 0 : Math.min(endSpan, -depth / slope)
  }
  endSpan = Math.max(0, endSpan)
  const endFraction = origin + endSpan / range
  const endDepth = Math.max(0, Math.min(maxDepth, depth + endSpan * slope))
  const goalSpan = Math.max(0, (goal - origin) * range)
  const predictedAtGoal = depth + goalSpan * slope
  const miss = predictedAtGoal - targetDepth
  const onTarget = goalSpan > 0.05
    ? Math.abs(miss) <= 0.85
    : (targetDepth === 0 && (depth <= 0.35 || clampedPitch < -0.12))
  return { endFraction, endDepth, predictedAtGoal, miss, onTarget }
}

export function createProfile(compass) {
  const canvas=document.createElement('canvas')
  canvas.id='depthProfile'
  canvas.setAttribute('role','img')
  canvas.setAttribute('aria-label','沿目标方向的水深剖面，刻度单位为米。白色为自己，虚线为当前视角垂直角度预测线，金色为目标，青色为海床，橙红为障碍物')
  const width=168, height=78, left=23, right=164, surface=11, bottom=72
  canvas.width=width*3
  canvas.height=height*3
  compass.append(canvas)
  const c=canvas.getContext('2d')
  c.scale(3,3)
  c.font='12px sans-serif'
  c.textBaseline='middle'
  c.textAlign='right'
  c.lineJoin='round'
  const water=c.createLinearGradient(0,0,0,height)
  water.addColorStop(0,'#103c50ee')
  water.addColorStop(1,'#04172ef5')
  const bedColor=c.createLinearGradient(0,10,0,height)
  bedColor.addColorStop(0,'#57b4a8')
  bedColor.addColorStop(1,'#225668')
  const sample=profileSampler()
  let scale
  const y=d=>surface+d*scale
  const x=f=>left+(right-left)*f
  function obstacle(f,top,base) {
    c.rect(x(f)-.34,y(top),.69,Math.max(.9,(base-top)*scale))
  }
  function line(x0,y0,x1,y1,color) {
    c.beginPath(); c.moveTo(x0,y0); c.lineTo(x1,y1)
    c.strokeStyle=color; c.stroke()
  }
  const dashed=[3.5,2.8], solid=[]
  return (pos,heading,stage,phase,target,depth,pitch=0)=>{
    c.clearRect(0,0,width,height)
    c.fillStyle=water
    c.fillRect(0,0,width,height)
    c.lineWidth=.85
    const maxDepth=biomes[stage].depth+6
    scale=(bottom-surface)/maxDepth
    const interval=maxDepth>25 ? 10 : 5
    for(let d=0;d<=maxDepth;d+=interval) {
      const py=y(d)
      c.fillStyle='#bcdedc'
      c.fillText(d===0 ? '0m' : d, d===0 ? 19 : 17, py)
      line(left,py,right,py,d===0 ? '#95e4dd' : '#b2e1df38')
    }
    c.save()
    c.beginPath()
    c.rect(left,1,right-left,height-1)
    c.clip()
    c.beginPath()
    const profile=sample(pos,heading,stage,phase,target,depth,obstacle)
    c.fillStyle='#f3976e'
    c.fill()
    c.beginPath()
    c.moveTo(left,height+1)
    for(let i=0;i<=N;i++) c.lineTo(x(i/N),y(profile.bed[i]))
    c.lineTo(right,height+1)
    c.fillStyle=bedColor
    c.fill()
    c.strokeStyle='#8beada'
    c.lineWidth=1.35
    c.stroke()
    c.restore()
    const px=x(profile.origin), py=y(depth), gx=x(profile.goal), gy=y(profile.targetDepth)
    const ray=predictPitchRay({
      origin:profile.origin,
      goal:profile.goal,
      range:profile.range,
      depth,
      targetDepth:profile.targetDepth,
      pitch,
      maxDepth
    })
    const ex=x(ray.endFraction), ey=y(ray.endDepth)
    c.save()
    c.beginPath()
    c.rect(left,surface-2,right-left,bottom-surface+4)
    c.clip()
    c.lineWidth=ray.onTarget ? 1.45 : 1.18
    c.setLineDash(dashed)
    line(px,py,ex,ey,ray.onTarget ? '#9efce6' : '#ffe8a9cc')
    c.setLineDash(solid)
    if (phase==='dive' && !ray.onTarget && profile.goal>profile.origin) {
      const interceptY=y(Math.max(0,Math.min(maxDepth,ray.predictedAtGoal)))
      c.beginPath()
      c.arc(gx,interceptY,1.7,0,Math.PI*2)
      c.fillStyle='#ffe8a988'
      c.fill()
    }
    c.restore()
    if (ray.onTarget && (phase==='dive' || phase==='return')) {
      c.beginPath()
      c.arc(gx,gy,8.2,0,Math.PI*2)
      c.lineWidth=1
      c.strokeStyle='#9efce6aa'
      c.stroke()
    }
    c.lineWidth=1.15
    c.beginPath()
    c.arc(px,py,3.65,0,Math.PI*2)
    c.fillStyle='#fffcec'
    c.fill()
    c.strokeStyle='#102335'
    c.stroke()
    c.beginPath()
    for(let i=0;i<8;i++) {
      const r=i%2 ? 2.4 : 6.7
      const a=i*Math.PI/4
      c.lineTo(gx+Math.cos(a)*r,gy+Math.sin(a)*r)
    }
    c.closePath()
    c.fillStyle='#ffda7b'
    c.fill()
    c.strokeStyle='#49341a'
    c.stroke()
    return profile
  }
}
