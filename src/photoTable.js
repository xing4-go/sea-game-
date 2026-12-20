import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { seeded } from './rng.js'

function paper(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// A small hand-printed bookplate before the first snapshot is taken.
function bookplate(c,w,h) {
  const rng = seeded('gallery-bookplate')
  const sky = c.createLinearGradient(0,0,0,h)
  sky.addColorStop(0,'#122249')
  sky.addColorStop(.6,'#367e98')
  sky.addColorStop(.61,'#165677')
  sky.addColorStop(1,'#0c2347')
  c.fillStyle = sky
  c.fillRect(0,0,w,h)
  function oval(x,y,a,b,angle,color) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x*w,y*h,a*w,b*h,angle,0,Math.PI*2)
    c.fill()
  }
  for(let i=0;i<48;i++) oval(rng(),rng()*.5,.001+.004*rng(),.006,0,'#ffe7a6')
  for(let i=7;i>0;i--) oval(.71,.3,.075+i*.015,(.075+i*.015)*w/h,0,'#ffd0571c')
  oval(.71,.3,.075,.075*w/h,0,'#ffe398')
  for(let i=0;i<630;i++) {
    const x=rng(), y=.59+rng()*.45
    const reflection = Math.abs(x-.71) < rng()*.18
    oval(x,y,.006+.052*rng(),.002+.009*rng(),.09*Math.sin(21*x+y*45),
      reflection ? '#ffd785bc' : ['#35a1aa','#6dc8ce','#164270','#0d3458'][i%4])
  }
  function shape(color,vertices) {
    c.fillStyle=color
    c.beginPath()
    for(const [x,y] of vertices) c.lineTo(x*w,y*h)
    c.closePath()
    c.fill()
  }
  shape('#0c1931',[[.17,.7],[.51,.68],[.46,.76],[.23,.76]])
  shape('#fff0bd',[[.34,.16],[.34,.65],[.19,.65]])
  shape('#f1a04c',[[.365,.28],[.47,.64],[.365,.64]])
}

export function photoTable(scene,camera) {
  const table = new T.Group()
  table.name = 'Photo table'
  scene.add(table)

  // Bake the turned legs, drawer, brass mouldings, books and easel together.
  const parts=[]
  function add(shape,color,x,y,z,tilt=0,yaw=0) {
    const g=shape.index ? shape.toNonIndexed() : shape
    g.rotateX(tilt).rotateY(yaw).translate(x,y,z)
    const count=g.attributes.position.count
    const colors=new T.BufferAttribute(new Float32Array(count*3),3)
    const rgb=new T.Color(color)
    for(let i=0;i<count;i++) colors.setXYZ(i,rgb.r,rgb.g,rgb.b)
    g.setAttribute('color',colors)
    parts.push(g)
  }
  const wood=0x7e3d21, edge=0x43211b, gold=0xf0ae4a, brass=0xb67837
  const box=(x,y,z,w,h,d,color,tilt=0,yaw=0)=>
    add(new RoundedBoxGeometry(w,h,d,1,.009),color,x,y,z,tilt,yaw)
  const profile=[[.032,0],[.047,.014],[.047,.047],[.028,.063],[.036,.26],
    [.057,.4],[.061,.43],[.052,.454],[.036,.46],[.033,.5],[.058,.54],[.054,.59],[.05,.62]]
    .map(([r,h])=>new T.Vector2(r,h))
  for(const x of [-.586,.586]) for(const z of [-.252,.252]) {
    add(new T.LatheGeometry(profile,18),wood,x,0,z)
    for(const [y,r] of [[.036,.049],[.45,.056],[.549,.061]]) {
      add(new T.CylinderGeometry(r,r,.019,20),brass,x,y,z)
    }
  }
  box(0,.623,0,1.31,.174,.634,edge)
  box(0,.635,.319,1.234,.144,.025,wood)
  for(const x of [-.533,.533]) {
    add(new T.SphereGeometry(.036,14,10),gold,x,.635,.348)
  }
  box(0,.726,0,1.464,.055,.755,edge)
  box(0,.756,0,1.476,.012,.765,gold)
  box(0,.785,0,1.49,.05,.78,wood)
  box(0,.81,0,1.39,.008,.7,0x285154)
  box(0,.628,.343,.852,.177,.02,brass)
  const plaque=paper(768,148,(c,w,h)=>{
    c.fillStyle='#142826'
    c.fillRect(0,0,w,h)
    c.font='bold 106px "Microsoft YaHei", sans-serif'
    c.textAlign='center'
    c.textBaseline='middle'
    c.fillStyle='#ffe2a3'
    for(const [i,v] of Array.from('航海相册').entries()) c.fillText(v,w/2+(i-1.5)*138,h*.53)
    for(const x of [60,w-60]) {
      c.beginPath()
      c.moveTo(x,47); c.lineTo(x+12,74); c.lineTo(x,101); c.lineTo(x-12,74)
      c.fill()
    }
  })
  function panel(width,height,map,x,y,z,tilt=0) {
    const mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map}))
    mesh.rotation.x=tilt
    mesh.position.set(x,y,z)
    table.add(mesh)
    return mesh
  }
  panel(.833,.158,plaque,0,.628,.355)
  // Stacked linen albums with gilt spines and warm page edges.
  for(let i=0;i<2;i++) {
    const y=.852+i*.075, yaw=.09-i*.26
    const binding=i ? 0x9d422a : 0x173342
    box(.49,y,.095,.281,.059,.388,0xeed6a5,0,yaw)
    for(const sign of [-1,1]) box(.49,y+sign*.032,.095,.31,.012,.408,binding,0,yaw)
    box(.49+.197*Math.sin(yaw),y,.095+.197*Math.cos(yaw),.31,.067,.019,binding,0,yaw)
    for(const side of [-1,1]) {
      box(.49+.21*Math.sin(yaw)+side*.114*Math.cos(yaw),y,
        .095+.21*Math.cos(yaw)-side*.114*Math.sin(yaw),.014,.064,.008,gold,0,yaw)
    }
  }

  const tilt=-.24
  const frameX=-.135
  box(frameX,1.098,-.184,.062,.61,.052,edge,.39)
  box(frameX,1.15,.01,.996,.64,.052,edge,tilt)
  box(frameX,1.153,.026,.978,.624,.037,gold,tilt)
  box(frameX,1.158,.047,.936,.582,.022,0xffe3ad,tilt)
  box(frameX,.845,.161,1.016,.045,.116,brass)
  const placeholder=paper(768,432,bookplate)
  const photo=panel(.885,.498,placeholder,frameX,1.163,.061,tilt)
  // Use one canvas for the lifetime of the gallery. Old blob loads cannot
  // replace newer snapshots or allocate textures after the gallery closes.
  let requested=null, pending=null
  function setPhoto(url) {
    if(url===requested) return
    requested=url
    if(pending) pending.onload=pending.onerror=null
    pending=null
    const canvas=placeholder.image
    const c=canvas.getContext('2d')
    function reset() {
      bookplate(c,canvas.width,canvas.height)
      placeholder.needsUpdate=true
    }
    if(!url) return reset()
    const img=new Image()
    pending=img
    img.onload=()=>{
      if(requested!==url) return
      pending=null
      const scale=Math.min(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight)
      const w=img.naturalWidth*scale, h=img.naturalHeight*scale
      c.fillStyle='#15262d'
      c.fillRect(0,0,canvas.width,canvas.height)
      c.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
      placeholder.needsUpdate=true
    }
    img.onerror=()=>{pending=null;reset()}
    img.src=url
  }
  photo.name='Latest voyage photograph'
  const furniture=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.44,metalness:.12
  }))
  table.add(furniture)
  for(const part of parts) part.dispose()

  const shadow=paper(128,128,(c,w,h)=>{
    const gradient=c.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'#080404d0')
    gradient.addColorStop(.58,'#08040490')
    gradient.addColorStop(1,'#08040400')
    c.fillStyle=gradient
    c.fillRect(0,0,w,h)
  })
  const contact=panel(2.25,1.28,shadow,0,.005,0,-Math.PI/2)
  contact.material.transparent=true
  contact.material.depthWrite=false

  const ray=new T.Raycaster(), cursor=new T.Vector2()
  const local=new T.Ray(), inverse=new T.Matrix4()
  const deskBounds=new T.Box3(new T.Vector3(-.76,.51,-.41),new T.Vector3(.76,.84,.42))
  const printBounds=new T.Box3(new T.Vector3(-.65,.81,-.16),new T.Vector3(.39,1.49,.19))
  const albumBounds=new T.Box3(new T.Vector3(.29,.81,-.15),new T.Vector3(.69,1,.35))
  let interactive=false
  function hit(ndcX,ndcY) {
    if(!interactive || !table.visible) return false
    camera.updateMatrixWorld()
    table.updateMatrixWorld()
    ray.setFromCamera(cursor.set(ndcX,ndcY),camera)
    local.copy(ray.ray).applyMatrix4(inverse.copy(table.matrixWorld).invert())
    return local.intersectsBox(deskBounds)||local.intersectsBox(printBounds)||local.intersectsBox(albumBounds)
  }
  function update(time,progress,aspect) {
    interactive=progress===0
    table.visible=progress<1
    // Keep the furniture planted as the camera moves past it. Only adapt
    // the staging to the initial field of view on a viewport resize.
    const narrow=T.MathUtils.smoothstep(1/aspect,.65,1.8)
    const half=4.33*Math.tan((41+19*narrow)*Math.PI/360)*aspect
    table.scale.setScalar(Math.min(.755,half*.394))
    table.position.set(.1+Math.min(2.76,.626*half),0,4.77)
    table.rotation.y=-Math.atan2(table.position.x-.18,4.33)*.83
  }
  return {update,setPhoto,hit}
}
