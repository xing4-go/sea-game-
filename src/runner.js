import * as T from 'three'
import { addPart, oval, strut, latheY, bakeTiered } from './craft.js'

function joint(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}

// The run starts at rest, then carries its takeoff velocity into the air.
// Phase is local to the click, so waiting in the gallery never changes feet.
export function entranceMotion(progress) {
  const u = Math.max(0, (progress - .055) / .605)
  const drive = Math.min(1, u)
  const flight = Math.max(0, u - 1)
  const distance = 3.12 * (drive * drive + 2 * flight)
  const cycles = .17 + 1.3 * drive + 2.2 * drive * drive
  const stride = 6.24 * drive / (1.3 + 4.4 * drive)
  const a = flight / .30
  const arc = Math.min(1.5, a < .1 ? a*a*(20-100*a) : a)
  const ease = T.MathUtils.smoothstep
  return {
    distance, cycles, stride, speed: drive,
    run: ease(drive, 0, .24),
    load: ease(progress, 0, .065) * (1 - ease(progress, .065, .17)),
    crouch: ease(progress, .575, .638) * (1 - ease(progress, .638, .66)),
    air: ease(progress, .66, .734),
    glide: ease(progress, .73, .803),
    height: 1.84 * arc * (2 - arc)
  }
}

export function createRunner(){
  const actor=new T.Group(),hips=joint(actor),coat=joint(hips),head=joint(coat,0,.56,-.02)
  const navy=0x14273e,gold=0xf2b246,teal=0x166b70,red=0xd44026,skin=0xd89062,brown=0x422530
  addPart(coat,latheY([[-.04,0],[-.04,.215],[.04,.205],[.14,.178],[.26,.194],[.37,.208],[.43,.145],[.46,.105],[.46,0]]),teal).scale.set(1.06,1,.78)
  oval(hips,navy,0,.01,0,.19,.112,.13)
  oval(head,skin,0,.01,-.02,.122,.14,.13,'skin')
  oval(head,brown,0,-.068,-.088,.104,.088,.085)
  oval(head,skin,0,.008,-.148,.023,.025,.031,'skin')
  oval(head,brown,0,0,.049,.129,.129,.119)
  oval(head,0xfa8825,0,.112,0,.138,.105,.145)
  oval(head,gold,0,.08,.02,.198,.015,.224).rotation.x=-.18
  addPart(head,latheY([[.079,.137],[.107,.141],[.118,.14]]),navy).scale.z=1.05
  addPart(head,latheY([[.113,.142],[.12,.141]]),gold).scale.z=1.05
  oval(head,0xffedd2,0,.215,0,.028,.028,.028)
  oval(coat,red,0,.445,0,.172,.051,.156)
  addPart(coat,latheY([[.082,.201],[.119,.19],[.137,.185]]),brown).scale.set(1.065,1,.8)
  addPart(coat,latheY([[-.029,.217],[-.018,.216]]),gold).scale.set(1.06,1,.78)
  for(let i=0;i<4;i++)oval(coat,gold,0,.165+i*.067,-.14-i*.006,.014,.014,.011)
  // A storm flap with a brass compass on the back.
  oval(coat,0x15545a,0,.325,.094,.194,.101,.084)
  oval(coat,0x248580,0,.341,.095,.192,.092,.086)
  oval(coat,gold,0,.333,.18,.067,.067,.012)
  oval(coat,navy,0,.333,.187,.057,.057,.009)
  for(let i=0;i<4;i++){
    oval(coat,i%2?0xed932a:0xffedd2,0,.333,.196,i%2?.006:.011,i%2?.043:.06,.003).rotation.z=i*Math.PI/4
  }
  oval(coat,gold,0,.333,.199,.013,.013,.006)
  const scarf=joint(coat,-.109,.437,.109),tip=joint(scarf,0,0,.197)
  oval(scarf,red,0,0,0,.06,.054,.049)
  oval(scarf,0xe6492d,0,0,.103,.055,.018,.128)
  oval(tip,red,0,0,.08,.05,.014,.113)
  strut(tip,gold,[-.042,.001,.144],[.042,.001,.144],.012,1,'enamel')
  const limbs=[-1,1].map(s=>{
    oval(head,navy,s*.044,.026,-.142,.009,.014,.008)
    oval(head,skin,s*.119,-.006,-.013,.022,.037,.026,'skin')
    strut(coat,0xbc6e2b,[s*.137,.124,.099],[s*.155,.379,.114],.021,1,'enamel')
    oval(coat,gold,s*.147,.235,.123,.024,.026,.009)
    const thigh=joint(hips,.096*s),shin=joint(thigh,0,-.38),boot=joint(shin,0,-.37)
    const arm=joint(coat,s*.218,.355),elbow=joint(arm,0,-.285)
    oval(thigh,navy,0,-.17,0,.1,.25,.11)
    strut(shin,navy,[0,0,0],[0,-.37,0],.079,.76,'enamel')
    strut(shin,brown,[0,-.205,0],[0,-.38,0],.079,.86,'enamel')
    strut(shin,0xa95d31,[0,-.195,0],[0,-.222,0],.083,1,'enamel')
    oval(boot,brown,0,-.039,-.046,.082,.058,.149)
    oval(boot,0x211922,0,-.081,-.046,.083,.016,.15)
    oval(arm,teal,0,-.105,0,.077,.198,.085)
    strut(elbow,teal,[0,.01,0],[0,-.24,0],.067,.8,'enamel')
    oval(elbow,teal,0,0,0,.068,.067,.069)
    strut(elbow,gold,[0,-.181,0],[0,-.22,0],.064,.98,'enamel')
    oval(elbow,brown,0,-.274,0,.052,.08,.055)
    oval(elbow,brown,-s*.026,-.26,-.038,.027,.042,.028)
    return {s,thigh,shin,boot,arm,elbow}
  })
  actor.userData.animate=(t,motion)=>{
    const {cycles,stride,run,speed,load,crouch,air,glide}=motion
    const {sin,cos,PI}=Math
    const {lerp,smoothstep}=T.MathUtils
    const phase=cycles*2*PI, swing=sin(phase)*run
    const breath=.009*sin(t*2.7)*(1-run)
    // Lowest pelvis at mid-stance, followed by a small suspension phase.
    const bounce=(1-cos(phase*2))*.5
    const drop=.068*load+.112*crouch
    hips.position.y=lerp(.846-.003*(1+sin(t*2.7)),.772-.032*speed+.052*bounce,run)-drop
    hips.position.y=lerp(hips.position.y,.847,air)
    hips.position.x=.028*cos(phase)*run*(1-air)
    for(const {s,thigh,shin,boot,arm,elbow} of limbs){
      // A planted ankle travels backward at ground speed. The recovery curve
      // matches that velocity at both ends, with heel lift before knee drive.
      const f=(cycles+(s>0?0:.5)+.5)%1-.5
      const support=.25-.055*speed
      const travel=1-2*support
      const q=T.MathUtils.clamp(((f+1)%1-support)/travel,0,1)
      const lift=sin(PI*q)**2
      const forward=Math.abs(f)<=support ? -f : -support-travel*q+smoothstep(q,0,1)
      const ankle=forward*stride*run
      const down=hips.position.y-.097-lift*(.115+.17*speed)*run*(1.4-.8*q)
      const reach=T.MathUtils.clamp(Math.hypot(ankle,down),.05,.74998)
      const knee=Math.acos((reach*reach-.38**2-.37**2)/(2*.38*.37))
      const flex=Math.atan2(ankle,down)+Math.atan2(.37*sin(knee),.38+.37*cos(knee))
      thigh.rotation.x=lerp(flex,s>0?1.46-.44*glide:-.42+.24*glide,air)
      shin.rotation.x=lerp(-knee,s>0?-1.1+.21*glide:-.89-.25*glide,air)
      boot.rotation.x=-thigh.rotation.x-shin.rotation.x+lerp(-.66*lift*run,-.52,air)
      arm.rotation.z=s*(.14+.12*air+.035*speed)
      arm.rotation.x=lerp(-.13+s*swing*(.34+.54*speed)-.48*crouch-.25*load,s>0?-.79+.36*glide:2.18+.31*glide,air)
      elbow.rotation.x=.26+.36*run+.58*speed-.66*air
    }
    coat.rotation.set(breath-.13*load-.19*run-.17*crouch-.32*air,
      -.19*swing*(1-air),.045*swing*(1-air))
    head.rotation.x=-.74*coat.rotation.x-.09*crouch
    head.rotation.y=-coat.rotation.y*.78+.048*sin(t*2)*(1-run)
    scarf.rotation.set(1.27-.35*run-.37*speed-.36*air+.09*sin(phase-.8)*run+.055*sin(t*4),
      -.53+.1*sin(t*6),.28)
    tip.rotation.set(.17*sin(phase-1.1)-.24+.1*sin(t*8),.13*cos(t*6),.38*sin(t*5))
  }
  const groups=[]
  actor.traverse(o=>{if(o.isGroup)groups.push(o)})
  groups.forEach(g=>bakeTiered(g))
  actor.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true})
  actor.userData.animate(0,entranceMotion(0))
  return actor
}
