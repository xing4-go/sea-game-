import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Vector3 } from 'three'
import { additionalSpecies, speciesNames, speciesInfo, speciesModel } from './src/species.js'
import { biomes } from './src/biomes.js'
import { getUnderwaterRoute } from './src/routes.js'
import { gliders } from './src/gliders.js'

test('the twelve new species have distinct journal models and valid dimensions', () => {
  const names=speciesNames.flat()
  assert.equal(new Set(names).size,12)
  for(const name of names) {
    assert.ok(speciesInfo[name]?.length)
    const specimen=speciesModel(name)
    specimen.userData.animate(1,.5)
    const bounds=new Box3().setFromObject(specimen)
    const size=bounds.getSize(new Vector3())
    assert.ok(size.x>.1 && size.x<3 && size.y>0 && size.z>0, name)
  }
})

test('animal batches follow chapter, observer, and population without exceeding capacity', () => {
  const bed=new Group(), update=additionalSpecies(bed)
  for (const [stage,zone] of biomes.entries()) {
    bed.position.y=-zone.depth-3
    const path=getUnderwaterRoute(stage).pearls
    const visible=new Set()
    for (let i=0;i<path.length;i++) {
      const observer=path[i]
      update(stage*30+i,stage,observer,observer,4.5)
      for(const mesh of bed.children) {
        if (!mesh.visible || !mesh.count) continue
        visible.add(mesh.name)
        assert.ok(mesh.count<=mesh.instanceMatrix.count)
        const entries=mesh.instanceMatrix.array.subarray(0,16*mesh.count)
        assert.ok(entries.every(Number.isFinite))
      }
    }
    assert.deepEqual(visible,new Set(speciesNames[stage]))
  }
})

test('bow wake launches flying fish and a tack cannot move an airborne school', () => {
  const scene=new Group(), ship=new Group(), seen=new Set()
  const update=gliders(scene,name=>seen.add(name))
  update(0,true,ship,0,1,1.5)
  const pod=scene.children[0]
  assert.ok(!pod.visible)
  update(1,true,ship,5,1,1.5)
  update(1.45,true,ship,5,1,1.5)
  assert.ok(pod.visible && seen.has('飞鱼'))
  const position=pod.children[0].position.clone()
  ship.rotation.y=2
  ship.position.set(51,0,21)
  update(1.46,true,ship,5,1,1.5)
  assert.ok(pod.children[0].position.distanceTo(position)<.2)
  update(2,false,ship,5,1,1.5)
  assert.ok(!pod.visible)
})
