import * as T from 'three'
import { tidalBanks } from './routes.js'
import { seeded } from './rng.js'

// A half-metre signed distance atlas shared by bathymetry, hull and shaders.
const width = 288, height = 400, data = new Uint8Array(width*height)
export const bankMap = new T.DataTexture(data,width,height,T.RedFormat)
bankMap.magFilter = bankMap.minFilter = T.LinearFilter
const {sin,cos} = Math
const dist = new Float32Array(width*height).fill(16)
for (const b of tidalBanks()) {
  for (let j=0;j<height;j++) {
    const dz = j*.5-74-b.z
    if (Math.abs(dz)>34) continue
    for (let i=0;i<width;i++) {
      const dx = i*.5-64-b.x
      if (Math.abs(dx)>34) continue
      const d = (Math.sqrt((dx/b.rx)**2+(dz/b.rz)**2)-1)*Math.min(b.rx,b.rz)
      const k = i+j*width
      dist[k] = Math.min(dist[k],d)
    }
  }
}
for (let k=0;k<data.length;k++) {
  const x = k%width*.5-64, z = Math.floor(k/width)*.5-74
  const r = .31*sin(x*1.36+z*.77)+.14*cos(z*2.7-x*.42)+.12*sin(x*3.5+z*1.8)
  data[k] = T.MathUtils.clamp(Math.round((dist[k]+r+8)*10),0,230)
}
bankMap.needsUpdate = true

export function bankDistance(x,z) {
  const u = (x+64)*2, v = (z+74)*2
  if (u<0 || v<0 || u>=width-1 || v>=height-1) return 15
  const i = Math.floor(u), j = Math.floor(v), k = i+j*width
  const mix = T.MathUtils.lerp
  return mix(mix(data[k],data[k+1],u-i),mix(data[k+width],data[k+width+1],u-i),v-j)*.1-8
}
export function mudDepth(d) {
  return d < 0 ? 0 : .63*d+1.8*Math.max(0,d-.42)**2
}

export function tidalHeight(d,x,z,t,base) {
  const offshore = T.MathUtils.smoothstep(d,0,14)
  const ripple = .059*sin(2.2*d+1.65*t+.34*sin(.58*z))+.022*sin(3.7*d+2.8*t+.61*x)
  return base*(.12+.88*offshore)+(1-offshore)*ripple
}
export const bankGLSL = `
 uniform sampler2D tidalAtlas;
 float bankDistance(vec2 q){
   return texture2D(tidalAtlas,(q*2.+vec2(128.5,148.5))/vec2(288.,400.)).r*25.5-8.;
 }
 float tidalHeight(float d,vec2 q,float t,float base){
   float offshore=smoothstep(0.,14.,d);
   float ripple=.059*sin(2.2*d+1.65*t+.34*sin(.58*q.y))+.022*sin(3.7*d+2.8*t+.61*q.x);
   return base*(.12+.88*offshore)+(1.-offshore)*ripple;
 }`

export function buildBanks(root) {
  const rng = seeded('tidal-sedge')
  const positions=[], colors=[], indices=[], grass=[], blades=[]
  const shrubs=[]
  const ids = new Int32Array(data.length).fill(-1)
  const c = new T.Color()
  for (let k=0;k<data.length;k++) {
    const d = data[k]*.1-8
    if (d>3.8) continue
    const x = k%width*.5-64, z = Math.floor(k/width)*.5-74
    const h = 1.15+.26*sin(.68*x+.29*z)+.17*cos(1.2*z)+.11*rng()
    const y = d<0 ? h*(1-Math.exp(.61*d)) : -mudDepth(d)
    ids[k] = positions.length/3
    positions.push(x,y,z)
    c.setHex(y<-.25 ? 0x583936 : y<.2 ? 0x966044 : y<.55 ? 0x78503a : 0x55522a)
    c.multiplyScalar(.65+.35*rng()+.17*sin(x*3+z))
    colors.push(c.r,c.g,c.b)
    const a=ids[k-width-1], b=ids[k-width], e=ids[k-1], f=ids[k]
    if (a>=0 && b>=0 && e>=0) indices.push(a,e,b,b,e,f)
    if (d < -2 && rng() < .022 && cos(z*.78+x*.5) > -.25) shrubs.push({x,y,z})
    if (y<.15 || rng()>.12+.11*cos(z+x*.67)) continue
    for (let n=0;n<8;n++) {
      const ang=rng()*Math.PI*2, dx=cos(ang), dz=sin(ang)
      const len=.24+rng()*.52
      grass.push(x-.045*dz,y-.12,z+.045*dx, x+.045*dz,y-.12,z-.045*dx, x+dx*len*.55,y+len,z+dz*len*.55)
      blades.push(.045,.061,.009,.06,.052,.014,.26,.23+.08*rng(),.035)
    }
  }
  for (const [verts,pigment,faces] of [[positions,colors,indices],[grass,blades,null]]) {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
    g.setAttribute('color',new T.Float32BufferAttribute(pigment,3))
    if (faces) g.setIndex(faces)
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.96,side:T.DoubleSide}))
    mesh.name=faces?'Tidal mudbanks':'Salt meadow'
    root.add(mesh)
  }
  return shrubs
}
