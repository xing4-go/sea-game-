import { avoidDiver, displaceDiver } from './encounters.js'
import { discover, habitatAxis, habitatFade, habitatHomes } from './animals.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { group, glow } from './world.js'
import { seeded } from './rng.js'
import { addPart, bakeTiered, PBR_TIERS } from './craft.js'
import { ground } from './routes.js'

const { sin, cos, PI, abs, pow, max, min, sqrt } = Math
const clamp = T.MathUtils.clamp
const smoothstep = T.MathUtils.smoothstep
const scratchWorldPos = new T.Vector3()
const scratchColor = new T.Color()

function shafts(parent, rng) {
  const rays = group(parent)
  const beam = new T.PlaneGeometry(1, 1)
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `varying vec2 st;
     void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;
     void main(){
      float x=st.x-.5;
      float alpha=exp(-x*x*32.)*sin(3.14159*st.y)*st.y;
      gl_FragColor=vec4(.24,.72,.83,alpha*.22);
     }`
  })
  for (let i = 0; i < 25; i++) {
    const shaft = new T.Mesh(beam, material)
    shaft.position.set((i % 5 - 2) * 6 + rng() * 3, 0.5, -12 - rng() * 23)
    shaft.scale.x = 0.65 + rng() * 4
    rays.add(shaft)
  }
  return (t, zone) => {
    rays.visible = zone.terrain !== 'canyon'
    if (!rays.visible) return
    const children = rays.children
    for (let i = 0; i < children.length; i++) {
      const shaft = children[i]
      shaft.scale.y = zone.depth + 3
      shaft.position.y = shaft.scale.y * 0.5
      shaft.rotation.z = 0.29 + sin(t * 0.36 + i) * 0.036
    }
  }
}

const vector = (...p) => new T.Vector3(...p)

// Smoothly tapered variable-radius tube along a CatmullRomCurve3 with outward normals & vertex colors.
function taperedTubeGeo(points, rStart, rEnd, tubularSegs = 22, radialSegs = 8, colorStart = 0x16314f, colorEnd = colorStart) {
  const curve = new T.CatmullRomCurve3(points)
  const frames = curve.computeFrenetFrames(tubularSegs, false)
  const positions = []
  const colors = []
  const indices = []
  const c0 = new T.Color(colorStart)
  const c1 = new T.Color(colorEnd)
  const col = new T.Color()
  const pt = new T.Vector3()
  const stride = radialSegs + 1

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs
    curve.getPointAt(u, pt)
    const r = rStart + (rEnd - rStart) * pow(u, 0.85)
    const N = frames.normals[i]
    const B = frames.binormals[i]
    col.copy(c0).lerp(c1, u)
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * 2 * PI
      const ca = cos(a), sa = sin(a)
      positions.push(
        pt.x + r * (ca * N.x + sa * B.x),
        pt.y + r * (ca * N.y + sa * B.y),
        pt.z + r * (ca * N.z + sa * B.z)
      )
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

// Curled hydrofoil cephalic horn lobe (closed 3D scoop loft) for manta ray.
function cephalicLobeGeo(sign) {
  const Nu = 16
  const Nv = 10
  const positions = []
  const colors = []
  const indices = []
  const cOuter = new T.Color(0x16314f)
  const cInner = new T.Color(0xd2e6ea)
  const cEdge = new T.Color(0x4a738d)
  const col = new T.Color()
  const stride = Nv + 1

  for (let i = 0; i <= Nu; i++) {
    const u = i / Nu // 0 at base -> 1 at curled horn tip
    const z = -1.00 - u * 0.76
    const cx = sign * (0.43 + 0.08 * sin(u * PI * 0.85) - 0.14 * pow(u, 2.0))
    const cy = -0.02 + 0.09 * pow(u, 1.35)
    const tipClose = sin(min(1, (1 - u) * 5) * PI * 0.5)
    const width = 0.135 * (1 - 0.45 * pow(u, 1.4)) * (0.65 + 0.35 * sin(min(1, u * 4) * PI * 0.5)) * (0.06 + 0.94 * tipClose)
    const thick = 0.036 * (1 - 0.55 * u) * (0.08 + 0.92 * tipClose)
    const curl = sign * (0.55 + 0.65 * u)
    const cCurl = cos(curl), sCurl = sin(curl)

    for (let j = 0; j <= Nv; j++) {
      const theta = (j / Nv) * 2 * PI
      // Curved scoop cross-section
      const lx = width * cos(theta)
      const scoop = 0.038 * (1 - cos(theta) * cos(theta)) * (0.4 + 0.6 * u)
      const ly = thick * sin(theta) + scoop
      // Rotate cross-section to curl inward toward mouth cavity
      const rx = lx * cCurl - ly * sCurl
      const ry = lx * sCurl + ly * cCurl
      positions.push(cx + rx, cy + ry, z)
      // Inner mouth-facing surface is pale cream-silver, outer surface is deep indigo
      const innerMask = smoothstep(-sign * cos(theta), -0.3, 0.55)
      col.copy(cOuter).lerp(cEdge, smoothstep(abs(sin(theta)), 0.4, 1.0) * 0.35).lerp(cInner, innerMask)
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let i = 0; i < Nu; i++) {
    for (let j = 0; j < Nv; j++) {
      const a = i * stride + j
      const b = a + stride
      const c = b + 1
      const d = a + 1
      // z decreases with u (-Z), theta goes +X -> +Y -> -X -> -Y: (b-a) is -Z, (d-a) is tangent.
      // (-Z) x (+Y at theta=0) = +X outward! So (a, b, c), (a, c, d) faces outward.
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

// Sculpted triangular fin (closed 3D hydrofoil) for manta dorsal & pelvic fins.
function mantaFinGeo(chord, height, thickness, sweep, colorTop, colorEdge) {
  const shape = new T.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(chord * 0.25, height * 0.72, sweep, height)
  shape.quadraticCurveTo(chord * 0.78, height * 0.35, chord, 0)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: thickness * 0.35,
    bevelSegments: 2
  })
  geo.translate(-chord * 0.45, 0, -thickness * 0.5)
  geo.rotateY(-PI / 2)
  const pos = geo.attributes.position
  const cols = new Float32Array(pos.count * 3)
  const c0 = new T.Color(colorTop)
  const c1 = new T.Color(colorEdge)
  const col = new T.Color()
  for (let i = 0; i < pos.count; i++) {
    const hFrac = clamp(pos.getY(i) / max(0.01, height), 0, 1)
    col.copy(c0).lerp(c1, hFrac * 0.55)
    cols[i * 3] = col.r
    cols[i * 3 + 1] = col.g
    cols[i * 3 + 2] = col.b
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3))
  geo.computeVertexNormals()
  return geo
}

function createMantaWingGeometry() {
  const Nx = 44
  const Nz = 16
  const colsPerRow = Nx + 1
  const surfVerts = (Nx + 1) * (Nz + 1)
  const positions = new Float32Array(surfVerts * 2 * 3)
  const colors = new Float32Array(surfVerts * 2 * 3)
  const baseY = new Float32Array(surfVerts * 2)
  const indices = []

  const cDorsal = new T.Color(0x112a48)
  const cDorsalDeep = new T.Color(0x0b1d34)
  const cDorsalRim = new T.Color(0x284e72)
  const cChevron = new T.Color(0xdcf3f6)
  const cVentral = new T.Color(0xe8f3f2)
  const cVentralShade = new T.Color(0x6e8fa8)
  const cGill = new T.Color(0x304a62)
  const col = new T.Color()

  for (let surface = 0; surface < 2; surface++) {
    const isTop = surface === 0
    const offset = surface * surfVerts
    for (let iz = 0; iz <= Nz; iz++) {
      const v = iz / Nz // 0 leading edge -> 1 trailing edge
      // Airfoil thickness envelope peaking near 28% chord, zero at leading & trailing edges
      const chordEnv = sin(pow(v, 0.72) * PI)
      const camber = 0.048 * sin(v * PI)

      for (let ix = 0; ix <= Nx; ix++) {
        const sx = (ix / Nx) * 2 - 1 // -1..+1
        const edge = abs(sx)
        const x = sx * 3.35
        // Swept graceful falcate delta planform closing seamlessly to razor wingtips at edge = 1
        const span = pow(max(0, 1 - pow(edge, 1.28)), 0.88)
        const zCenter = -0.10 + 0.94 * pow(edge, 1.20)
        const chord = 2.52 * span
        const z = zCenter + (v - 0.46) * chord

        // Smooth central muscular body dome blending into cambered pectoral wing foil
        const bodyThick = 0.21 * Math.exp(-edge * edge * 24)
        const wingThick = 0.088 * pow(max(0, 1 - edge), 0.92)
        const halfThick = (bodyThick + wingThick) * chordEnv
        const yCamber = camber * (1 - edge * 0.72)
        const y = isTop ? (yCamber + halfThick) : (yCamber - halfThick * 0.74)

        const idx = offset + iz * colsPerRow + ix
        positions[idx * 3] = x
        positions[idx * 3 + 1] = y
        positions[idx * 3 + 2] = z
        baseY[idx] = y

        if (isTop) {
          // Dorsal: deep slate-indigo with smooth symmetrical bi-lobed pale shoulder chevrons
          col.copy(cDorsal)
          col.lerp(cDorsalDeep, smoothstep(v, 0.45, 0.96) * 0.45)
          col.lerp(cDorsalRim, smoothstep(edge, 0.78, 0.98) * 0.55)
          // Analytic smoothstep bi-lobed shoulder chevron mask (zero noisy speckles)
          const chevCurve = 0.14 + 0.34 * edge - 0.16 * pow(max(0, edge - 0.22), 1.5)
          const bandDist = abs(v - chevCurve)
          const lobeEnv = smoothstep(edge, 0.045, 0.13) * (1 - smoothstep(edge, 0.42, 0.56))
          const bandWidth = 0.095 * (0.62 + 0.45 * sin(clamp((edge - 0.05) / 0.48, 0, 1) * PI))
          const chevMask = (1 - smoothstep(bandDist, bandWidth * 0.48, bandWidth)) * lobeEnv
          col.lerp(cChevron, chevMask * 0.92)
        } else {
          // Ventral: creamy-white belly with soft grey trailing/wingtip shading + 5 pairs of gill slits
          col.copy(cVentral)
          const tipShade = smoothstep(edge, 0.56, 0.96) * 0.78 + smoothstep(v, 0.68, 0.98) * 0.42
          col.lerp(cVentralShade, clamp(tipShade, 0, 0.85))
          // 5 pairs of recessed dark gill-slit markings flanking the central chest
          const inGillX = smoothstep(edge, 0.042, 0.062) * (1 - smoothstep(edge, 0.132, 0.158))
          if (inGillX > 0.001) {
            let gillMask = 0
            for (let gIdx = 0; gIdx < 5; gIdx++) {
              const gv = 0.21 + gIdx * 0.058
              const d = abs(v - gv)
              gillMask = max(gillMask, 1 - smoothstep(d, 0.005, 0.015))
            }
            col.lerp(cGill, gillMask * inGillX * 0.82)
          }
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
  return { geo, baseY, Nx, Nz, colsPerRow }
}

function manta(parent) {
  const body = group(parent)
  body.rotation.order = 'YXZ'
  const profile = [[0, 0, 1.9, 0.56], [0.05, 0, 2.75, 0.46], [0.1, 0, 3.35, 0.22]]
  for (const s of [-1, 1]) profile.push([s * 0.48, 0, -1.36, 0.44])

  // 1. Closed 3D cambered hydrofoil wing (1 draw call, built-in MeshStandardMaterial)
  const { geo: wing, baseY, Nx, Nz, colsPerRow } = createMantaWingGeometry()
  const pos = wing.attributes.position
  const wingMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.06,
    flatShading: false
  })
  const sheet = new T.Mesh(wing, wingMat)
  sheet.userData.pbrTier = 'skin'
  body.add(sheet)

  // 2. Static anatomical features baked into 1 skin PBR draw call (total <= 2 draw calls per manta!)
  const staticParts = group(body)
  // Wide cavernous terminal mouth recess between cephalic lobes
  const mouthCavity = addPart(staticParts, new T.BoxGeometry(0.74, 0.11, 0.24), 0x071320, 0, -0.02, -1.16, 'skin')
  mouthCavity.rotation.x = 0.08
  addPart(staticParts, new T.BoxGeometry(0.76, 0.032, 0.14), 0xb8d4dc, 0, -0.075, -1.21, 'skin')

  // Twin curled hydrofoil cephalic horn lobes + bilateral eye-stalk bulges (dark glossy eyes + pale sclera)
  for (const sign of [-1, 1]) {
    addPart(staticParts, cephalicLobeGeo(sign), 0xffffff, 0, 0, 0, 'skin')
    // Eye-stalk bulge at base of cephalic fin
    const stalk = addPart(staticParts, new T.SphereGeometry(0.082, 12, 10), 0x16314f, sign * 0.50, 0.025, -1.06, 'skin')
    stalk.scale.set(1.15, 0.78, 1.25)
    // Pale sclera ring + dark glossy eyeball (NO glowing cyan ball!)
    const sclera = addPart(staticParts, new T.SphereGeometry(0.052, 12, 10), 0xc8e0e6, sign * 0.56, 0.025, -1.07, 'skin')
    sclera.scale.set(0.65, 0.92, 0.95)
    const pupil = addPart(staticParts, new T.SphereGeometry(0.038, 12, 10), 0x060c14, sign * 0.585, 0.025, -1.075, 'skin')
    pupil.scale.set(0.58, 0.88, 0.88)
    // Paired pelvic fins flanking tail base
    const pelvic = addPart(staticParts, mantaFinGeo(0.46, 0.24, 0.024, 0.34, 0x16314f, 0x7da0b5), 0xffffff, sign * 0.14, -0.03, 1.12, 'skin')
    pelvic.rotation.z = -sign * (PI * 0.44)
    pelvic.rotation.y = sign * 0.12
  }

  // Small triangular dorsal fin at tail base
  addPart(staticParts, mantaFinGeo(0.36, 0.18, 0.028, 0.28, 0x142d4a, 0x3b607a), 0xffffff, 0, 0.06, 1.06, 'skin')

  // Smoothly tapered whip tail (r: 0.042 -> 0.005)
  addPart(
    staticParts,
    taperedTubeGeo(
      [vector(0, 0.01, 1.02), vector(0, -0.04, 1.75), vector(0.06, -0.02, 2.65), vector(0.14, 0.02, 3.55)],
      0.042, 0.005, 22, 8, 0x142e4c, 0x0a1a2c
    ),
    0xffffff, 0, 0, 0, 'skin'
  )
  bakeTiered(staticParts, 'skin')

  // Live wing collision probe samples synced to midplane wing undulation (zero per-frame alloc)
  const samples = []
  for (let row = 0; row <= Nz; row += 4) {
    for (let col = 0; col <= Nx; col += 4) {
      const index = row * colsPerRow + col
      const ball = [pos.getX(index), 0, pos.getZ(index), 0.62]
      profile.push(ball)
      samples.push({ index, ball })
    }
  }

  body.userData.mantaWing = wing
  body.userData.mantaRig = { sheet, staticParts }

  return (t, i, zone, player, observer) => {
    if (i >= zone.rays) {
      body.visible = false
      return
    }
    const a = t * (0.119 + .012*i) + i * 2.48
    const rx = i === 2 ? 11 : 6
    const rz = i === 0 ? 19 : 13
    const x = habitatAxis((i === 0 ? 20 : i === 1 ? -8 : 9) + rx * sin(a),observer.x)
    const z = habitatAxis((i === 0 ? -10 : i === 1 ? 6 : -35) + rz * cos(a),observer.z)
    const fade = habitatFade(x, z, observer, 33, 46.5)
    body.visible = fade > 0.01
    if (!body.visible) return
    const y = (i === 0 ? 13.2 : i === 1 ? 9.6 : 19.6) + 1.42 * sin(a * 2)
    body.position.set(x, max(ground(x,z)+2, y), z)
    if (fade > 0.25 && body.getWorldPosition(scratchWorldPos).distanceTo(player) < 13) discover('蝠鲼')
    body.rotation.y = Math.atan2(-rx * cos(a), rz * sin(a))
    // Smooth hydrodynamic pitch tracking vertical climb/descent (dy/dt ~ cos(a * 2))
    body.rotation.x = clamp(0.25 * cos(a * 2), -0.32, 0.32)
    body.rotation.z = -0.19 * sin(a)
    body.scale.setScalar((i === 0 ? 1 : 0.68) * fade)

    // Deform both dorsal & ventral surfaces identically in Y, preserving 3D airfoil thickness
    for (let j = 0; j < pos.count; j++) {
      const r = abs(pos.getX(j)) / 3.35
      const z = pos.getZ(j)
      const waveY = 0.92 * pow(r, 1.64) * sin(t * 2.1 - r * 1.8 + i - z * 0.49) + 0.08 * (1 - r)
      pos.setY(j, baseY[j] + waveY)
    }
    pos.needsUpdate = true
    wing.computeVertexNormals()
    for (let k = 0; k < samples.length; k++) {
      const s = samples[k]
      s.ball[1] = pos.getY(s.index) - baseY[s.index]
    }
    if (fade > 0.25) displaceDiver(body, profile, parent, 4.1, 0.78)
  }
}

// Build shared scalloped Pacific Golden Jellyfish mesoglea bell (48 x 26, 24 marginal lappets).
function createJellyBellGeometry() {
  const Nu = 48
  const Nv = 26
  const stride = Nu + 1
  const positions = []
  const colors = []
  const indices = []

  const cApex = new T.Color(0xffe7a4)
  const cMid = new T.Color(0xff9628)
  const cCanal = new T.Color(0xfff0b8)
  const cMargin = new T.Color(0xdf6418)
  const col = new T.Color()

  for (let iv = 0; iv <= Nv; iv++) {
    const v = iv / Nv // 0 apex -> 1 inward-curled scalloped margin
    const phi = v * PI * 0.58
    const baseR = sin(phi) * (1 - 0.09 * pow(v, 3.8))
    const baseY = cos(phi) * 0.80 - 0.04 * pow(v, 3.0)
    const rimWeight = pow(v, 3.4)

    for (let iu = 0; iu <= Nu; iu++) {
      const theta = (iu / Nu) * 2 * PI
      // 24 scalloped marginal lappets along the bell margin
      const lappetY = sin(24 * theta) * 0.042 * rimWeight
      const lappetR = 1 + 0.026 * cos(24 * theta) * rimWeight
      const r = baseR * lappetR
      const x = r * cos(theta)
      const z = r * sin(theta)
      const y = baseY + lappetY
      positions.push(x, y, z)

      // Translucent creamy apex -> rich amber dome -> 16 golden radial canals -> deep amber scalloped rim
      const canal = pow(max(0, cos(16 * theta)), 8) * sin(v * PI)
      col.copy(cApex).lerp(cMid, smoothstep(v, 0.12, 0.72))
      col.lerp(cMargin, smoothstep(v, 0.76, 1.0) * 0.72)
      col.lerp(cCanal, canal * 0.58)
      colors.push(col.r, col.g, col.b)
    }
  }

  for (let iv = 0; iv < Nv; iv++) {
    for (let iu = 0; iu < Nu; iu++) {
      const a = iv * stride + iu
      const b = a + 1
      const c = a + stride + 1
      const d = a + stride
      // (b-a) is +theta (CW from +Y), (d-a) is +v (downward); (b-a) x (d-a) points OUTWARD!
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

// Build shared 4-lobed horseshoe gonad cluster + central 4-fluted manubrium (1 draw call per jelly).
function createJellyGonadsGeometry() {
  const pieces = []
  // 4 symmetrical horseshoe/clover gonad lobes inside the upper mesoglea dome
  for (let k = 0; k < 4; k++) {
    const baseAngle = k * (PI * 0.5) + PI * 0.25
    const pts = []
    for (let s = 0; s <= 12; s++) {
      const u = s / 12
      const a = (u - 0.5) * PI * 1.38
      const lx = 0.24 + 0.145 * cos(a)
      const lz = 0.155 * sin(a)
      const ly = 0.34 + 0.065 * cos(a * 0.8) - 0.04 * abs(u - 0.5)
      const ca = cos(baseAngle), sa = sin(baseAngle)
      pts.push(vector(lx * ca - lz * sa, ly, lx * sa + lz * ca))
    }
    pieces.push(taperedTubeGeo(pts, 0.056, 0.052, 16, 7, 0xff9b2a, 0xffca5a).toNonIndexed())
  }

  // Central 4-fluted manubrium hanging from the stomach pouch
  const manGeo = new T.CylinderGeometry(0.11, 0.20, 0.54, 16, 8, false)
  const mp = manGeo.attributes.position
  const mCols = new Float32Array(mp.count * 3)
  const cTop = new T.Color(0xffb446)
  const cBot = new T.Color(0xffde8e)
  const mc = new T.Color()
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i)
    const a = Math.atan2(z, x)
    const h = (y + 0.27) / 0.54 // 0 bottom -> 1 top
    const flute = 1 + 0.24 * cos(4 * a) * (1 - h * 0.6)
    mp.setXYZ(i, x * flute, y + 0.18, z * flute)
    mc.copy(cBot).lerp(cTop, h)
    mCols[i * 3] = mc.r
    mCols[i * 3 + 1] = mc.g
    mCols[i * 3 + 2] = mc.b
  }
  manGeo.deleteAttribute('uv')
  manGeo.setAttribute('color', new T.BufferAttribute(mCols, 3))
  manGeo.computeVertexNormals()
  pieces.push(manGeo.toNonIndexed())

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

// Build shared 4 broad spiraled ruffled ribbon oral arms + 20 fine marginal tentacles (1 draw call).
function createJellyTentaclesGeometry() {
  const pieces = []

  // 4 broad spiraled ruffled ribbon oral arms descending from the manubrium
  const cCore = new T.Color(0xffd284)
  const cFrill = new T.Color(0xff8e36)
  const cTip = new T.Color(0xffe8b8)
  const col = new T.Color()

  for (let arm = 0; arm < 4; arm++) {
    const baseAngle = arm * (PI * 0.5)
    const lenSegs = 34
    const widSegs = 4
    const stride = widSegs + 1
    const armLen = 2.55 + (arm % 2) * 0.36
    const positions = []
    const colors = []
    const indices = []

    for (let i = 0; i <= lenSegs; i++) {
      const u = i / lenSegs
      const spiralAngle = baseAngle + u * 2.85 + 0.35 * sin(u * 5.2 + arm)
      const rad = 0.24 * (1 - 0.55 * u) + 0.05 * sin(u * 7 + arm)
      const cx = rad * cos(spiralAngle)
      const cz = rad * sin(spiralAngle)
      const cy = -0.04 - u * armLen

      // Ribbon tangent-perpendicular width basis
      const tx = -sin(spiralAngle)
      const tz = cos(spiralAngle)
      const rx = cos(spiralAngle)
      const rz = sin(spiralAngle)
      const halfW = 0.165 * sin(pow(max(0.02, u), 0.52) * PI) + 0.022 * (1 - u)

      for (let j = 0; j <= widSegs; j++) {
        const w = (j / widSegs) * 2 - 1 // -1..+1 across ribbon
        const edge = abs(w)
        // Rich sinusoidal ruffled frills along both ribbon margins
        const frill = 0.058 * sin(u * 36 + arm * 1.7 + w * 2.1) * edge * edge
        const pleatY = 0.022 * cos(u * 36 + arm * 1.7) * edge
        const px = cx + tx * (w * halfW) + rx * frill
        const pz = cz + tz * (w * halfW) + rz * frill
        const py = cy + pleatY
        positions.push(px, py, pz)

        col.copy(cCore).lerp(cFrill, edge * 0.78).lerp(cTip, smoothstep(u, 0.72, 1.0) * 0.55)
        colors.push(col.r, col.g, col.b)
      }
    }

    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < widSegs; j++) {
        const a = i * stride + j
        const b = a + stride
        const c = b + 1
        const d = a + 1
        indices.push(a, b, c, a, c, d)
      }
    }

    const armGeo = new T.BufferGeometry()
    armGeo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    armGeo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    armGeo.setIndex(indices)
    armGeo.computeVertexNormals()
    pieces.push(armGeo.toNonIndexed())
  }

  // 20 fine hair-like marginal tentacles hanging from the scalloped bell rim
  for (let j = 0; j < 20; j++) {
    const a = (j / 20) * 2 * PI + 0.07
    const tentLen = 1.85 + 0.95 * (0.5 + 0.5 * sin(j * 13.7))
    const path = []
    for (let k = 0; k <= 12; k++) {
      const u = k / 12
      const r = 0.87 * (1 - 0.34 * u) + 0.05 * sin(u * 10 + j)
      path.push(vector(
        r * cos(a) + u * 0.16 * sin(u * 8 + j),
        -0.06 - u * tentLen,
        r * sin(a) + u * 0.14 * cos(u * 7.5 + j)
      ))
    }
    pieces.push(taperedTubeGeo(path, 0.011, 0.004, 14, 4, 0xffb858, 0xffe4a8).toNonIndexed())
  }

  const merged = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  return merged
}

function jellyfish(parent, rng) {
  const bell = createJellyBellGeometry()
  const gonads = createJellyGonadsGeometry()
  const tentacles = createJellyTentaclesGeometry()

  // Abyss-safe translucent Fresnel MeshStandardMaterial (preserves ALL #include anchors!)
  const bellMat = new T.MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.68,
    roughness: 0.22,
    metalness: 0.05,
    side: T.DoubleSide,
    depthWrite: false
  })
  bellMat.customProgramCacheKey = () => 'jelly-bell-fresnel-v2'
  bellMat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vBellLocal; varying vec3 vBellViewN; varying vec3 vBellViewV;\n' +
      shader.vertexShader
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vBellLocal = position;
        `)
        .replace('#include <project_vertex>', `
          #include <project_vertex>
          vec3 jn = normalMatrix * normal;
          vBellViewN = length(jn) > 1e-5 ? normalize(jn) : vec3(0.0, 1.0, 0.0);
          vec3 jv = -mvPosition.xyz;
          vBellViewV = length(jv) > 1e-5 ? normalize(jv) : vec3(0.0, 0.0, 1.0);
        `)
    shader.fragmentShader = 'varying vec3 vBellLocal; varying vec3 vBellViewN; varying vec3 vBellViewV;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          vec3 bN = length(vBellViewN) > 1e-5 ? normalize(vBellViewN) : vec3(0.0, 1.0, 0.0);
          bN = gl_FrontFacing ? bN : -bN;
          vec3 bV = length(vBellViewV) > 1e-5 ? normalize(vBellViewV) : vec3(0.0, 0.0, 1.0);
          float bNdotV = clamp(dot(bN, bV), 0.0, 1.0);
          float bFresnel = pow(max(1.0 - bNdotV, 1e-4), 2.15);
          float bRim = 1.0 - smoothstep(-0.16, 0.32, vBellLocal.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.88, 0.56), bFresnel * 0.42);
          diffuseColor.a = clamp(0.22 + bFresnel * 0.64 + bRim * 0.22, 0.18, 0.90);
        `)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += mix(vec3(0.42, 0.15, 0.03), vec3(1.0, 0.72, 0.26), bFresnel) * (0.24 + 0.78 * bFresnel + bRim * 0.18);
        `)
  }

  // Warm glowing 4-lobed horseshoe gonads + manubrium material (built-in MeshStandardMaterial)
  const gonadMat = new T.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0xd96814,
    emissiveIntensity: 0.72,
    roughness: 0.30,
    metalness: 0.04
  })

  // Built-in MeshStandardMaterial for ruffled oral arms + fine tentacles with per-instance out-of-phase sway
  const pulse = { value: 0 }
  const fiberMat = new T.MeshStandardMaterial({
    vertexColors: true,
    emissive: 0x994810,
    emissiveIntensity: 0.44,
    transparent: true,
    opacity: 0.78,
    roughness: 0.34,
    metalness: 0.04,
    depthWrite: false,
    side: T.DoubleSide
  })
  fiberMat.customProgramCacheKey = () => 'jelly-tentacles-sway-v2'
  fiberMat.onBeforeCompile = shader => {
    shader.uniforms.pulse = pulse
    shader.vertexShader = 'uniform float pulse;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float instPhase = modelMatrix[3].x * 0.73 + modelMatrix[3].z * 0.59;
        float drop = max(0.0, -position.y);
        transformed.x += drop * 0.125 * sin(pulse + position.y * 1.65 + instPhase + position.z * 1.4);
        transformed.z += drop * 0.125 * cos(pulse * 0.82 + position.y * 1.35 + instPhase * 1.15 + position.x * 1.4);
      `)
  }

  const profile = [[0, 0, 0, 1.16], [0, -1.1, 0, 1.15], [0, -2.35, 0, 1.2]]
  function makeJelly(i) {
    const g = group(parent)
    const cap = new T.Mesh(bell, bellMat)
    const inner = new T.Mesh(gonads, gonadMat)
    const strands = new T.Mesh(tentacles, fiberMat)
    g.add(inner, strands, cap)
    glow(g, 0, 0.18, 0, 3.8, 0xff9321)
    g.scale.setScalar(i < 2 ? 0.36 : 0.17 + rng() * 0.18)
    g.userData.jellyRig = { cap, inner, strands }
    return { g, cap, inner, size:g.scale.x, intensity:0 }
  }
  const bodies = Array.from({ length: 24 }, (_, i) => makeJelly(i))
  let homes, previousZone, previousTime = 0

  return (t, zone, player, observer, density) => {
    pulse.value = t * 1.5
    const count = Math.round(zone.jellies * clamp(density,.25,4.5))
    if (count) homes ??= habitatHomes(4,108,7,2.1)
    while (bodies.length < count) bodies.push(makeJelly(bodies.length))
    const blend = previousZone === zone ? 1 - Math.exp(-2.8*clamp(t-previousTime,0,.08)) : 1
    previousZone = zone
    previousTime = t
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i]
      const { g, cap, inner } = body
      body.intensity += ((i < count ? 1 : 0) - body.intensity) * blend
      if (body.intensity <= .01) { g.visible = false; continue }
      const a = t * (0.095 + .009*(i%7)) + i * 3.7
      const breathe = sin(t * 2.34 + i * 4)
      const home = homes[i]
      const x = habitatAxis(home.x + 1.74 * sin(a),observer.x)
      const z = habitatAxis(home.z + 1.42 * cos(a),observer.z)
      const fade = smoothstep(body.intensity,0,1) * habitatFade(x, z, observer, 32, 46)
      g.visible = fade > .01
      if (!g.visible) continue
      g.scale.setScalar(body.size * fade)
      g.position.set(x, max(ground(x,z)+1.65, zone.depth + 3 + home.y + sin(a*1.37) + .085*breathe), z)
      g.rotation.z = 0.19 * sin(a)
      if (fade > .25) {
        avoidDiver(g, profile, 1.3)
        if (g.getWorldPosition(scratchWorldPos).distanceTo(player) < 9) discover('太平洋黄金水母')
      }
      cap.scale.set(1 + 0.11 * breathe, 1 - 0.13 * breathe, 1 + 0.11 * breathe)
      inner.scale.set(1 + 0.05 * breathe, 1 - 0.06 * breathe, 1 + 0.05 * breathe)
    }
  }
}

function coral(parent, rng) {
  const pieces = []
  function bud(start, direction, length, radius, level) {
    const end = start.clone().addScaledVector(direction, length)
    const stem = new T.CylinderGeometry(radius * 0.66, radius, length, 7)
    stem.applyQuaternion(new T.Quaternion().setFromUnitVectors(vector(0, 1, 0), direction))
    stem.translate(...start.clone().lerp(end, 0.5).toArray())
    const nonIdxStem = stem.toNonIndexed()
    stem.dispose()
    pieces.push(nonIdxStem)
    if (!level) {
      const tip = new T.SphereGeometry(radius * 0.9, 6, 5)
      tip.translate(...end.toArray())
      const nonIdxTip = tip.toNonIndexed()
      tip.dispose()
      pieces.push(nonIdxTip)
      return
    }
    for (const side of [-1, 1]) {
      const axis = direction.clone().add(vector(side * (0.39 + rng() * 0.52), 0.19, rng() - 0.5)).normalize()
      bud(end, axis, length * 0.77, radius * 0.73, level - 1)
    }
  }
  for (let i = -1; i <= 1; i++) bud(vector(0, 0, 0), vector(0.64 * i, 1, i * 0.23).normalize(), 0.59, 0.122, 4)
  const shape = mergeGeometries(pieces, false)
  for (const g of pieces) g.dispose()
  const values = []
  for (let i = 0; i < shape.attributes.position.count; i++) {
    const y = shape.attributes.position.getY(i)
    values.push(0.43 + 0.61 * y, 0.25 + 0.59 * y, 0.38 + 0.66 * y)
  }
  shape.setAttribute('color', new T.Float32BufferAttribute(values, 3))
  const colony = new T.InstancedMesh(
    shape,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: PBR_TIERS.coral.roughness,
      metalness: PBR_TIERS.coral.metalness,
      flatShading: false
    }),
    132
  )
  colony.userData.pbrTier = 'coral'
  colony.userData.coralKind = 'staghorn'
  parent.add(colony)
  const obj = new T.Object3D()
  for (let i = 0; i < 132; i++) {
    const x = (i % 2 ? 1 : -1) * (i < 18 ? 3.1 + rng() * 3 : 6 + rng() * 27)
    const z = i < 18 ? -13 - i * 0.82 : -44 + rng() * 62
    obj.position.set(x, ground(x, z) - 0.08, z)
    obj.rotation.y = rng() * PI
    obj.scale.setScalar(0.5 + rng() * 1.4)
    obj.updateMatrix()
    colony.setMatrixAt(i, obj.matrix)
  }
  colony.instanceMatrix.needsUpdate = true
  let current
  return zone => {
    if (zone === current) return
    current = zone
    colony.count = zone.colonies
    for (let i = 0; i < colony.count; i++) {
      scratchColor.setHex(zone.coral[i % 3])
      colony.setColorAt(i, scratchColor)
    }
    if (colony.instanceColor) colony.instanceColor.needsUpdate = true
  }
}

export function marineLife(bed) {
  const rng = seeded('marine-life-v2')
  const rays = Array.from({ length: 5 }, () => manta(bed, rng))
  const jellies = jellyfish(bed, rng)
  const garden = coral(bed, rng)
  const light = shafts(bed, rng)
  return (t, zone, player, observer = player, density = 1) => {
    for (let i = 0; i < rays.length; i++) rays[i](t, i, zone, player, observer)
    jellies(t, zone, player, observer, density)
    garden(zone)
    light(t, zone)
  }
}
