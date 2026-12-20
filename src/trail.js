import * as T from 'three'
import { mesh, group, glow } from './world.js'
import { biomes } from './biomes.js'
import {
  PEARL_COUNT,
  getMangroveLayout,
  getWreckLayout,
  getUnderwaterRoute,
  registerTrailObstacles
} from './routes.js'

const V = T.Vector3

function rod(g, a, b, r, color) {
  const dir = b.clone().sub(a)
  const m = mesh(g, new T.CylinderGeometry(r * 0.8, r, dir.length(), 18), color)
  m.position.lerpVectors(a, b, 0.5)
  m.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize())
  return m
}

function rootBranch(tree, points, radius) {
  const curve = new T.CatmullRomCurve3(points)
  const tube = new T.TubeGeometry(curve, 32, 1, 14, false)
  const p = tube.attributes.position
  const tmp = new V()
  for (let i = 0; i <= 32; i++) {
    const center = curve.getPointAt(i / 32)
    for (let j = 0; j <= 14; j++) {
      const n = i * 15 + j
      const r = radius * (1 - 0.71 * i / 32) * (0.98 + 0.087 * Math.cos(j * Math.PI * 6 / 14 + i * 0.15))
      tmp.fromBufferAttribute(p, n).sub(center).multiplyScalar(r).add(center)
      p.setXYZ(n, tmp.x, tmp.y, tmp.z)
    }
  }
  tube.computeVertexNormals()
  const root = mesh(tree, tube, 0x77452e)
  root.material.flatShading = false
}

function wreck(g) {
  const layout = getWreckLayout()
  const timber = 0x624034
  g.position.copy(layout.pos)
  g.rotation.z = layout.rotZ
  // Update world matrix AFTER setting tilt so world transforms match registered wreck obstacles.
  g.updateMatrixWorld(true)

  for (const bx of layout.boxes) {
    const { i, width } = bx
    if (i % 3 === 0) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 5; j++) {
          const plank = mesh(
            g,
            new T.BoxGeometry(0.18, 0.65, 3.1),
            j % 2 ? 0x734a35 : 0x55352c,
            side * width * (j + 1) * 0.16,
            0.68 * j + 0.65,
            i
          )
          plank.rotation.z = -side * 0.56
        }
      }
    }
  }
  mesh(g, new T.BoxGeometry(4, 0.32, 15), timber, 0, 2.7, 0)
  for (const r of layout.rods) {
    rod(g, r.a, r.b, r.r, r.color)
  }
}

export function trail(scene) {
  const routes = biomes.map((zone, stage) => {
    const root = group(scene)

    // Register trail obstacles (mangrove roots, sunken wreck) using shared deterministic descriptors.
    registerTrailObstacles(stage)

    if (zone.terrain === 'wreck') {
      wreck(group(root))
    }

    if (zone.terrain === 'mangrove') {
      const trees = getMangroveLayout()
      for (const t of trees) {
        const tree = group(root, t.x, t.y, t.z)
        for (const br of t.branches) {
          rootBranch(tree, br.points.map(([x, y, z]) => new V(x, y, z)), br.radius)
        }
        for (const [j,c] of t.canopies.entries()) {
          const phase = t.x * 5 + t.z + j * 2.7
          const height = c.y + 1.4 + 1.12 * Math.sin(phase) + .89 * Math.cos(phase * 3)
          const canopy = new T.IcosahedronGeometry(1, 2)
          const verts = canopy.attributes.position
          for (let i=0; i<verts.count; i++) {
            const x=verts.getX(i), y=verts.getY(i), z=verts.getZ(i)
            const lobes=1+.16*Math.sin(7*x+phase)*Math.cos(8*z-y*4)+.06*Math.cos(11*y+x*5)
            verts.setXYZ(i, x*lobes*2.48, y*lobes*1.66, z*lobes*2.29)
          }
          canopy.computeVertexNormals()
          const green = new T.Color(0x376932).multiplyScalar(.6+(height-3)*.17)
          mesh(tree, canopy, green, c.x, height, c.z)
          rootBranch(tree, [new V(0,2,0),new V(c.x*.46,3.3,c.z*.62),new V(c.x,height,c.z)], .27)
        }
      }
    }

    const { pearls: pearlPositions, finish } = getUnderwaterRoute(stage)
    const pearls = pearlPositions.map(position => {
      const pearl = mesh(root, new T.SphereGeometry(0.19, 28, 18), 0xffed91, position.x, position.y, position.z, false)
      const spark = glow(pearl, 0, 0, 0, 1.72, 0xffad26)
      return { pearl, spark }
    })

    // Pre-allocated output array per stage (zero per-frame slice/map allocations!).
    const outPoints = []
    return { root, pearls, finish, outPoints }
  })

  return (stage, step, active, t) => {
    for (let i = 0; i < routes.length; i++) {
      routes[i].root.visible = i === stage && (active || biomes[i].terrain === 'mangrove')
    }
    const { pearls, finish, outPoints } = routes[stage]
    outPoints.length = 0
    for (let i = 0; i < pearls.length; i++) {
      const { pearl, spark } = pearls[i]
      const vis = active && i >= step
      pearl.visible = vis
      if (i >= step) outPoints.push(pearl.position)
      const next = i === step
      pearl.scale.setScalar(next ? 1.38 + 0.08 * Math.sin(t * 3.4) : 0.88)
      pearl.material.color.setHex(next ? 0xfff8d4 : 0xffc954)
      spark.material.opacity = next ? 1 : 0.56
    }
    outPoints.push(finish)
    return outPoints
  }
}

export const pearlCount = PEARL_COUNT
