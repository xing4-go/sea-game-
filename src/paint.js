import { bankMap, bankDistance, bankGLSL, tidalHeight } from './estuary.js'
import { biomes } from './biomes.js'
import * as T from 'three'
const rand=Math.random, tau=Math.PI*2
function surface(w,h){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 return canvas.getContext('2d')
}
function dab(c,x,y,a,l,b,color){
 c.save()
 c.translate(x,y);c.rotate(a)
 c.fillStyle=color
 c.beginPath();c.ellipse(0,0,l,b,0,0,tau);c.fill()
 c.fillStyle='#fff3b94d'
 c.fillRect(-l*.8,-b*.55,l*1.43,b*.32)
 c.restore()
}
// A stroke crossing an edge has to reuse its exact shape on the opposite side.
function tileDab(c,x,y,a,l,b,color){
 const {width,height}=c.canvas
 const dx=x<l?width:x>width-l?-width:0
 const dy=y<l?height:y>height-l?-height:0
 dab(c,x,y,a,l,b,color)
 if(dx)dab(c,x+dx,y,a,l,b,color)
 if(dy)dab(c,x,y+dy,a,l,b,color)
 if(dx&&dy)dab(c,x+dx,y+dy,a,l,b,color)
}
// Painted canvas coordinates (top down), radius in pixels, radians per second.
// Keep the brush field and the shader anchored to exactly the same seven eyes.
const skyWidth=6144,skyHeight=1400
export const skyVortices=[
 [2740,1140,135,.056],[3000,1170,65,-.081],[3550,1000,115,.049],
 [4100,1160,160,-.041],[1050,1100,130,.052],[1960,1020,180,.037],[5100,1150,140,-.046]
]
export function panorama(){
 const w=skyWidth,h=skyHeight,clouds=surface(w,h)
 const c=clouds
 const g=c.createLinearGradient(0,200,0,h)
 ;['#081033','#112c73','#2759a3','#66b6c4'].forEach((v,i)=>g.addColorStop(i/3,v))
 c.fillStyle=g;c.fillRect(0,0,w,h)
 const centers=skyVortices
 function pigment(b){
  return Math.sin(b*.075)*.2+.32*Math.sin(b*.022)+.3*Math.sin(b*.14)
 }
 function flow(x,y){
 const longitude=tau*x/w
 const slow=Math.sin(longitude*9+y*.007),fast=Math.cos(longitude*16-y*.004)
 let a=.22*slow+.23*fast
 let light=pigment(y+36*slow-15*fast)
 for(const [u,v,s] of centers){
 const dx=x-u,dy=y-v,d=Math.hypot(dx,dy)
 if(d>s*2.2)continue
 const k=1-T.MathUtils.smoothstep(d/s,.94,2.2)
 // Blend unoriented brush axes and brightness, never the unrelated
 // radial and panorama coordinates (interpolating those creates rings).
 const tangent=Math.atan2(dy,dx)+Math.PI*.5+.16
 a=.5*Math.atan2((1-k)*Math.sin(2*a)+k*Math.sin(2*tangent),
                 (1-k)*Math.cos(2*a)+k*Math.cos(2*tangent))
 light=T.MathUtils.lerp(light,pigment(d+dy*14/Math.max(1,d)),k)
 }
 return [a,light]
 }
 for(let i=0;i<204000;i++){
 let x=rand()*w,y=rand()*h
 const [a,b]=flow(x,y)
 const light=b+rand()*.62
 c.globalAlpha=.35+rand()*.55
 const length=5+rand()*17,thickness=.7+rand()*2.9
 const color='hsl('+(219-light*24+rand()*9)+',66%,'+(17+y/h*18+light*26)+'%)'
 dab(c,x,y,a,length,thickness,color)
 if(x<length||x>w-length)dab(c,x+(x<w/2?w:-w),y,a,length,thickness,color)
 }
 c.globalAlpha=1
 for(const [x,y,s] of centers){
 for(let j=0;j<560;j++){
 const t=rand()*14,r=(t/13)*s*1.3+rand()*18
 c.globalAlpha=1-T.MathUtils.smoothstep(r/s,.86,1.54)
 dab(c,x+r*Math.cos(t),y+r*Math.sin(t),t+1.49,3+rand()*12,rand()*2+.4,rand()<.55?'#96d8df99':'#f4efbf77')
 }
 }
 // Hairline impasto following the spiral arms, above the broad underpainting.
 const palette=['#fff6bf','#8ed7ed','#345db5','#173177','#95bfe4','#67b7e4']
 for(const [x,y,r] of centers){
  for(let lane=0;lane<64;lane++){
   const phase=lane*.098
   for(let k=0;k<111;k++){
    const a=k*.073+phase
   const rad=(.09+.012*k+.046*Math.sin(2*a+x)+.017*Math.cos(3*a+y))*r+rand()*3
    const width=.48+rand()*.94
    // Let individual arms unravel into the surrounding brush field.
    // A shared cutoff at one radius reads as the edge of a spinning disc.
    const px=x+rad*Math.cos(a),py=y+rad*Math.sin(a)
    const outer=T.MathUtils.smoothstep(rad/r,.65,1.38+.13*Math.sin(phase*3+x))
    let angle=a+1.41
    if(outer>0){
     const [wind]=flow(px,py)
     const difference=wind-angle
     angle+=outer*.5*Math.atan2(Math.sin(2*difference),Math.cos(2*difference))
    }
    c.globalAlpha=(.23+.56*rand())*(1-outer)
    dab(c,px,py,angle,2+rand()*5+outer*4,width,palette[(Math.floor(lane/3)+Math.floor(rand()*2))%6])
   }
  }
 }
 c.globalAlpha=1
 // A seamless strip in streamline coordinates. Its curvature and width
 // are reconstructed by the flow, independently of the stars above it.
 const ribbon=surface(704,144)
 for(let j=0;j<98;j++){
  for(let i=0;i<88;i++){
   const x=i*8+rand()*6,y=25+j*.96+1.8*Math.sin(tau*x/176+j*.11)
   ribbon.globalAlpha=.22+rand()*.45
   tileDab(ribbon,x,y,.06*Math.cos(tau*x/176+j*.11),3+rand()*6,.35+rand()*.69,palette[Math.floor((j+rand()*6)/7)%6])
  }
 }
 const stars=surface(w,h)
 function star(x,y,s){
 const c=stars
 const halo=c.createRadialGradient(x,y,0,x,y,s*3)
 halo.addColorStop(0,'#fff498');halo.addColorStop(.4,'#ffd25985');halo.addColorStop(1,'#ffd56800')
 c.fillStyle=halo;c.fillRect(x-3*s,y-3*s,s*6,s*6)
 for(let i=0;i<s*10;i++){
 const a=rand()*tau,r=s*(.75+rand()*1.6)
 dab(c,x+r*Math.cos(a),y+r*Math.sin(a),a+1.6,rand()*s*.28+1,rand()*2+.3,rand()<.6?'#ffe98791':'#fffbda85')
 }
 c.fillStyle='#fff2a2';c.beginPath();c.arc(x,y,s,0,tau);c.fill()
 for(let i=0;i<s*6;i++){
 const a=rand()*tau,r=rand()*s
 dab(c,x+r*Math.cos(a),y+r*Math.sin(a),a+1.6,rand()*s*.22,rand()*2,rand()<.6?'#fffbd4':'#ffd44c')
 }
 }
 for(let i=0;i<1200;i++){
  const x=2+rand()*(w-4),y=rand()*h
  dab(stars,x,y,0,rand()*2,rand()*1.6,'#fff9cd')
 }
 for(let i=0;i<65;i++)star(48+rand()*(w-96),500+rand()*820,3+rand()*11)
 star(3360,1130,43);
 for(let j=0;j<15;j++){
  for(let i=0;i<70;i++){
   const a=i*.09+.04*rand(),r=45+j*2.7+rand()*2
   dab(stars,3360+r*Math.cos(a),1130+r*Math.sin(a),a+1.56,2+rand()*4,.45+rand()*.86,j%3?'#ffdc6aaf':'#ffffc4cf')
  }
 }
 star(2640,1094,13);star(3160,1050,12);star(2960,920,17);star(2870,1015,14);star(3075,1210,10);star(2550,1215,19)
 const map=new T.CanvasTexture(clouds.canvas)
 const lights=new T.CanvasTexture(stars.canvas)
 const stream=new T.CanvasTexture(ribbon.canvas)
 stream.premultiplyAlpha=lights.premultiplyAlpha=true
 stream.wrapS=map.wrapS=lights.wrapS=T.RepeatWrapping
 return {map,lights,stream}
}
export function brush(){
 const c=surface(512,512)
 c.fillStyle='#414141';c.fillRect(0,0,512,512)
 for(let i=0;i<4200;i++){
 let x=rand()*512,y=rand()*512
 const level=rand()*92
 tileDab(c,x,y,.08*Math.sin(tau*(3*x+2*y)/512),rand()*30+4,rand()*3+.3,'hsl(0,0%,'+level+'%)')
 }
 const map=new T.CanvasTexture(c.canvas)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.anisotropy=8
 return map
}
// The hull and camera sample the same wave field as the vertex shader.
// Phase modulation bends crests and splits the stronger sets into short packets.
const waves=[
 [.39,.13,.46,-1.49,0],[.26,-.42,.28,-1.72,2.6],[.17,.55,.63,-2.26,1.2],
 [.13,-.8,-.19,2.54,3.7],[.084,.25,1.24,-3.16,5.4],[.058,-1.47,.81,-3.74,2.1],
 [.036,1.43,1.54,4.21,.3],[.027,-.86,2.33,-4.68,4.2]
]
export function wave(x,z,t,s){
 const u=x+1.26*Math.sin(.22*z-.43*t+.09*x)
 const v=z+1.65*Math.cos(.18*x+.37*t-.07*z)
 let sum=0
 for(const [a,kx,kz,f,phase] of waves)sum+=a*Math.sin(u*kx+v*kz+f*t+phase)
 const base=s*sum*(.91+.24*Math.sin(.17*x-.12*z+.52*t))
 return s===biomes[2].swell ? tidalHeight(bankDistance(x,z),x,z,t,base) : base
}
// Accumulate height and both analytic derivatives together. Interpolating
// these slopes avoids one constant specular normal per projected triangle.
const glslWaves=waves.map(([a,x,z,w,p])=>
 'addWave(field,u,vec2('+x+','+z+'),'+a+','+w+'*time+'+p.toFixed(3)+');').join('\n')
export const surfaceWaveGLSL=`
 ${bankGLSL}
 float surfaceHeight(vec2 pos,float t,float magnitude){
   vec2 u=pos+vec2(1.26*sin(.22*pos.y-.43*t+.09*pos.x),1.65*cos(.18*pos.x+.37*t-.07*pos.y));
   float h=${waves.map(([a,x,z,f,p])=>a+'*sin(dot(u,vec2('+x+','+z+'))+t*'+f+'+'+p.toFixed(3)+')').join('+')};
   float base=h*magnitude*(.91+.24*sin(.17*pos.x-.12*pos.y+.52*t));
   return magnitude==${biomes[2].swell} ? tidalHeight(bankDistance(pos),pos,t,base) : base;
 }`

// Both sides of the horizon use the same direction-space atmospheric field.
const atmosphere=`
 uniform float chapter;
 uniform sampler2D horizonInk;
 vec3 mist(vec3 ray){
  vec2 d=ray.xz/max(length(ray.xz),.001);
  float wisps=sin(dot(d,vec2(19.,11.))+ray.y*39.+time*.07)+.56*cos(dot(d,vec2(-7.,37.))-ray.y*24.-time*.13);
  // Project the same curved strokes on the sky and on the last rows of
  // ocean. Integer angular repeats and wrapped gradients keep north seamless.
  float azimuth=atan(d.x,-d.y)/6.283185;
  float ripple=sin(dot(d,vec2(52.,-12.))+ray.y*94.+time*.47);
  float h=ray.y+.009*wisps+.002*ripple;
  vec2 uv=vec2(azimuth*7.+time*.003,h*1.38);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x/7.+.5)*7.;
  dy.x-=floor(dy.x/7.+.5)*7.;
  float streak=textureGrad(horizonInk,uv,dx,dy).r;
  float fine=textureGrad(horizonInk,uv*vec2(3.,2.54)-vec2(time*.009,0.),dx*vec2(3.,2.54),dy*vec2(3.,2.54)).r;
  float grain=.45*(streak-.38)+.25*(fine-.38);
  float skySide=smoothstep(-.044,.034,h);
  vec3 color=mix(vec3(.105,.28,.47),vec3(.34,.58,.77),skySide);
  if(chapter==1.)color=mix(vec3(.065,.28,.32),vec3(.44,.74,.68),skySide);
  if(chapter==2.)color=mix(vec3(.31,.128,.084),vec3(.74,.384,.275),skySide);
  if(chapter==3.)color=mix(vec3(.13,.27,.5),vec3(.48,.62,.79),skySide);
  if(chapter==4.)color=mix(vec3(.035,.048,.105),vec3(.115,.125,.21),skySide);
  float highlights=exp(-abs(h)*32.)*smoothstep(.52,.95,fine+.12*wisps);
  return color*(.96+.086*wisps+grain+.25*highlights);
 }
`
export function ocean(scene){
 const slam={value:0},swell={value:1},wet={value:0},hull={value:new T.Vector4()},speed={value:0}

 const chapter={value:0},time={value:0},tint={value:new T.Vector3(1,1,1)},haze={value:new T.Color()}
 const ink={value:brush()}
 const {map,lights,stream}=panorama()
 const eyes=skyVortices.map(([x,y,r,speed])=>new T.Vector4(x,skyHeight-y,r,speed))
 const sky=new T.Mesh(new T.SphereGeometry(390,80,48),new T.ShaderMaterial({
 side:T.BackSide,transparent:true,depthWrite:false,uniforms:{art:{value:map},stars:{value:lights},stream:{value:stream},eyes:{value:eyes},time,tint,wet,chapter,horizonInk:ink},
 vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 p;uniform sampler2D art,stars,stream;uniform vec4 eyes[${skyVortices.length}];uniform float wet;uniform float time;uniform vec3 tint;
 ${atmosphere}
 const vec2 canvasSize=vec2(${skyWidth}.,${skyHeight}.);
 // Backward flow in paint pixels. Each transverse shear has unit
 // determinant: displacement is perpendicular to its wave vector.
 // Integer azimuthal harmonics join across the panorama seam.
 vec2 shearWave(vec2 q,vec2 k,float amplitude,float frequency){
  return q+normalize(vec2(-k.y,k.x))*amplitude*sin(dot(q,k)-frequency*time);
 }
 vec2 cloudFlow(vec2 q){
  float k=6.28318530718/canvasSize.x;
  q=shearWave(q,vec2(9.*k,.006),12.,.135);
  q=shearWave(q,vec2(15.*k,-.014),6.4,.207);
  q=shearWave(q,vec2(33.*k,.028),2.7,.36);
  return shearWave(q,vec2(61.*k,-.052),.92,.57);
 }
 // Tangential stretch and normal compression in a travelling wave.
 // x' = f(x), y' = y/f'(x) conserves local area. The maximum strain
 // stays below one, so the inverse map never folds the paint over itself.
 vec2 strain(vec2 q,float k,float phase,float strength){
  float a=q.x*k-phase;
  return vec2(q.x+strength*sin(a)/k,q.y/(1.+strength*cos(a)));
 }
 vec4 cloudRibbon(vec2 pixel){
  float x=pixel.x-2420.;
  float center=153.+86.*sin(.006*(x+60.)+.245);
  vec2 q=vec2(x,pixel.y-center);
  q.y-=8.*sin(.021*x-.29*time)+3.2*sin(.053*x-.53*time+.7);
  q=strain(q,.025,.33*time,.19);
  q.x-=16.*time+5.*sin(q.y*.044+.19*time);
  q.y+=2.1*sin(q.x*.076-.21*time);
  vec4 band=texture2D(stream,vec2(q.x/704.,.5+q.y/144.));
  float fade=smoothstep(0.,154.,x)*(1.-smoothstep(512.,684.,x));
  return band*fade*(1.-smoothstep(42.,55.,abs(q.y)));
 }
 vec3 paintAt(vec2 uv,vec2 dx,vec2 dy){
  vec3 base=textureGrad(art,uv,dx,dy).rgb;
  return base+.18*(base-textureGrad(art,uv+vec2(.00018,.001),dx,dy).rgb);
 }
 mat2 spinAt(float angle){
  float c=cos(angle),s=sin(angle);
  return mat2(c,s,-s,c);
 }
 // Two overlapping backtraces let outer clouds follow an eddy without
 // accumulating an ever-growing rotation gradient. Each resets at zero weight.
 vec3 entrain(vec2 origin,vec2 offset,float rate,float phase,vec2 dx,vec2 dy){
  mat2 spin=spinAt(rate*(phase-.5)*9.);
  return paintAt((origin+spin*offset)/canvasSize,spin*dx/canvasSize,spin*dy/canvasSize);
 }
 void main(){
 vec3 d=normalize(p);
 vec2 uv=vec2(.5+atan(d.x,-d.z)/6.283185,.009+asin(clamp(d.y,-1.,1.))*.698);
 // atan wraps by a full turn. Preserve the local mip footprint across its cut.
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 dx.x-=floor(dx.x+.5);
 dy.x-=floor(dy.x+.5);
 vec2 pixel=uv*canvasSize;
 vec2 wind=cloudFlow(pixel);
 vec2 cloudUV=wind/canvasSize;
 vec2 bend=cloudUV-uv;
 vec2 gx=(dx+dFdx(bend))*canvasSize,gy=(dy+dFdy(bend))*canvasSize;
 vec3 color=paintAt(cloudUV,gx/canvasSize,gy/canvasSize);
 vec2 ribbonFlow=wind-pixel;
 for(int i=0;i<${skyVortices.length};i++){
  vec4 eye=eyes[i];
  vec2 delta=pixel-eye.xy;
  float r2=dot(delta,delta)/(eye.z*eye.z);
  if(r2<4.84){
   float r=sqrt(r2);
   float coupling=1.-smoothstep(.55,2.2,r);
   float phase=time*eye.w+eye.x*.013;
   // The core is pinned. Both paint layers sample the same wind, strain
   // and small-scale eddies throughout the handover to the free stream.
   vec2 q=(delta+(wind-pixel)*smoothstep(.12,1.27,r))/eye.z;
   q.x+=.069*sin(2.8*q.y)*sin(2.1*phase)*coupling;
   q.y+=.044*sin(4.6*q.x)*cos(3.7*phase)*coupling;
   float stretch=exp(.083*sin(2.9*phase)*coupling);
   q*=vec2(stretch,1./stretch);
   q=spinAt(.082*sin(.21*time+dot(q,q)*4.)*coupling)*q;
   vec2 offset=q*eye.z;
   float edge=length(q);
   float core=1.-smoothstep(.63,1.44,edge);
   float rim=1.-smoothstep(1.26,2.2,r);
   if(core<1.){
    float rate=eye.w*(1.-smoothstep(.72,2.16,edge))*smoothstep(18.,125.,pixel.y);
    float clock=fract(time/9.+eye.x*.001);
    float weight=.5-.5*cos(6.2831853*clock);
    vec3 a=entrain(eye.xy,offset,rate,clock,gx,gy);
    vec3 b=entrain(eye.xy,offset,rate,fract(clock+.5),gx,gy);
    color=mix(color,mix(b,a,weight),rim);
   }
   if(core>0.){
    mat2 spin=spinAt(time*eye.w);
    vec2 source=(eye.xy+spin*offset)/canvasSize;
    color=mix(color,paintAt(source,spin*gx/canvasSize,spin*gy/canvasSize),core);
   }
   ribbonFlow+=.32*coupling*(offset-delta);
  }
 }
 vec4 cloud=cloudRibbon(pixel+.38*ribbonFlow);
 color=color*(1.-cloud.a)+cloud.rgb;
 vec4 fixedLights=textureGrad(stars,uv,dx,dy);
 color=color*(1.-fixedLights.a)+fixedLights.rgb;
 if(chapter==1.)color=mix(color,color.gbr,.28);
 if(chapter==2.)color=mix(vec3(.14,.084,.24),vec3(.84,.46,.31),color.b*.64+color.r*.48)+.17*color;
 if(chapter==3.)color=mix(color,vec3(.51,.67,.85),.28);
 if(chapter==4.)color=color*vec3(.42,.41,.55);
 float altitude=max(d.y,0.);
 float layer=chapter==4.?.31:.046;
 float softness=exp(-altitude/layer);
 float cirrus=.07*sin(dot(d,vec3(22.,95.,14.))+time*.19);
 color=mix(color*tint,mist(d),clamp(softness+cirrus*softness*(1.-softness),0.,1.));
 color=mix(color,vec3(.027,.055,.15),smoothstep(.93,1.,d.y));
 gl_FragColor=vec4(color,1.-wet);
 }`}))
 sky.renderOrder=-2
 scene.add(sky)
 const plane=new T.PlaneGeometry(410,410,376,376)
 plane.rotateX(-Math.PI/2)
 const vertices=plane.attributes.position
 const concentrate=v=>v*(.25+.75*Math.abs(v)/205)
 for(let i=0;i<vertices.count;i++)vertices.setXYZ(i,concentrate(vertices.getX(i)),0,concentrate(vertices.getZ(i)))
 const sea=new T.Mesh(plane,new T.ShaderMaterial({side:T.DoubleSide,uniforms:{tidalAtlas:{value:bankMap},time,tint,swell,wet,hull,speed,slam,haze,chapter,ink,horizonInk:ink},
 vertexShader:`uniform float time,swell,chapter;varying vec3 p;varying vec2 slope; varying float bank;
 ${bankGLSL}
 void addWave(inout vec3 field,vec2 uv,vec2 k,float amplitude,float phase){
  float a=dot(uv,k)+phase;
  field+=amplitude*vec3(sin(a),k*cos(a));
 }
 void main(){
 p=position;
 p.xz+=cameraPosition.xz;
 float ax=.22*p.z-.43*time+.09*p.x;
 float az=.18*p.x+.37*time-.07*p.z;
 vec2 u=p.xz+vec2(1.26*sin(ax),1.65*cos(az));
 vec3 field=vec3(0.);
 ${glslWaves}
 float phase=.17*p.x-.12*p.z+.52*time;
 float scale=swell*(.91+.24*sin(phase));
 p.y=scale*field.x;
 vec2 grad=field.yz+field.y*1.26*cos(ax)*vec2(.09,.22)-field.z*1.65*sin(az)*vec2(.18,-.07);
 slope=scale*grad+field.x*swell*.24*cos(phase)*vec2(.17,-.12);
 bank=15.;
 if(chapter==2.){
   bank=bankDistance(p.xz);
   if(bank<14.){
     float base=p.y;
     p.y=tidalHeight(bank,p.xz,time,base);
     vec2 dx=vec2(.24,0.);
     slope=(vec2(tidalHeight(bankDistance(p.xz+dx),p.xz+dx,time,base+.24*slope.x),
                 tidalHeight(bankDistance(p.xz+dx.yx),p.xz+dx.yx,time,base+.24*slope.y))-p.y)/.24;
   }
 }
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 p;varying vec2 slope; varying float bank;uniform float time;uniform vec3 tint,haze;uniform sampler2D ink;uniform float wet,speed,swell,slam;uniform vec4 hull;
 ${atmosphere}
 void main(){
 vec3 ray=normalize(p-cameraPosition);
 vec2 uv=p.xz*.064;
 uv+=.123*vec2(sin(dot(uv,vec2(2.37,1.24))),cos(dot(uv,vec2(-1.02,1.73))));
 uv.y+=sin(uv.x*7.+time*.43+uv.y*4.)*.058+sin(uv.y*10.+time*.7)*.041;
 float n=texture2D(ink,uv+vec2(time*.014,time*.027)).r;
 float k=texture2D(ink,uv*vec2(.58,1.6)-vec2(.03,.013)*time).r;
 vec2 q=p.xz;
 float range=length(p-cameraPosition);
 float farWater=smoothstep(18.,92.,range);
 vec2 filteredSlope=slope*(1.-.62*farWater);
 vec3 normal=normalize(vec3(-filteredSlope.x,1.,-filteredSlope.y));
 float ridge=texture2D(ink,uv*vec2(1.73,2.8)+filteredSlope*.032+time*.018).r;
 float f=.61*n+.37*k+.35*p.y+.58*filteredSlope.y+.22*(ridge-.34);
 
 vec3 col=mix(vec3(.017,.065,.21),vec3(.065,.31,.62),smoothstep(.05,.69,f));
 col=mix(col,vec3(.35,.88,.93),smoothstep(.61,1.04,f));
 if(chapter==2.){
  col=mix(vec3(.129,.045,.036),vec3(.51,.22,.126),smoothstep(-.13,.9,f));
  col+=vec3(.105,.057,.028)*ridge;
  float lip=1.-smoothstep(.0,.75,abs(bank-.34-.23*sin(time*1.65+.42*q.y)));
  col*=mix(.62,1.,smoothstep(0.,4.,bank));
  col+=vec3(.51,.32,.15)*lip*smoothstep(.22,.67,ridge+.2*n);
 }
 if(chapter==4.)col*=vec3(.38,.45,.59);
 float crest=smoothstep(.34,.69,p.y+.24*n);
 col+=(chapter==2.?vec3(.31,.14,.08):vec3(.33,.54,.47))*crest*(.32+ridge);
 vec2 rel=q-hull.xy;
 float aft=dot(rel,hull.zw);
 float width=abs(dot(rel,vec2(hull.w,-hull.z)));
 float wake=exp(-abs(width-.83-.32*aft)*3.)*smoothstep(-1.8,.6,aft)*(1.-smoothstep(1.,10.,aft));
 col+=wake*(n+ridge)*mix(vec3(.12,.3,.34),vec3(1.,.78,.25),speed);
 float bowFoam=exp(-2.8*abs(width-.72-.44*(aft+1.45)))*smoothstep(-2.46,-1.38,aft)*(1.-smoothstep(-.95,3.2,aft));
 col=mix(col,vec3(.89,1.,1.),clamp(bowFoam*(.5+n+ridge)*(.48*speed+slam*2.9),0.,1.));
 vec3 moon=normalize(vec3(.29,.28,-.957));
 float separation=length(normalize(ray.xz)-normalize(moon.xz));
 float reflection=clamp(dot(reflect(ray,normal),moon),0.,1.);
 float glint=pow(reflection,mix(19.,10.,farWater));
 float path=exp(-separation*separation*38.);
 float shine=path*(.21+.34*n+.16*k)+glint*(.17+.34*ridge);
 shine*=chapter==2.?.66:chapter==4.?.46:1.;
 float warmth=smoothstep(.12,.91,shine);
 col=mix(col,vec3(.99,.74,.31),warmth*.93);
 col=mix(col,vec3(1.,.956,.735),smoothstep(.62,1.14,shine));
 float density=chapter==4.?.074:chapter==2.?.016:.011;
 float vapor=1.-exp(-pow(range*density,1.72));
 col=mix(col*tint,mist(ray),vapor);
 vec3 below=mix(vec3(.01,.18,.32),vec3(.33,.91,.88),clamp(f+.22,0.,1.));
 below=mix(below*tint,haze,smoothstep(8.,chapter==4.?15.:52.,range));
 gl_FragColor=vec4(mix(col,below,wet),1.);
 }`}))
 scene.add(sea)
 return (t,camera,zone,immersion,ship,velocity)=>{
 chapter.value=({harbour:0,kelp:1,roots:2,open:3,mist:4})[zone.coast]??0
 time.value=t;sky.position.copy(camera.position)
 sky.visible=immersion<1
 wet.value=immersion
 tint.value.set(...zone.tint)
 haze.value.setHex(zone.fog).convertLinearToSRGB()
 swell.value=zone.swell
 hull.value.set(ship.position.x,ship.position.z,Math.sin(ship.rotation.y),Math.cos(ship.rotation.y))
 slam.value=ship.userData.slam||0
 speed.value=Math.min(1,velocity/10)
 }
}
