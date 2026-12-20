import { photoTable } from './photoTable.js'
import { entranceMotion } from './runner.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {seeded} from './rng.js'

const tau = Math.PI * 2
const ease = (t, a, b) => T.MathUtils.smoothstep(t, a, b)

function paintedTexture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// Small studies on the side walls. Alternating warm and cool palettes lead to the sea.
function study(index) {
  const rand = seeded('gallery-study-' + index)
  return paintedTexture(320, 400, (ctx, w, h) => {
    const flower = index % 2 === 0
    const sky = ['#c9962f', '#92afba', '#509c90', '#5283ad'][index]
    const land = flower ? '#db8a33' : '#d5a03b'
    ctx.fillStyle = sky
    ctx.fillRect(0,0,w,h)
    ctx.fillStyle = land
    ctx.fillRect(0,flower ? 320 : 238,w,h)
    function stroke(x,y,a,length,width,color) {
      ctx.fillStyle=color
      ctx.beginPath()
      ctx.ellipse(x,y,length,width,a,0,tau)
      ctx.fill()
    }
    for(let i=0;i<5600;i++){
      const x=rand()*w,y=rand()*h
      const a=flower ? 1.3+rand()*.6 : Math.sin(x*.04+y*.013)*.42
      stroke(x,y,a,4+rand()*14,.8+rand()*2,rand()>.55?'#ffe39344':'#14345e2b')
    }
    if(flower){
      for(let j=0;j<14;j++){
        const x=38+rand()*245,y=40+rand()*150,r=14+rand()*19
        stroke((x+154)/2,(y+256)/2,Math.atan2(256-y,154-x),Math.hypot(256-y,154-x)/2,3,'#485532')
        for(let k=0;k<42;k++){
          const a=k*tau/42
          stroke(x+r*Math.cos(a),y+r*Math.sin(a),a,r*.53,2+rand()*3,rand()<.55?'#f7c62c':'#dd7711')
        }
        stroke(x,y,0,r*.62,r*.65,'#734626')
        for(let k=0;k<62;k++)stroke(x+(rand()-.5)*r,y+(rand()-.5)*r,0,2,1.4,'#dc9c2e')
      }
      stroke(157,286,0,62,73,'#663420')
      stroke(157,286,0,59,71,'#f8cf74')
      stroke(157,257,0,59,38,'#dd8626')
      for(let k=0;k<730;k++){
        const u=rand()*2-1,v=rand()*2-1
        if(u*u+v*v>.89)continue
        stroke(157+59*u,286+71*v,.14*u,3+rand()*6,1.3,u<0?'#ffd97955':'#8e442833')
      }
    }else{
      stroke(227,100,0,33,33,'#fff198')
      for(let i=0;i<900;i++){
        const x=rand()*w
        stroke(x,225+Math.sin(x*.031)*16+rand()*26,.25,12,3,rand()<.5?'#526643':'#687658')
      }
      for(let j=0;j<3;j++){
        const x=68+j*25
        stroke(x,178+j*12,.03,20,129-j*22,'#17383c')
        for(let i=0;i<380;i++)stroke(x+rand()*28-14,69+j*26+rand()*170,1.29,14,1.7,rand()<.7?'#2c4b3b':'#657135')
      }
      for(let i=0;i<1800;i++)stroke(rand()*w,270+rand()*140,1.3,10,1.6,rand()<.7?'#fbcc47':'#b86a24')
    }
  })
}

function parquet() {
  const rand = seeded('walnut-inlay')
  return paintedTexture(1024,1024,(c,w,h)=>{
    c.fillStyle='#221812'
    c.fillRect(0,0,w,h)
    for(let i=0;i<32;i++){
      for(let j=-1;j<4;j++){
        const x=i*32,y=j*256+i%3*85
        const shade=20+rand()*11
        c.fillStyle='hsl(25,41%,'+shade+'%)'
        c.fillRect(x+1,y+1,31,255)
        for(let k=0;k<90;k++){
          const u=x+rand()*29+1
          c.fillStyle=rand()<.45?'#ffe5ad18':'#1b0c0622'
          c.fillRect(u,y+rand()*156,rand()*2,rand()*99)
        }
      }
    }
  })
}

export function createGallery(texture,actor){
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(43,16/9,.025,38)
  const back=0.15, artY=2.52, artWidth=4.64
  const artHeight=artWidth*9/16
  const staticParts=new Map()
  function material(color,metalness=0,roughness=.64){
    return new T.MeshStandardMaterial({color,metalness,roughness})
  }
  const wall=material(0x274348)
  const panel=material(0x10282b)
  const walnut=material(0x40241a)
  const darkGold=material(0x885021,.32,.42)
  const gold=material(0xe6ac4f,.34,.32)
  const ivory=material(0xffda8d,.18,.29)
  const luminous=new T.MeshBasicMaterial({color:0xffebaf})
  const shade=new T.MeshBasicMaterial({color:0x0e1014})
  function part(geometry,mat,x,y,z,rotationZ=0){
    geometry.rotateZ(rotationZ)
    geometry.translate(x,y,z)
    if(!staticParts.has(mat))staticParts.set(mat,[])
    staticParts.get(mat).push(geometry.index?geometry.toNonIndexed():geometry)
  }
  function block(mat,x,y,z,w,h,d){
    part(new T.BoxGeometry(w,h,d),mat,x,y,z)
  }
  function picture(parent,map,w,h,y,z){
    const face=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
    face.position.set(0,y,z)
    parent.add(face)
    return face
  }
  function frame(w,h,x,y,z,angle){
    const rotation=new T.Matrix4().makeRotationY(angle).setPosition(x,y,z)
    function attach(geometry,mat,dx,dy,dz){
      geometry.translate(dx,dy,dz).applyMatrix4(rotation)
      part(geometry,mat,0,0,0)
    }
    function trim(offset,thickness,depth,mat){
      for(const sign of [-1,1]){
        attach(new T.BoxGeometry(w+2*offset+thickness,thickness,depth),mat,0,sign*(h/2+offset),depth/2)
        attach(new T.BoxGeometry(thickness,h+2*offset-thickness,depth),mat,sign*(w/2+offset),0,depth/2)
      }
    }
    trim(.102,.211,.042,walnut)
    trim(.017,.042,.084,ivory)
    trim(.051,.031,.063,darkGold)
    trim(.097,.064,.085,gold)
    trim(.14,.029,.103,ivory)
    trim(.178,.051,.08,darkGold)
    trim(.21,.019,.091,gold)
    for(const sign of [-1,1]){
      const bead=new T.OctahedronGeometry(.028)
      for(let i=0;i<=Math.floor(w/.095);i++){
        attach(bead.clone(),ivory,(i/Math.floor(w/.095)-.5)*w,sign*(h/2+.097),.086)
      }
      for(let i=0;i<=Math.floor(h/.095);i++){
        attach(bead.clone(),ivory,sign*(w/2+.097),(i/Math.floor(h/.095)-.5)*h,.086)
      }
    }
    const yLamp=h/2+.44
    for(const side of [-1,1])attach(new T.BoxGeometry(.04,.12,.47),darkGold,side*w*.14,yLamp+.05,.135)
    attach(new T.CylinderGeometry(.065,.065,w*.52,18).rotateZ(Math.PI/2),gold,0,yLamp,.38)
    attach(new T.BoxGeometry(w*.48,.038,.08),luminous,0,yLamp-.049,.414)
  }

  block(wall,0,2.72,-.115,8.6,5.45,.2)
  block(panel,0,5.5,5.8,8.6,.14,12)
  for(const side of [-1,1]){
    block(wall,side*4.23,2.75,5.8,.16,5.5,12)
    block(panel,side*4.14,.54,5.8,.13,1.08,12)
    for(let i=0;i<10;i++){
      block(walnut,side*4.04,.54,i*1.2,.09,.89,.065)
    }
    for(const [height,width,mat] of [[.14,.22,walnut],[.27,.024,gold],[1.02,.1,walnut],[1.09,.034,gold],[4.93,.035,gold],[5.16,.24,panel],[5.3,.065,darkGold]]){
      block(mat,side*4.04,height,5.8,.19,width,12)
    }
    for(const z of [.25,4.28,8.33]){
      block(panel,side*4.02,2.7,z,.28,5.4,.29)
      for(const y of [.3,1.1,4.75,5.08])block(darkGold,side*4.01,y,z,.36,.085,.37)
    }
    for(let i=0;i<2;i++){
      const z=2.18+i*4.07
      const face=picture(scene,study(side===1?3-i:i),1.76,2.2,2.62,z)
      face.position.x=side*4.007
      face.rotation.y=-side*Math.PI/2
      frame(1.76,2.2,side*4.015,2.62,z,face.rotation.y)
    }
    for(const x of [2.98,3.79])block(darkGold,x*side,2.73,.015,.03,4.27,.045)
    for(const y of [.6,4.86])block(darkGold,side*3.385,y,.015,.82,.03,.045)
  }
  block(panel,0,.42,.016,8.3,.84,.095)
  block(gold,0,.86,.09,8.28,.037,.061)
  block(walnut,0,.124,.08,8.3,.248,.139)
  block(gold,0,4.87,.02,5.58,.034,.068)
  block(shade,0,artY-.06,.036,artWidth+.5,artHeight+.51,.085)
  picture(scene,texture,artWidth,artHeight,artY,back)
  // Match the paint along the viewing ray. Foreshortened limbs dissolve
  // into the correct part of the canvas before intersecting its plane.
  const crossing={value:0}
  const canvasRect={value:new T.Vector4(artWidth,artHeight,artY,back)}
  actor.traverse(part=>{
    if(!part.isMesh) return
    const mat=part.material
    mat.customProgramCacheKey=()=> 'runner-paint-v1'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{crossing,canvasRect,painting:{value:texture}})
      shader.vertexShader='varying vec3 brushPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        brushPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      `)
      shader.fragmentShader='varying vec3 brushPoint; uniform sampler2D painting; uniform float crossing; uniform vec4 canvasRect;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>',`
          if(crossing>0.){
            vec3 ray=brushPoint-cameraPosition;
            vec2 xy=cameraPosition.xy+ray.xy*((canvasRect.w-cameraPosition.z)/ray.z);
            vec2 uvPaint=(xy-vec2(0.,canvasRect.z))/canvasRect.xy+.5;
            float stroke=sin(xy.y*104.+sin(xy.x*17.)*4.)*.045;
            float nearPaint=1.-smoothstep(.15,1.3,brushPoint.z+stroke);
            float mixPaint=smoothstep(0.,1.,crossing*(1.+nearPaint*.85));
            vec3 pigment=texture2D(painting,uvPaint).rgb;
            pigment+=vec3(.46,.21,.04)*4.*mixPaint*(1.-mixPaint)*(.75+stroke*5.);
            outgoingLight=mix(outgoingLight,pigment,mixPaint);
          }
          #include <opaque_fragment>
        `)
    }
  })
  frame(artWidth,artHeight,0,artY,back-.013,0)
  for(const [mat,parts] of staticParts){
    const geo=mergeGeometries(parts)
    scene.add(new T.Mesh(geo,mat))
    for(const part of parts)part.dispose()
  }
  staticParts.clear()
  scene.add(new T.HemisphereLight(0xffedd0,0x797b85,1.18))
  const key=new T.DirectionalLight(0xffdb9b,1.8)
  key.position.set(2,4,4)
  scene.add(key)
  const glow=new T.PointLight(0xffcb66,13,5)
  glow.position.set(0,4.18,.84)
  scene.add(glow)
  const bounce=new T.PointLight(0x5697ff,9,7)
  bounce.position.set(0,2.5,-.74)
  scene.add(bounce)
  for(const side of [-1,1]){
    const lamp=new T.PointLight(0xffca70,11,5)
    lamp.position.set(side*3.26,4,2.2)
    scene.add(lamp)
  }

  const wood=parquet()
  wood.wrapS=wood.wrapT=T.RepeatWrapping
  const feet=new T.Vector3()
  const floor=new T.Mesh(new T.PlaneGeometry(8.45,12).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{wood:{value:wood},art:{value:texture},feet:{value:feet}},
    vertexShader:`
      varying vec3 wp;
      void main(){
        wp=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`
      varying vec3 wp;
      uniform sampler2D wood,art;
      uniform vec3 feet;
      void main(){
        vec3 grain=texture2D(wood,wp.xz*.21).rgb;
        vec3 ray=wp-cameraPosition;
        ray.y=-ray.y;
        vec3 hit=wp+ray*((.15-wp.z)/min(-.001,ray.z));
        vec2 uv=(hit.xy-vec2(0.,2.52))/vec2(4.64,2.61)+.5;
        uv.y+=(grain.r-.2)*.16;
        vec2 edge=smoothstep(vec2(.36),vec2(.53),abs(uv-.5));
        vec3 c=grain*(.48+.52*exp(-.13*dot(wp.xz,wp.xz)));
        c+=texture2D(art,uv).rgb*.22*(1.-edge.x)*(1.-edge.y);
        float line=abs(abs(wp.x)-2.25);
        c+=vec3(.43,.21,.048)*(1.-smoothstep(.004,.016,min(line,abs(line-.052))));
        vec2 d=(wp.xz-feet.xz)*vec2(1.,.62);
        c*=1.-(.62*exp(-dot(d,d)*8.)+.32*exp(-dot(d,d)*77.))*exp(-feet.y);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }))
  floor.position.z=5.95
  scene.add(floor,actor)
  const rand=seeded('dust'),points=[]
  for(let i=0;i<350;i++)points.push(rand()*7-3.5,rand()*5,.4+rand()*7)
  const dust=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3)),
    new T.PointsMaterial({color:0xffe5a4,size:.011,transparent:true,opacity:.4,depthWrite:false,blending:T.AdditiveBlending}))
  scene.add(dust)
  const table=photoTable(scene,camera)
  function update(time,progress,aspect){
    const p=T.MathUtils.clamp(progress,0,1)
    const motion=entranceMotion(p)
    crossing.value=ease(p,.689,.797)
    actor.visible=p<.797
    const narrow=ease(1/aspect,.65,1.8)
    const push=ease(p,.105,1), lift=ease(p,.64,.94)
    // A shallow curve straightens as the runner lines up with the canvas.
    const lane=.92*(1-.68*narrow)
    const remaining=Math.max(0,1-motion.distance/4.55)
    actor.position.set(-lane*remaining**1.45,motion.height,4.7-motion.distance)
    actor.rotation.y=-Math.atan(lane*1.45/4.55*remaining**.45)*ease(p,0,.18)
    actor.userData.animate(time,motion)
    feet.copy(actor.position)
    dust.material.opacity=.4*(1-ease(p,.74,.94))
    dust.position.set(.17*Math.sin(time*.21),.16*Math.sin(time*.28),0)
    camera.aspect=aspect
    camera.fov=41+19*narrow+4*Math.sin(push*Math.PI)
    camera.updateProjectionMatrix()
    const end=back+artHeight*.487/Math.tan(camera.fov*Math.PI/360)/Math.max(1,aspect*9/16)
    const sway=Math.sin(push*Math.PI)
    camera.position.set((.18+.075*Math.sin(time*.46))*(1-push)-1.28*sway*(1-narrow),
      1.25-.28*sway+1.27*lift-.046*ease(p,.01,.115)*(1-ease(p,.115,.32)),9.1+(end-9.1)*push)
    camera.lookAt(-.21*sway,1.73-.24*sway+.79*lift,back)
    table.update(time,p,aspect)
  }
  update(0,0,16/9)
  return {scene,camera,update,table}
}

