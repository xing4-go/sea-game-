import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Vector3 } from 'three'
import { additionalSpecies, speciesNames, speciesInfo, speciesModel } from './src/species.js'
import { biomes } from './src/biomes.js'
import { oceanDrift } from './src/oceanDrift.js'
import { wave } from './src/paint.js'
import { getUnderwaterRoute, getStarRoute } from './src/routes.js'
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

test('flying fish breach along each star leg even with the boat stopped, then fold and re-enter', () => {
  const route=getStarRoute(3)
  const scene=new Group(), ship=new Group(), update=gliders(scene,()=>{})
  const pod=scene.children[0], lead=pod.children[0]
  const {swell}=biomes[3]
  const height=t=>{
    update(t,true,ship,0,swell,1.5)
    const p=lead.position
    return p.y-wave(p.x,p.z,t,swell)
  }
  for (const [i,star] of route.entries()) {
    ship.position.copy(star)
    const start=7.5*i
    assert.ok(height(start)<0)
    assert.ok(pod.visible && lead.visible)
    assert.ok(lead.position.distanceTo(star)<8)
    const duration=lead.userData.duration
    assert.ok(height(start+.5*duration)>.35)
    const airborne=pod.children.slice(0,-1).filter(f=>f.visible)
    assert.ok(airborne.length>=1 && airborne.length<=3,'default density should launch a small single-flank pod')
    assert.equal(new Set(airborne.map(f=>f.userData.flank)).size,1,'flying fish must never launch on both flanks simultaneously')
    assert.ok(Math.abs(lead.rotation.z)<.1)
    assert.ok(height(start+duration+.05)<0)
    assert.ok(lead.rotation.z<-.4)
    assert.ok(pod.children.at(-1).count>0)
    height(start+duration+.4)
    assert.ok(!lead.visible)
  }
})

test('chapter 1 features coastal seagulls, coastal wrack stays coastal, and chapter 5 has no birds',()=>{
  const scene=new Group(), update=oceanDrift(scene)
  const root=scene.children[0], birds=root.children[0], leaves=root.children[1]
  // Chapter 1: seagulls wheeling above harbour spawn and offshore
  update(0,0,new Vector3(0,3,8))
  assert.ok(birds.visible && birds.count>0,'chapter 1 should have coastal seagulls near harbour')
  update(0,0,new Vector3(300,3,460))
  assert.ok(birds.visible && birds.count>0,'chapter 1 should have coastal seagulls offshore')
  // Chapter 2: coastal wrack and birds
  const eye=new Vector3(300,3,460)
  update(0,1,eye)
  assert.ok(leaves.visible && leaves.count>0)
  // Chapter 4: offshore birds without wrack
  update(1,3,eye)
  assert.ok(birds.visible && birds.count>0)
  assert.ok(!leaves.visible && !leaves.count)
  // Chapter 5 (last chapter): no birds and no wrack
  update(2,4,eye)
  assert.ok(!birds.visible && birds.count===0,'final chapter must have zero birds')
  assert.ok(root.children.slice(1).every(mesh=>!mesh.visible && !mesh.count))
})
