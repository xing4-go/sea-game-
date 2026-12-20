import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3, Matrix4, Line3, Box3 } from 'three'
import { additionalSpecies, speciesModel, speciesNames } from './src/species.js'
import { getUnderwaterRoute, ground, registerAllObstacles } from './src/routes.js'
import { getObstacles, obstacleDistance, syncReefs } from './src/collision.js'
import { getReefs } from './src/offshore.js'
import { biomes } from './src/biomes.js'
import { trackDiver, forEachEcho, nearAnimal, hasCloseContact } from './src/encounters.js'

function sample(bed,visit){
  const matrix=new Matrix4(),p=new Vector3()
  for(const m of bed.children){
    if(!m.visible) continue
    for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,matrix)
      p.setFromMatrixPosition(matrix).add(bed.position)
      visit(m,p,matrix)
    }
  }
}

test('all twelve species keep their swept bodies clear of the seabed, obstacles and pearl corridor',()=>{
  registerAllObstacles()
  const bed=new Group(),step=additionalSpecies(bed)
  const q=new Vector3(),empty=new Group()
  empty.userData.contacts=[]
  for(const [stage,zone] of biomes.entries()){
    bed.position.y=-zone.depth-3
    const {start,pearls,finish}=getUnderwaterRoute(stage)
    const path=[start,...pearls,finish]
    const lines=path.slice(1).map((b,i)=>new Line3(path[i],b))
    const observed=new Set()
    let nearby=0,total=0
    for(let i=0;i<27;i++){
      const player=i<24?pearls[i]:new Vector3(380+i,-zone.depth,220)
      syncReefs(stage,getReefs(stage,player.x,player.z))
      trackDiver(empty,bed,.04)
      step(i*.43,stage,player,player,4.5)
      const echoes=[]
      forEachEcho((p,r)=>echoes.push([p.clone(),r]))
      let index=0
      sample(bed,(m,p)=>{
        observed.add(m.name)
        const [echo,r]=echoes[index++]
        assert.ok(echo.distanceTo(p)<.0001,'sonar reports last resolved position')
        assert.ok(p.y-r>=ground(p.x,p.z)+bed.position.y-.001,m.name+' intersects sand')
        for(const a of getObstacles(stage)){
          if(p.y+r<a.low||p.y-r>a.high||Math.abs(a.x-p.x)>a.extent+r||Math.abs(a.z-p.z)>a.extent+r)continue
          assert.ok(obstacleDistance(p.x,p.y,p.z,a)>=r-.001,m.name+' intersects '+a.kind)
        }
        let gap=Infinity
        for(const line of lines)gap=Math.min(gap,p.distanceTo(line.closestPointToPoint(p,true,q)))
        assert.ok(gap-r>=2,m.name+' obstructs the pearl trail')
        if(stage===4&&i<24){
          total++
          if(gap<7)nearby++
        }
      })
      assert.equal(index,echoes.length)
    }
    assert.deepEqual(observed,new Set(speciesNames[stage]))
    if(stage===4)assert.ok(nearby/total>.65,'deep patrols should stay near the route')
  }
})

test('a passing fin or propeller displaces each species and the player solver sees the resolved pose',()=>{
  registerAllObstacles()
  const bed=new Group(),step=additionalSpecies(bed),swimmer=new Group(),tip=new Group()
  swimmer.add(tip)
  const normal=new Vector3(),vertex=new Vector3()
  for(const [stage,zone] of biomes.entries()){
    bed.position.y=-zone.depth-3
    const eye=getUnderwaterRoute(stage).pearls[10]
    for(const name of speciesNames[stage]){
      swimmer.userData.contacts=[]
      trackDiver(swimmer,bed,.04)
      step(12,stage,eye,eye,2.5)
      let target
      sample(bed,(m,p,matrix)=>{
        if(m.name===name&&matrix.getMaxScaleOnAxis()>.8&&(!target||eye.distanceTo(p)<eye.distanceTo(target)))target=p.clone()
      })
      assert.ok(target,name)
      swimmer.position.copy(target)
      swimmer.userData.contacts=[[swimmer,0,.38],[tip,0,.19]]
      tip.position.z=stage===4?.64:1.12
      trackDiver(swimmer,bed,.04)
      step(12.01,stage,swimmer.position,eye,2.5)
      let closest=Infinity,contact=0
      sample(bed,(m,p,matrix)=>{
        if(m.name!==name||p.distanceTo(target)>3)return
        closest=Math.min(closest,p.distanceTo(target))
        contact=Math.max(contact,nearAnimal(p,.03,normal))
        const positions=m.geometry.attributes.position
        for(let i=0;i<positions.count;i++){
          vertex.fromBufferAttribute(positions,i).applyMatrix4(matrix).add(bed.position)
          assert.ok(vertex.distanceTo(target)>.38,name+' entered hull')
          assert.ok(vertex.distanceTo(tip.getWorldPosition(normal))>.19,name+' entered tip')
        }
      })
      assert.ok(closest>.38&&closest<2.5,name+' should move aside and remain visible')
      assert.ok(contact>0&&hasCloseContact(),name+' has no response in the player solver')
    }
  }
})

test('abyssal profiles are legible at the edge of the headlight beam',()=>{
  for(const [name,min] of [['乌贼',1],['鮟鱇鱼',.65]]){
    const bounds=new Box3().setFromObject(speciesModel(name))
    assert.ok(bounds.max.x-bounds.min.x>=min)
  }
})

