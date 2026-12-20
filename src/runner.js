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
  const cycles = .25 + 1.85 * drive + 1.55 * drive * drive
  const stride = 6.24 * drive / (1.85 + 3.1 * drive)
  const a = flight / .30
  const arc = Math.min(1.5, a < .1 ? a*a*(20-100*a) : a)
  const ease = T.MathUtils.smoothstep
  return {
    progress, distance, cycles, stride, speed: drive,
    run: ease(drive, 0, .16),
    load: ease(progress, 0, .069) * (1 - ease(progress, .069, .185)),
    crouch: ease(progress, .575, .628) * (1 - ease(progress, .628, .66)),
    air: ease(progress, .66, .734),
    glide: ease(progress, .73, .803),
    height: 1.84 * arc * (2 - arc)
  }
}

// Anchor each foot at the centre of its stance. Inverting the cadence curve
// avoids sliding as the runner accelerates and the next step gets longer.
function footPlant(target, beat, side, lane) {
  const u=beat<=.5 ? 0 : (Math.sqrt(1.85**2 + 6.2*(beat-.25))-1.85)/3.1
  const distance=3.12*u*u
  const remaining=Math.max(0,1-distance/4.55)
  const yaw=u ? -Math.atan(lane*1.45/4.55*remaining**.45)*T.MathUtils.smoothstep(.055+.605*u,0,.18) : 0
  target.set(-lane*remaining**1.45+side*.096*Math.cos(yaw),yaw,-distance-side*.096*Math.sin(yaw))
}

// An elliptical sole rolls from the heel onto the ball of the foot.
function soleHeight(angle) {
  const c=Math.cos(angle),s=Math.sin(angle)
  return .081*c-.046*s+Math.hypot(.016*c,.15*s)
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
    boot.name=s>0?'rightBoot':'leftBoot'
    thigh.rotation.order='ZXY'
    return {s,thigh,shin,boot,arm,elbow}
  })
  const foot=new T.Vector3(),next=new T.Vector3(),footAngles=new T.Euler(0,0,0,'YXZ')
  const inverseLeg=new T.Quaternion()
  actor.userData.animate=(t,motion)=>{
    const {progress,cycles,run,speed,load,crouch,air,glide}=motion
    const {sin,cos,PI}=Math
    const {lerp,smoothstep,clamp}=T.MathUtils
    const phase=cycles*2*PI, swing=sin(phase)*run
    const breath=.009*sin(t*2.7)*(1-run)
    const remaining=Math.max(0,1-motion.distance/4.55)
    const lane=remaining>0 ? clamp(-actor.position.x/remaining**1.45,0,.92) : 0
    const distance=3.12*speed*speed
    const yaw=-Math.atan(lane*1.45/4.55*(1-distance/4.55)**.45)*smoothstep(progress,0,.18)
    const windup=smoothstep(progress,0,.06)*(1-smoothstep(progress,.06,.16))
    // Lowest pelvis at mid-stance, followed by a small suspension phase.
    const bounce=(1-cos(phase*2))*.5
    const drop=.055*load+.087*crouch
    hips.position.y=lerp(.843-.003*sin(t*2.7),.801-.061*speed+(.018+.033*speed)*bounce,run)-drop
    hips.position.y=lerp(hips.position.y,.847,air)
    hips.position.x=(.026*cos(phase-.18)*run-.031*windup)*(1-air)
    hips.position.z=.034*load-.023*run+.045*crouch
    for(const {s,thigh,shin,boot,arm,elbow} of limbs){
      const phaseOffset=s>0?0:.5
      const beat=Math.floor(cycles-phaseOffset)+phaseOffset
      const f=cycles-beat
      const support=.25-.038*speed
      const q=clamp((f-support)/(1-2*support),0,1)
      const lift=sin(PI*q)**2*run
      footPlant(foot,beat,s,lane)
      footPlant(next,beat+1,s,lane)
      foot.lerp(next,smoothstep(q,0,1))
      // The gallery follows a shallow curve. Solve in actor space so neither
      // the pelvis sway nor the turn can push a planted boot across the floor.
      const dx=foot.x+lane*(1-distance/4.55)**1.45,dz=foot.z+distance
      const heel=.085*smoothstep(f,.65,.79)*(1-smoothstep(f,.79,.94))
      const toe=.37*smoothstep(f,.09,.28)*(1-smoothstep(f,.28,.55))
      const roll=(heel-toe)*run-.46*lift
      thigh.position.z=.016*s*swing*(1-air)
      const lateral=cos(yaw)*dx-sin(yaw)*dz-hips.position.x-thigh.position.x
      const ankle=hips.position.z+thigh.position.z-sin(yaw)*dx-cos(yaw)*dz-.106*roll
      const down=hips.position.y-soleHeight(roll)-lift*(.067+.134*speed)*(1.3-.6*q)
      const vertical=Math.hypot(lateral,down)
      const reach=clamp(Math.hypot(ankle,vertical),.05,.74998)
      const knee=Math.acos((reach*reach-.38**2-.37**2)/(2*.38*.37))
      const flex=Math.atan2(ankle,vertical)+Math.atan2(.37*sin(knee),.38+.37*cos(knee))
      thigh.rotation.z=Math.atan2(lateral,down)*(1-air)
      thigh.rotation.x=lerp(flex,s>0?1.46-.44*glide:-.42+.24*glide,air)
      shin.rotation.x=lerp(-knee,s>0?-1.1+.21*glide:-.89-.25*glide,air)
      inverseLeg.multiplyQuaternions(thigh.quaternion,shin.quaternion).invert()
      footAngles.set(lerp(roll,-.52,air),(foot.y-yaw)*(1-air),0)
      boot.quaternion.setFromEuler(footAngles).premultiply(inverseLeg)
      const drive=s*sin(phase-.16)*run
      arm.rotation.z=s*(.14+.12*air+.035*speed-.045*drive)
      arm.rotation.x=lerp(-.13+drive*(.3+.53*speed)-.37*crouch-.27*load+.17*s*windup,s>0?-.79+.36*glide:2.18+.31*glide,air)
      elbow.rotation.x=.26+.41*run+.5*speed+.18*load+.19*s*sin(phase-.58)*run*(1-air)-.66*air
    }
    coat.rotation.set(breath-.204*load-.122*run-.067*speed-.17*crouch-.32*air,
      (.137*swing+.088*windup)*(1-air),(.043*cos(phase-.28)*run-.035*windup)*(1-air))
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
