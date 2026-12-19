import * as T from 'three'
import { seeded } from './rng.js'
import { ground, getSeabedLayout, registerSeabedObstacles } from './routes.js'

export { ground }

const { sin, cos, PI } = Math
const tau = PI * 2

function field(g, geometry, count, place) {
  const mat = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.87, vertexColors: !!geometry.attributes.color })
  const set = new T.InstancedMesh(geometry, mat, count)
  g.add(set)
  const obj = new T.Object3D()
  const col = new T.Color()
  for (let i = 0; i < count; i++) {
    obj.position.set(0, 0, 0)
    obj.rotation.set(0, 0, 0)
    obj.scale.set(1, 1, 1)
    const color = place(obj, i)
    obj.updateMatrix()
    set.setMatrixAt(i, obj.matrix)
    col.setHex(color)
    set.setColorAt(i, col)
  }
  return set
}

function sculpt(geometry, fn) {
  const p = geometry.attributes.position
  const colors = []
  for (let i = 0; i < p.count; i++) {
    const [x, y, z, shade] = fn(p.getX(i), p.getY(i), p.getZ(i))
    p.setXYZ(i, x, y, z)
    colors.push(shade, shade, shade)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function ledge(seed) {
  return sculpt(new T.SphereGeometry(1, 42, 30), (x, y, z) => {
    const layer = 0.12 * sin(y * 18 + 1.7 * x + seed) + 0.08 * cos(z * 11 - 3 * x) + 0.044 * sin(x * 27 + y * 8 + z * 19)
    const bulge = 1 + layer + 0.13 * cos(seed + z * 4 + x * 7) + 0.14 * y
    return [x * bulge, y + 0.09 * sin(6 * x + z * 2) + 0.034 * sin(18 * z + 5 * x), z * bulge, 0.71 + 0.29 * y + layer]
  })
}

function lettuce() {
  return sculpt(new T.PlaneGeometry(1, 1, 54, 12), (u, v) => {
    const a = (u + 0.5) * tau, r = v + 0.52
    const flutes = sin(a * 9) + 0.53 * sin(17 * a) + 0.28 * cos(32 * a)
    const width = r * (1 + 0.09 * flutes)
    return [width * sin(a), r * r * (0.36 + 0.157 * flutes) + 0.035 * sin(r * 37), width * cos(a), 0.32 + r * 0.8 + 0.14 * cos(r * 48)]
  })
}

function sponge() {
  const profile = [[0.1, 0], [0.14, 0.52], [0.19, 0.85], [0.2, 0.98], [0.195, 1], [0.154, 1], [0.14, 0.96], [0.11, 0.74], [0.01, 0.64]]
  return sculpt(new T.LatheGeometry(profile.map(p => new T.Vector2(...p)), 30), (x, y, z) => {
    const r = 1 + 0.043 * cos(Math.atan2(z, x) * 13) + 0.028 * sin(y * 48)
    return [x * r + 0.26 * y * y, y + 0.045 * sin(12 * z) * y, z * r, 0.33 + 0.73 * y]
  })
}

function blade() {
  return sculpt(new T.PlaneGeometry(1, 1, 5, 38), (u, v) => {
    const y = v + 0.5, edge = sin(PI * y) ** 0.59
    return [0.076 * sin(y * 9) + u * edge * (0.112 + 0.025 * cos(y * 47)), y, 0.054 * cos(13 * y) + u * 0.04 * sin(y * 22), 0.25 + 0.7 * y + 0.25 * (1 - Math.abs(u) * 2)]
  })
}

export function seabed(bed) {
  const rng = seeded('seabed-flora-v2')
  const sand = sculpt(new T.PlaneGeometry(156, 156, 368, 368), (x, v) => {
    const z = -v, ripple = sin(x * 6 + 2 * sin(z * 0.9) + 0.7 * sin(2 * x + z))
    return [x, ground(x, z) + 0.046 * ripple, z, 0.74 + 0.09 * ripple + 0.13 * sin(z * 0.72 + x * 0.26)]
  })
  const floor = new T.Mesh(sand, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))
  bed.add(floor)
  const flow = { value: 0 }
  floor.material.onBeforeCompile = shader => {
    shader.uniforms.flow = flow
    shader.vertexShader = 'varying vec3 reefPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nreefPoint=position;')
    shader.fragmentShader = 'varying vec3 reefPoint;uniform float flow;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 q=reefPoint.xz;
      float bands=sin(q.x*2.1+sin(q.y*2.+flow))+sin(q.y*2.6+cos(q.x+flow*.71))+sin(q.x*1.3+q.y*1.2+flow);
      diffuseColor.rgb*=.76+.17*sin(q.x*.5+flow*.4)+.07*bands;
      diffuseColor.rgb+=vec3(.032,.102,.096)*pow(1.-min(abs(bands)*.73,1.),5.);
    `)
  }

  const garden = new T.Group(), canyon = new T.Group(), kelp = new T.Group(), grass = new T.Group()
  bed.add(garden, canyon, kelp, grass)

  // Use deterministic shared seabed rock & cliff layout and register exact matching obstacles.
  const layout = getSeabedLayout()
  registerSeabedObstacles()

  for (let variant = 0; variant < 3; variant++) {
    const stone = ledge(variant * 2.3)
    const variantRocks = layout.rocks.filter(r => r.variant === variant)
    field(bed, stone, variantRocks.length, (o, i) => {
      const r = variantRocks[i]
      o.position.set(r.x, r.y, r.z)
      o.rotation.y = r.rotY
      o.scale.set(r.sx, r.sy, r.sz)
      return [0x356369, 0x2a535b, 0x4c7a77][variant]
    })

    const variantCliffs = layout.cliffs.filter(c => c.variant === variant)
    field(canyon, stone, variantCliffs.length, (o, i) => {
      const c = variantCliffs[i]
      o.position.set(c.x, 0, c.z)
      o.scale.set(c.sx, c.sy, c.sz)
      return 0x46477d
    })
  }

  const plate = lettuce(), tube = sponge()
  field(garden, plate, 300, (o, i) => {
    const k = Math.floor(i / 6), a = i * 2.399
    const x = (k % 2 ? 1 : -1) * (3.4 + 5 * (1 + sin(k * 74))), z = -12 - k * 0.59
    o.position.set(x + 0.35 * cos(a), ground(x, z) + 0.12 + (i % 6) * 0.18, z + 0.35 * sin(a))
    o.rotation.set(0.23 * sin(a), a, 0.26 * cos(a))
    o.scale.setScalar(0.48 + rng() * 0.68)
    return [0xff8162, 0xffbb54, 0x88cdbb, 0xef86af][k % 4]
  })

  field(garden, tube, 230, (o, i) => {
    const k = Math.floor(i / 7), x = sin(k * 4.6) * 10, z = -12 - k * 0.96
    o.position.set(x + rng() * 0.6, ground(x, z) - 0.13, z + rng() * 0.6)
    o.rotation.y = rng() * tau
    o.scale.setScalar(0.53 + rng() * 1.19)
    return k % 2 ? 0xffaf35 : 0xdb6493
  })

  const leaf = blade()
  function plants(parent, count, tall) {
    const set = field(parent, leaf, count, (o, i) => {
      const x = (i % 2 ? 1 : -1) * ((tall ? 6 : 1.75) + rng() * 15), z = rng() * 49 - 48
      o.position.set(x, ground(x, z) - 0.1, z)
      o.rotation.y = rng() * tau
      const h = tall ? 5 + rng() * 10 : 0.37 + rng() * 1.12
      o.scale.set(h * 0.67, h, h * 0.7)
      return [0x1e9776, 0x79b854, 0x39998a][i % 3]
    })
    set.material.onBeforeCompile = shader => {
      shader.uniforms.flow = flow
      shader.vertexShader = 'uniform float flow;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed.x+=.061*position.y*position.y*sin(flow+position.y*4.+instanceMatrix[3].z);
      `)
    }
  }
  plants(kelp, 268, true)
  plants(grass, 1250, false)

  const sandColors = { garden: 0x8cbba2, kelp: 0x539784, mangrove: 0x938565, wreck: 0x537e98, canyon: 0x273960 }
  return (t, zone) => {
    flow.value = t * 0.39
    floor.material.color.setHex(sandColors[zone.terrain])
    kelp.visible = zone.terrain === 'kelp'
    canyon.visible = zone.terrain === 'canyon'
    garden.visible = zone.terrain === 'garden'
    grass.visible = garden.visible || kelp.visible || zone.terrain === 'mangrove'
  }
}
