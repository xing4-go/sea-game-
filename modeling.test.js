import { test } from 'node:test'
import { bankDistance } from './src/estuary.js'
import assert from 'node:assert/strict'
import { Group, Matrix4, ShaderLib, Vector3 } from 'three'
import { createSub, fitBoat } from './src/vehicles.js'
import { diver } from './src/motion.js'
import { boat, landscape, reef } from './src/world.js'
import { PBR_TIERS } from './src/craft.js'
import { wildlife, school } from './src/animals.js'
import { marineLife } from './src/life.js'
import { seabed } from './src/seabed.js'
import { trail } from './src/trail.js'
import { ground, getSurfaceLandmarkLayout, getWreckLayout } from './src/routes.js'
import { biomes } from './src/biomes.js'

function countMeshes(root) {
  let n = 0
  root.traverse(obj => {
    if (obj.isMesh) n++
  })
  return n
}

test('Submarine: mist is sole direct ShaderMaterial child, Fresnel dome & interior cockpit exist inside body, draw calls <= 18', () => {
  const sub = createSub(new Group())
  const directShaders = sub.children.filter(m => m.material?.isShaderMaterial)
  assert.equal(directShaders.length, 1, 'mist must be the ONLY direct ShaderMaterial child of sub')
  const mist = directShaders[0]
  assert.equal(sub.userData.lamp.distance, 9)
  sub.userData.setLamp(false)
  assert.equal(sub.userData.lamp.visible, false)
  assert.equal(mist.visible, false)
  sub.userData.setLamp(true)
  assert.equal(sub.userData.lamp.visible, true)
  assert.equal(mist.visible, true)

  // Transparent Fresnel acrylic bow dome lives inside body (not direct child of sub)
  const { body, dome } = sub.userData
  assert.ok(body && dome)
  assert.equal(dome.parent, body)
  assert.equal(dome.material.isShaderMaterial, true)
  assert.equal(dome.material.transparent, true)
  assert.equal(dome.material.userData.isFresnelGlass, true)

  // Multi-tier PBR materials exist inside body (metal + enamel + neoprene) + cabin fill PointLight
  const tiers = new Set()
  let hasCabinLight = false
  body.traverse(o => {
    if (o.isMesh && o.userData.pbrTier) tiers.add(o.userData.pbrTier)
    if (o.isPointLight) hasCabinLight = true
  })
  assert.ok(tiers.has('metal') && tiers.has('enamel') && tiers.has('neoprene'), `expected metal/enamel/neoprene tiers, got ${[...tiers]}`)
  assert.ok(hasCabinLight, 'expected warm cabin fill PointLight inside body for cockpit visibility')

  const meshes = countMeshes(sub)
  assert.ok(meshes <= 18, `submarine draw calls ${meshes} exceeded budget 18`)
})

test('Submarine: animate supports 2-arg and 4-arg calls, deflects rudder/hydroplanes/gimbals and drives differential rotors', () => {
  const sub = createSub(new Group())
  const { rudder, hydroplanes, pods, rotors, arms } = sub.userData

  // 2-arg backward compatibility
  const p2 = sub.userData.animate(0.016, 3)
  assert.ok(Number.isFinite(p2) && p2 > 0)
  assert.ok(Math.abs(Math.abs(rotors[0].rotation.z) - Math.abs(rotors[1].rotation.z)) < 1e-6)

  // 4-arg articulation with turn & pitch (exact hydrodynamic sign verification)
  for (let i = 0; i < 12; i++) {
    sub.userData.animate(0.016, 3, 0.6, 0.35)
  }
  // Positive turn (right) -> rudder trailing edge deflects starboard (+X -> rotation.y > 0)
  assert.ok(rudder.rotation.y > 0.1 && rudder.rotation.y <= 0.42, `expected rudder.rotation.y in (0.1, 0.42], got ${rudder.rotation.y}`)
  // Positive pitch (climb / nose up) -> stern hydroplane trailing edge lifts +Y (rotation.x < 0)
  assert.ok(hydroplanes.rotation.x < -0.08 && hydroplanes.rotation.x >= -0.38, `expected hydroplanes.rotation.x in [-0.38, -0.08), got ${hydroplanes.rotation.x}`)
  assert.ok(Math.abs(pods[0].rotation.x) > 0.05 && Math.abs(pods[0].rotation.x) <= 0.24)
  assert.equal(pods[0].rotation.x, pods[1].rotation.x)
  // Differential RPM on turn: port rotor spins faster than starboard on positive turn
  assert.ok(Math.abs(rotors[0].rotation.z) > Math.abs(rotors[1].rotation.z) + 0.05)
  // Manipulator arms present and finite
  assert.equal(arms.length, 2)
  assert.ok(Number.isFinite(arms[0].rotation.x) && Number.isFinite(arms[1].rotation.x))
})

test('Diver: inner rig breathing bob never drifts root.position.y, knee flex is anatomical, finTip lags, contacts.at(-1) moves, draw calls <= 18', () => {
  const swimmer = diver(new Group())
  const { rig, visor, limbs } = swimmer.userData
  assert.ok(rig && visor && limbs.length === 2)
  assert.equal(visor.material.isShaderMaterial, true)
  assert.equal(visor.material.transparent, true)
  assert.equal(visor.material.userData.isFresnelGlass, true)

  const meshes = countMeshes(swimmer)
  assert.ok(meshes <= 18, `diver draw calls ${meshes} exceeded budget 18`)

  // Repeated calm hover animation must NEVER cumulatively mutate root.position.y
  swimmer.position.set(0, -5, 0)
  let maxRigBob = 0
  for (let i = 0; i < 200; i++) {
    swimmer.userData.animate(0.04, 0)
    assert.equal(swimmer.position.y, -5, 'root.position.y must never drift during breathing bob')
    maxRigBob = Math.max(maxRigBob, Math.abs(rig.position.y))
  }
  assert.ok(maxRigBob > 0.015 && maxRigBob <= 0.035, `expected calm rig breathing bob, got ${maxRigBob}`)

  // 4-arg cruise animation: anatomical knee flex in [-0.74, -0.04], elastic finTip phase lag, animated contact probe
  const [finNode, zOff, radius] = swimmer.userData.contacts.at(-1)
  assert.ok(radius >= 0.20, `expected fin contact radius >= 0.20, got ${radius}`)

  const tipA = new Vector3()
  const tipB = new Vector3()
  let maxFinTipFlex = 0
  let maxTipDelta = 0
  swimmer.updateMatrixWorld(true)
  tipA.set(0, 0, zOff).applyMatrix4(finNode.matrixWorld)

  for (let i = 0; i < 60; i++) {
    swimmer.userData.animate(0.04, 4, 0.45, 0.25)
    swimmer.updateMatrixWorld(true)
    tipB.set(0, 0, zOff).applyMatrix4(finNode.matrixWorld)
    maxTipDelta = Math.max(maxTipDelta, tipB.distanceTo(tipA))
    tipA.copy(tipB)
    for (const { knee, finTip } of limbs) {
      assert.ok(knee.rotation.x >= -0.7401 && knee.rotation.x <= -0.0399,
        `non-anatomical knee bend ${knee.rotation.x}`)
      maxFinTipFlex = Math.max(maxFinTipFlex, Math.abs(finTip.rotation.x))
    }
  }
  assert.ok(maxFinTipFlex > 0.25, `expected elastic finTip whip flex, got ${maxFinTipFlex}`)
  assert.ok(maxTipDelta > 0.02, `expected animated contacts.at(-1) motion, got ${maxTipDelta}`)
})

test('Sailboat + Helmsman: lofted hull, 1-arg & 3-arg billow, 2-bone elbow IK solver without NaN, combined draw calls <= 18', () => {
  const ship = boat(new Group())
  const trimBoat = fitBoat(ship)

  const meshes = countMeshes(ship)
  assert.ok(meshes <= 18, `boat + helmsman combined draw calls ${meshes} exceeded budget 18`)

  // Verify multi-tier PBR materials exist (wood + metal + cloth) and Fresnel lantern glass exists
  const tiers = new Set()
  let hasGlass = false
  ship.traverse(o => {
    if (o.isMesh && o.userData.pbrTier) tiers.add(o.userData.pbrTier)
    if (o.isMesh && o.material?.userData?.isFresnelGlass) hasGlass = true
  })
  assert.ok(tiers.has('wood') && tiers.has('metal') && tiers.has('cloth'), `expected wood/metal/cloth tiers, got ${[...tiers]}`)
  assert.ok(hasGlass, 'expected Fresnel lantern glass shader material on boat')

  // 1-arg backward compatible billow(t) and 3-arg billow(t, turn, speed)
  ship.userData.billow(1.0)
  const boomBefore = ship.userData.boomRig.rotation.y
  for (let i = 0; i < 15; i++) {
    ship.userData.billow(1.0 + i * 0.04, 0.8, 8)
  }
  assert.ok(Number.isFinite(ship.userData.boomRig.rotation.y))
  assert.ok(Math.abs(ship.userData.boomRig.rotation.y - boomBefore) > 0.05, 'expected boom to sheet with turn')

  // Verify 2-bone analytical elbow IK across full helm sweep [-1.2, +1.2] without NaN or telescoping
  const { upperArm, forearm, elbowPos, wristPos } = ship.userData.helmsman
  for (const turn of [-1.2, -0.6, 0, 0.4, 1.2]) {
    trimBoat(1.0, turn, false)
    assert.ok(Number.isFinite(elbowPos.x) && Number.isFinite(elbowPos.y) && Number.isFinite(elbowPos.z))
    assert.ok(Number.isFinite(wristPos.x) && Number.isFinite(wristPos.y) && Number.isFinite(wristPos.z))
    assert.ok(Number.isFinite(upperArm.quaternion.x) && Number.isFinite(forearm.quaternion.x))
    // Upper arm has fixed length L1 = 0.29 (no single-cylinder telescoping!)
    const seg1 = upperArm.position.distanceTo(elbowPos)
    assert.ok(Math.abs(seg1 - 0.29) < 0.005, `expected rigid upperArm length ~0.29, got ${seg1}`)
    // Elbow should bend naturally away from the straight shoulder->wrist line
    const direct = upperArm.position.distanceTo(wristPos)
    const seg2 = elbowPos.distanceTo(wristPos)
    assert.ok(seg1 + seg2 > direct + 0.01, 'expected genuine bent 2-bone elbow geometry')
  }

  // Verify swim mode hides helmsman cleanly
  trimBoat(1.0, 0.4, true)
  assert.equal(ship.userData.helmsman.sailor.visible, false)
})

// ============================================================================
// Round M2: Marine Creatures 3D Anatomical Realism Evolution Tests
// ============================================================================

function makeMockStandardShader() {
  return {
    uniforms: {},
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader
  }
}

function assertNoInvertedSmoothstep(glsl, label) {
  const re = /smoothstep\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g
  let m
  while ((m = re.exec(glsl)) !== null) {
    const a = Number(m[1])
    const b = Number(m[2])
    assert.ok(a < b, `${label} has inverted GLSL smoothstep(${a}, ${b}, ...) which is UB in GLSL ES 3.00`)
  }
}

function assertPreservesStandardAnchors(shader, label) {
  for (const anchor of ['#include <begin_vertex>', '#include <project_vertex>', '#include <fog_vertex>']) {
    assert.ok(shader.vertexShader.includes(anchor), `${label} vertex shader deleted ${anchor}`)
  }
  for (const anchor of ['#include <color_fragment>', '#include <emissivemap_fragment>', '#include <opaque_fragment>', '#include <fog_fragment>']) {
    assert.ok(shader.fragmentShader.includes(anchor), `${label} fragment shader deleted ${anchor}`)
  }
  assertNoInvertedSmoothstep(shader.vertexShader, `${label} vertex`)
  assertNoInvertedSmoothstep(shader.fragmentShader, `${label} fragment`)
}

test('M2 Craft PBR Tiers: organic skin, keratin, and scales tiers exist with expected roughness/metalness', () => {
  assert.deepEqual(PBR_TIERS.skin, { roughness: 0.42, metalness: 0.06 })
  assert.deepEqual(PBR_TIERS.keratin, { roughness: 0.34, metalness: 0.08 })
  assert.deepEqual(PBR_TIERS.scales, { roughness: 0.26, metalness: 0.22 })
})

test('M2 Wildlife, School & MarineLife: construct & animate cleanly across all 5 biomes with zero NaN and strict draw-call budgets', () => {
  const bed = new Group()
  const stepWildlife = wildlife(bed)
  const stepSchool = school(bed)
  const stepLife = marineLife(bed)
  const player = new Vector3(0, -6, -20)

  // Step through all 5 biomes across multiple frames
  for (let b = 0; b < biomes.length; b++) {
    const zone = biomes[b]
    for (let k = 0; k < 8; k++) {
      const t = 0.5 + b * 2.0 + k * 0.05
      stepWildlife(t, zone, player)
      stepSchool(t, zone, player)
      stepLife(t, zone, player)
    }
  }

  // Locate each species group inside bed
  let whaleGroup = null
  let turtleGroup = null
  const dragons = []
  const mantas = []
  const jellies = []
  let shoalMesh = null

  bed.traverse(o => {
    if (o.userData.whaleRig) whaleGroup = o
    if (o.userData.turtleRig) turtleGroup = o
    if (o.userData.dragonRig) dragons.push(o)
    if (o.userData.mantaRig) mantas.push(o)
    if (o.userData.jellyRig) jellies.push(o)
    if (o.isInstancedMesh && o.userData.pbrTier === 'scales') shoalMesh = o
  })

  assert.ok(whaleGroup, 'whale group must exist')
  assert.ok(turtleGroup, 'turtle group must exist')
  assert.equal(dragons.length, 10, 'expected 5 leafy seadragons + 5 seahorses')
  assert.equal(mantas.length, 5, 'expected 5 manta rays')
  assert.equal(jellies.length, 24, 'expected 24 golden jellyfish')
  assert.ok(shoalMesh && shoalMesh.isInstancedMesh, 'expected 1 InstancedMesh school')

  // Strict draw-call budgets
  const whaleDC = countMeshes(whaleGroup)
  const turtleDC = countMeshes(turtleGroup)
  const mantaDC = countMeshes(mantas[0])
  const seahorseDC = countMeshes(dragons.find(d => !d.userData.dragonRig.leafy))
  const seadragonDC = countMeshes(dragons.find(d => d.userData.dragonRig.leafy))
  assert.ok(whaleDC <= 6, `whale draw calls ${whaleDC} exceeded budget 6`)
  assert.ok(turtleDC <= 6, `turtle draw calls ${turtleDC} exceeded budget 6`)
  assert.ok(mantaDC <= 2, `manta draw calls ${mantaDC} exceeded budget 2`)
  assert.ok(seahorseDC <= 2, `seahorse draw calls ${seahorseDC} exceeded budget 2`)
  assert.ok(seadragonDC <= 2, `seadragon draw calls ${seadragonDC} exceeded budget 2`)

  // Built-in MeshStandardMaterial guarantees (NO ShaderMaterial on school, jellyfish, manta, whale, turtle, dragon)
  assert.equal(shoalMesh.material.isMeshStandardMaterial, true, 'school must use built-in MeshStandardMaterial')
  assert.ok(!shoalMesh.material.isShaderMaterial, 'school must NOT use ShaderMaterial')
  const { cap, inner, strands } = jellies[0].userData.jellyRig
  assert.equal(cap.material.isMeshStandardMaterial, true, 'jellyfish bell must use built-in MeshStandardMaterial')
  assert.equal(inner.material.isMeshStandardMaterial, true, 'jellyfish gonads must use built-in MeshStandardMaterial')
  assert.equal(strands.material.isMeshStandardMaterial, true, 'jellyfish tentacles must use built-in MeshStandardMaterial')
  assert.ok(!cap.material.isShaderMaterial && !strands.material.isShaderMaterial)

  // Verify zero NaN coordinates on all animated meshes
  bed.traverse(o => {
    assert.ok(Number.isFinite(o.position.x) && Number.isFinite(o.position.y) && Number.isFinite(o.position.z))
    assert.ok(Number.isFinite(o.rotation.x) && Number.isFinite(o.rotation.y) && Number.isFinite(o.rotation.z))
    if (o.isMesh && o.geometry?.attributes?.position) {
      const p = o.geometry.attributes.position
      for (let i = 0; i < Math.min(p.count, 32); i++) {
        assert.ok(Number.isFinite(p.getX(i)) && Number.isFinite(p.getY(i)) && Number.isFinite(p.getZ(i)))
      }
    }
  })
})

test('M2 Shaders: school & jellyfish onBeforeCompile hooks preserve all standard #include anchors and unique cache keys', () => {
  const bed = new Group()
  school(bed)
  marineLife(bed)

  let shoalMat = null
  let jellyBellMat = null
  let jellyStrandMat = null
  bed.traverse(o => {
    if (o.isInstancedMesh && o.userData.pbrTier === 'scales') shoalMat = o.material
    if (o.userData.jellyRig) {
      jellyBellMat = o.userData.jellyRig.cap.material
      jellyStrandMat = o.userData.jellyRig.strands.material
    }
  })

  assert.ok(shoalMat && jellyBellMat && jellyStrandMat)
  const keys = new Set([
    shoalMat.customProgramCacheKey(),
    jellyBellMat.customProgramCacheKey(),
    jellyStrandMat.customProgramCacheKey()
  ])
  assert.equal(keys.size, 3, 'every custom onBeforeCompile material must have a unique customProgramCacheKey')

  // School shader check
  const schoolShader = makeMockStandardShader()
  shoalMat.onBeforeCompile(schoolShader)
  assertPreservesStandardAnchors(schoolShader, 'school')
  assert.ok(schoolShader.vertexShader.includes('fishData.y'), 'school wave phase must follow the stable fish identity after draw compaction')
  assert.ok(!schoolShader.vertexShader.includes('instanceMatrix[3].x'), 'school must NOT key phase to moving instanceMatrix[3].x')
  assert.ok(schoolShader.fragmentShader.includes('totalEmissiveRadiance'), 'lanternfish must emit photophores via totalEmissiveRadiance')

  // Jellyfish bell Fresnel shader check
  const bellShader = makeMockStandardShader()
  jellyBellMat.onBeforeCompile(bellShader)
  assertPreservesStandardAnchors(bellShader, 'jellyfish bell')
  assert.ok(bellShader.fragmentShader.includes('bFresnel'), 'jellyfish bell must compute view-space Fresnel rim glow')

  // Jellyfish tentacles sway shader check
  const strandShader = makeMockStandardShader()
  jellyStrandMat.onBeforeCompile(strandShader)
  assertPreservesStandardAnchors(strandShader, 'jellyfish tentacles')
  assert.ok(strandShader.vertexShader.includes('modelMatrix[3].x'), 'jellyfish tentacles must offset sway phase per instance')
})

test('M2 Whale & Turtle Kinematics: shoulder-pivoted flippers stay anchored, whale 3-segment tail propagates phase-lagged wave, probes match matrixWorld', () => {
  const bed = new Group()
  const stepWildlife = wildlife(bed)
  const player = new Vector3(0, -10, -25)

  let whaleGroup = null
  let turtleGroup = null
  bed.traverse(o => {
    if (o.userData.whaleRig) whaleGroup = o
    if (o.userData.turtleRig) turtleGroup = o
  })

  // --- Whale shoulder anchoring & 3-segment traveling wave ---
  const { flippers, peduncle, tailMid, flukeGroup, profile } = whaleGroup.userData.whaleRig
  assert.equal(flippers.length, 2)
  assert.equal(tailMid.parent, peduncle)
  assert.equal(flukeGroup.parent, tailMid)

  const shoulderPos0 = flippers[0].position.clone()
  const rootLocal = new Vector3(0, 0, 0)
  const tipLocal = new Vector3(-3.0, 0, 1.7)
  const rootPos = new Vector3()
  const tipPos = new Vector3()
  let maxTipSweep = 0
  let prevTipY = null
  let phaseDiffObserved = false

  for (let i = 0; i < 60; i++) {
    stepWildlife(0.2 + i * 0.06, biomes[3], player)
    // Flipper shoulder pivot stays fixed at shoulder socket
    rootPos.copy(rootLocal).applyQuaternion(flippers[0].quaternion).add(flippers[0].position)
    assert.ok(rootPos.distanceTo(shoulderPos0) < 1e-6, 'whale flipper root must stay anchored at shoulder socket')
    tipPos.copy(tipLocal).applyQuaternion(flippers[0].quaternion).add(flippers[0].position)
    if (prevTipY !== null) maxTipSweep = Math.max(maxTipSweep, Math.abs(tipPos.y - prevTipY))
    prevTipY = tipPos.y

    // Verify 3-segment phase-lagged wave (distal segments are not locked in-phase with peduncle)
    if (Math.abs(peduncle.rotation.x - flukeGroup.rotation.x) > 0.08) phaseDiffObserved = true
  }
  assert.ok(maxTipSweep > 0.02, 'whale flipper tips must sweep across stroke cycle')
  assert.ok(phaseDiffObserved, 'whale 3-segment tail must propagate a phase-lagged traveling wave')

  // Verify zero-alloc fluke collision probes match Three.js matrixWorld transform accurately
  whaleGroup.updateMatrixWorld(true)
  const invWhale = whaleGroup.matrixWorld.clone().invert()
  const flukeCenterProbe = profile[profile.length - 7] // [0, y, z, 0.56] at fluke local (0, 0, 0.35)
  const expectedLocal = new Vector3(0, 0, 0.35).applyMatrix4(flukeGroup.matrixWorld).applyMatrix4(invWhale)
  assert.ok(
    Math.hypot(flukeCenterProbe[0] - expectedLocal.x, flukeCenterProbe[1] - expectedLocal.y, flukeCenterProbe[2] - expectedLocal.z) < 1e-4,
    'whale dynamic fluke probe must match exact 3-joint kinematic chain'
  )

  // --- Turtle shoulder anchoring, hydrodynamic feathering pitch & multi-tier PBR ---
  const { body: tBody, frontFins, rearFins, shape: tShape } = turtleGroup.userData.turtleRig
  assert.equal(frontFins.length, 2)
  assert.equal(rearFins.length, 2)
  const tTiers = new Set()
  tBody.traverse(o => { if (o.isMesh && o.userData.pbrTier) tTiers.add(o.userData.pbrTier) })
  assert.ok(tTiers.has('keratin') && tTiers.has('skin'), `expected keratin & skin tiers on turtle, got ${[...tTiers]}`)
  assert.ok(tShape.some(p => p[4] === frontFins[0]) && tShape.some(p => p[4] === frontFins[1]), 'turtle probes must bind live front flipper joints')

  const tShoulder0 = frontFins[0].position.clone()
  let minFeather = 99, maxFeather = -99
  for (let i = 0; i < 60; i++) {
    stepWildlife(0.1 + i * 0.05, biomes[0], player)
    rootPos.copy(rootLocal).applyQuaternion(frontFins[0].quaternion).add(frontFins[0].position)
    assert.ok(rootPos.distanceTo(tShoulder0) < 1e-6, 'turtle flipper root must stay anchored at shoulder socket')
    minFeather = Math.min(minFeather, frontFins[0].rotation.x)
    maxFeather = Math.max(maxFeather, frontFins[0].rotation.x)
  }
  assert.ok(minFeather < -0.20 && maxFeather > 0.12, `expected turtle hydrodynamic feathering pitch [-0.36..+0.24], got [${minFeather}, ${maxFeather}]`)
})

test('M2 Manta, Seadragon/Seahorse & School 3D Geometry: closed 3D airfoil thickness, distinct seahorse vs horizontal seadragon, 3D fish fins', () => {
  const bed = new Group()
  const stepWildlife = wildlife(bed)
  const stepLife = marineLife(bed)
  school(bed)
  const player = new Vector3(0, -10, -25)

  // Step manta in wreck biome
  stepLife(1.2, biomes[3], player)
  let mantaBody = null
  let seahorse = null
  let seadragon = null
  let shoalMesh = null
  bed.traverse(o => {
    if (o.userData.mantaRig && !mantaBody) mantaBody = o
    if (o.userData.dragonRig && !o.userData.dragonRig.leafy && !seahorse) seahorse = o
    if (o.userData.dragonRig && o.userData.dragonRig.leafy && !seadragon) seadragon = o
    if (o.isInstancedMesh && o.userData.pbrTier === 'scales') shoalMesh = o
  })

  // Manta closed 3D airfoil volume (top & bottom surfaces separated by airfoil thickness)
  const wingGeo = mantaBody.userData.mantaWing
  const pos = wingGeo.attributes.position
  const half = pos.count / 2
  let maxThick = 0
  for (let i = 0; i < half; i++) {
    maxThick = Math.max(maxThick, pos.getY(i) - pos.getY(i + half))
  }
  assert.ok(maxThick > 0.30, `expected closed 3D manta airfoil thickness > 0.30m, got ${maxThick}`)
  assert.ok(Math.abs(mantaBody.rotation.x) > 0.01, 'expected manta climb/descent pitch rotation.x')

  // Distinct upright Seahorse vs horizontal Leafy Seadragon bounding proportions
  seahorse.userData.dragonRig.bodyMesh.geometry.computeBoundingBox()
  seadragon.userData.dragonRig.bodyMesh.geometry.computeBoundingBox()
  const shSize = new Vector3()
  const sdSize = new Vector3()
  seahorse.userData.dragonRig.bodyMesh.geometry.boundingBox.getSize(shSize)
  seadragon.userData.dragonRig.bodyMesh.geometry.boundingBox.getSize(sdSize)
  assert.ok(shSize.y > shSize.x * 1.5, `seahorse must be upright (y > 1.5*x), got x=${shSize.x}, y=${shSize.y}`)
  assert.ok(sdSize.x > sdSize.y * 1.5, `leafy seadragon must be horizontal (x > 1.5*y), got x=${sdSize.x}, y=${sdSize.y}`)
  assert.ok(sdSize.z > 0.16, `leafy seadragon must have 3D asymmetric projecting kelp leaves in Z, got z=${sdSize.z}`)

  // Dorsal fin flutter check
  stepWildlife(0.5, biomes[1], player)
  const finA = seadragon.userData.dragonRig.dorsalFin.rotation.y
  stepWildlife(0.62, biomes[1], player)
  const finB = seadragon.userData.dragonRig.dorsalFin.rotation.y
  assert.ok(Math.abs(finB - finA) > 0.05, 'seadragon dorsal fin must flutter across frames')

  // School fish 3D geometry includes all anatomical fin parts (aPart 0..4) & 3D pectoral Z-span
  const fishGeo = shoalMesh.geometry
  const aPart = fishGeo.attributes.aPart
  assert.ok(aPart, 'school fish geometry must have aPart attribute')
  const parts = new Set()
  for (let i = 0; i < aPart.count; i++) parts.add(aPart.getX(i))
  for (const id of [0, 1, 2, 3, 4]) assert.ok(parts.has(id), `missing fish anatomical part id ${id}`)
  fishGeo.computeBoundingBox()
  const fishSize = new Vector3()
  fishGeo.boundingBox.getSize(fishSize)
  assert.ok(fishSize.z > 0.35, `expected swept 3D pectoral fins along ±Z (> 0.35), got z=${fishSize.z}`)

  // Outward winding verification: strictly positive signed volume on every closed procedural loft
  function signedVolume(geo) {
    const p = geo.attributes.position
    const idx = geo.index
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), cross = new Vector3()
    let vol = 0
    const tris = idx ? idx.count / 3 : p.count / 3
    for (let t = 0; t < tris; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2
      a.fromBufferAttribute(p, i0)
      b.fromBufferAttribute(p, i1)
      c.fromBufferAttribute(p, i2)
      cross.crossVectors(b, c)
      vol += a.dot(cross) / 6
    }
    return vol
  }

  let whaleGroup = null, turtleGroup = null, jelly = null
  bed.traverse(o => {
    if (o.userData.whaleRig) whaleGroup = o
    if (o.userData.turtleRig) turtleGroup = o
    if (o.userData.jellyRig && !jelly) jelly = o
  })
  assert.ok(signedVolume(whaleGroup.userData.whaleRig.torso.children[0].geometry) > 10, 'whale torso must have outward winding')
  assert.ok(signedVolume(whaleGroup.userData.whaleRig.flippers[0].children[0].geometry) > 0.1, 'whale left flipper must have outward winding')
  assert.ok(signedVolume(whaleGroup.userData.whaleRig.flippers[1].children[0].geometry) > 0.1, 'whale right flipper must have outward winding')
  assert.ok(signedVolume(whaleGroup.userData.whaleRig.flukeGroup.children[0].geometry) > 0.1, 'whale fluke must have outward winding')
  for (const m of turtleGroup.userData.turtleRig.body.children) {
    assert.ok(signedVolume(m.geometry) > 0.01, `turtle body (${m.userData.pbrTier}) must have outward winding`)
  }
  assert.ok(signedVolume(mantaBody.userData.mantaRig.sheet.geometry) > 0.5, 'manta wing must have outward winding')
  // Jellyfish bell normals must point outward from dome center (y = 0.2)
  const bellGeo = jelly.userData.jellyRig.cap.geometry
  const bp = bellGeo.attributes.position
  const bn = bellGeo.attributes.normal
  const vTmp = new Vector3(), nTmp = new Vector3()
  let outwardCount = 0
  for (let i = 0; i < bp.count; i++) {
    vTmp.fromBufferAttribute(bp, i)
    vTmp.y -= 0.1
    nTmp.fromBufferAttribute(bn, i)
    if (vTmp.dot(nTmp) > 0) outwardCount++
  }
  assert.ok(outwardCount / bp.count > 0.95, `jellyfish bell normals must point outward (>95%), got ${(outwardCount / bp.count * 100).toFixed(1)}%`)

  // Regression assertions: whale torso-to-peduncle radial continuity, closed dome caps, tailMid-to-fluke fit,
  // and whale & turtle eyes strictly protruding beyond head surfaces at eye z.
  function sliceBounds(pos, zMin, zMax, yOff = 0, zOff = 0) {
    let maxX = 0, maxY = -99, minY = 99, minR = 99
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) + zOff
      if (z < zMin || z > zMax) continue
      const x = Math.abs(pos.getX(i))
      const y = pos.getY(i) + yOff
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
      minY = Math.min(minY, y)
      minR = Math.min(minR, Math.hypot(x, y - yOff))
    }
    return { maxX, maxY, minY, minR }
  }

  const wTorsoPos = whaleGroup.userData.whaleRig.torso.children[0].geometry.attributes.position
  const wPedPos = whaleGroup.userData.whaleRig.peduncle.children[0].geometry.attributes.position
  const wMidPos = whaleGroup.userData.whaleRig.tailMid.children[0].geometry.attributes.position
  const wTorsoJoint = sliceBounds(wTorsoPos, 1.40, 1.56)
  const wPedJoint = sliceBounds(wPedPos, 1.40, 1.56, 0.02, 1.45)
  assert.ok(Math.abs(wTorsoJoint.maxX - wPedJoint.maxX) < 0.06, `whale torso-peduncle rx mismatch: ${wTorsoJoint.maxX} vs ${wPedJoint.maxX}`)
  assert.ok(Math.abs(wTorsoJoint.maxY - wPedJoint.maxY) < 0.08, `whale torso-peduncle dorsal ry mismatch: ${wTorsoJoint.maxY} vs ${wPedJoint.maxY}`)
  assert.ok(Math.abs(wTorsoJoint.minY - wPedJoint.minY) < 0.08, `whale torso-peduncle ventral ry mismatch: ${wTorsoJoint.minY} vs ${wPedJoint.minY}`)
  assert.ok(sliceBounds(wTorsoPos, 1.68, 1.80).minR < 0.03, 'whale torso rear dome cap must close cleanly')
  assert.ok(sliceBounds(wPedPos, 1.20, 1.26, 0.02, 1.45).minR < 0.02, 'whale peduncle front dome cap must close cleanly')
  const wMidAft = sliceBounds(wMidPos, 4.40, 4.55, 0.02, 3.00)
  assert.ok(wMidAft.maxY <= 0.20 && Math.abs(wMidAft.minY) <= 0.20, `whale tailMid aft must fit inside fluke root (<=0.20), got [${wMidAft.minY}, ${wMidAft.maxY}]`)

  // Whale eye at z = -3.05 (head surface x ≈ 1.548) & turtle eye at z = -0.716 (skull surface x ≈ 0.122) must protrude outside head
  const wEyeSlice = sliceBounds(wTorsoPos, -3.08, -3.02)
  assert.ok(wEyeSlice.maxX > 1.60, `whale eye & brow must protrude outside head surface (~1.548), got maxX=${wEyeSlice.maxX}`)
  const tSkinMesh = turtleGroup.userData.turtleRig.body.children.find(m => m.userData.pbrTier === 'skin')
  const tEyeSlice = sliceBounds(tSkinMesh.geometry.attributes.position, -0.73, -0.70)
  assert.ok(tEyeSlice.maxX > 0.135, `turtle bilateral eyes must protrude outside skull surface (~0.122), got maxX=${tEyeSlice.maxX}`)
})

// ============================================================================
// Round M3: Ecosystem, Botanical & Architectural 3D Realism Evolution Tests
// ============================================================================

function makeMockBasicShader() {
  return {
    uniforms: {},
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader
  }
}

function assertPreservesBasicAnchors(shader, label) {
  for (const anchor of ['#include <begin_vertex>', '#include <project_vertex>', '#include <fog_vertex>']) {
    assert.ok(shader.vertexShader.includes(anchor), `${label} vertex shader deleted ${anchor}`)
  }
  for (const anchor of ['#include <color_fragment>', '#include <opaque_fragment>', '#include <fog_fragment>']) {
    assert.ok(shader.fragmentShader.includes(anchor), `${label} fragment shader deleted ${anchor}`)
  }
  assertNoInvertedSmoothstep(shader.vertexShader, `${label} vertex`)
  assertNoInvertedSmoothstep(shader.fragmentShader, `${label} fragment`)
}

test('M3 Craft PBR Tiers: bark, foliage, stone, coral, and crystal tiers exist with exact roughness/metalness', () => {
  assert.deepEqual(PBR_TIERS.bark, { roughness: 0.84, metalness: 0.02 })
  assert.deepEqual(PBR_TIERS.foliage, { roughness: 0.60, metalness: 0.02 })
  assert.deepEqual(PBR_TIERS.stone, { roughness: 0.82, metalness: 0.04 })
  assert.deepEqual(PBR_TIERS.coral, { roughness: 0.48, metalness: 0.04 })
  assert.deepEqual(PBR_TIERS.crystal, { roughness: 0.18, metalness: 0.14 })
})

test('M3 Mangrove Forest & Floating Leaves: draw calls <= 5, 3-zone tidal bark colors, instanced barnacles/pneumatophores/leaf sprays, strict layout contract', () => {
  // Strict getSurfaceLandmarkLayout(1..4) contract unchanged
  for (let s = 1; s < 5; s++) {
    assert.deepEqual(Object.keys(getSurfaceLandmarkLayout(s)), ['kind'])
  }

  const scene = new Group()
  const stepTrail = trail(scene)
  const stepCoast = landscape(scene)
  stepTrail(2, 0, false, 1.2)
  stepCoast(2, 1.2)

  let mangroveGroup = null
  let floatingLeaves = null
  scene.traverse(o => {
    if (o.userData.mangroveRig) mangroveGroup = o
    if (o.userData.landmarkKind === 'floatingMangroveLeaves') floatingLeaves = o
  })

  assert.ok(mangroveGroup, 'mangrove group must exist in trail()')
  const mangroveDC = countMeshes(mangroveGroup)
  assert.ok(mangroveDC <= 5, `mangrove draw calls ${mangroveDC} exceeded budget 5`)

  const { barkMesh, barnacles, pneumatophores, foliage } = mangroveGroup.userData.mangroveRig
  assert.equal(barkMesh.material.flatShading, false, 'mangrove bark must be smooth-shaded')
  assert.equal(barkMesh.userData.pbrTier, 'bark')
  assert.equal(barnacles.isInstancedMesh, true)
  assert.ok(barnacles.count >= 200, `expected >= 200 intertidal barnacle clusters, got ${barnacles.count}`)
  assert.equal(pneumatophores.isInstancedMesh, true)
  assert.ok(pneumatophores.count >= 160, `expected >= 160 mudbank pneumatophores, got ${pneumatophores.count}`)
  assert.equal(foliage.isInstancedMesh, true)
  assert.ok(foliage.count >= 400, `expected >= 400 botanical leaf spray instances, got ${foliage.count}`)

  // Verify 3-zone tidal waterline vertex colors on merged bark mesh
  const pos = barkMesh.geometry.attributes.position
  const col = barkMesh.geometry.attributes.color
  let subLuma = 0, subN = 0
  let tideLuma = 0, tideN = 0
  let supraWarmth = 0, supraN = 0
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    const r = col.getX(i), g = col.getY(i), b = col.getZ(i)
    const luma = 0.299 * r + 0.587 * g + 0.114 * b
    if (y < -1.0) { subLuma += luma; subN++ }
    else if (y >= -0.15 && y <= 0.42) { tideLuma += luma; tideN++ }
    else if (y > 2.8) { supraWarmth += (r - b); supraN++ }
  }
  assert.ok(subN > 100 && tideN > 100 && supraN > 100, 'bark must span submerged, intertidal, and supratidal zones')
  assert.ok(tideLuma / tideN > (subLuma / subN) * 1.4, 'intertidal calcareous crust band must be distinctly brighter than dark submerged roots')
  assert.ok(supraWarmth / supraN > 0.08, 'supratidal bark must have warm reddish-brown hue')

  // Verify barnacles sit in intertidal band & pneumatophores sit on flanking mudbanks
  const mat = new Matrix4()
  for (let i = 0; i < barnacles.count; i++) {
    barnacles.getMatrixAt(i, mat)
    const by = mat.elements[13]
    assert.ok(by >= -0.30 && by <= 0.56, `barnacle y=${by} outside intertidal band`)
  }
  for (let i = 0; i < pneumatophores.count; i++) {
    pneumatophores.getMatrixAt(i, mat)
    const d = bankDistance(mat.elements[12],mat.elements[14])
    assert.ok(d >= -.35 && d <= .9, `pneumatophore ${d}m from tidal edge`)
  }

  // Verify floating mangrove leaves exist in Ch.III landscape
  assert.ok(floatingLeaves && floatingLeaves.isMesh, 'Ch.III landscape must include batched floating mangrove leaves')
  assert.ok(floatingLeaves.geometry.attributes.position.count >= 1500, 'floating mangrove leaves must batch ~400 leaves/propagules')
})

test('M3 Sunken Galleon Wreck: draw calls <= 5, quarterdeck/wheel/bowsprit/tattered sails present, tilted world-matrix parity', () => {
  const scene = new Group()
  const stepTrail = trail(scene)
  stepTrail(3, 0, true, 2.4)

  let wreckGroup = null
  scene.traverse(o => {
    if (o.userData.wreckRig) wreckGroup = o
  })
  assert.ok(wreckGroup, 'sunken galleon wreck group must exist in trail()')

  const wreckDC = countMeshes(wreckGroup)
  assert.ok(wreckDC <= 5, `wreck draw calls ${wreckDC} exceeded budget 5`)

  const layout = getWreckLayout()
  assert.ok(wreckGroup.position.distanceTo(layout.pos) < 1e-6, 'wreck position must match getWreckLayout().pos')
  assert.equal(wreckGroup.rotation.z, layout.rotZ, 'wreck tilt rotZ must match getWreckLayout().rotZ')

  const { staticGroup, sailsMesh, hasQuarterdeck, hasShipsWheel, hasBowsprit } = wreckGroup.userData.wreckRig
  assert.equal(hasQuarterdeck, true)
  assert.equal(hasShipsWheel, true)
  assert.equal(hasBowsprit, true)
  assert.ok(sailsMesh && sailsMesh.isMesh && sailsMesh.geometry.attributes.aHang, 'wreck must have swaying tattered cloth sails with aHang attribute')

  const tiers = new Set()
  wreckGroup.traverse(o => { if (o.isMesh && o.userData.pbrTier) tiers.add(o.userData.pbrTier) })
  assert.ok(tiers.has('wood') && tiers.has('metal') && tiers.has('coral') && tiers.has('cloth'), `expected wood/metal/coral/cloth tiers on wreck, got ${[...tiers]}`)

  // Verify local geometry bounds cover bowsprit (z < -12), rudder/stern (z > 9), and mastheads (y > 11.5)
  let minZ = Infinity, maxZ = -Infinity, maxY = -Infinity
  staticGroup.traverse(o => {
    if (o.isMesh) {
      o.geometry.computeBoundingBox()
      minZ = Math.min(minZ, o.geometry.boundingBox.min.z)
      maxZ = Math.max(maxZ, o.geometry.boundingBox.max.z)
      maxY = Math.max(maxY, o.geometry.boundingBox.max.y)
    }
  })
  assert.ok(minZ < -12.5, `expected raked bowsprit extending past z=-12.5, got minZ=${minZ}`)
  assert.ok(maxZ > 9.1, `expected sternpost/rudder extending past z=9.1, got maxZ=${maxZ}`)
  assert.ok(maxY > 11.5, `expected masts rising past y=11.5, got maxY=${maxY}`)

  // Regression: hinged rudder vertices in z in [8.70, 9.45], y <= 3.90 remain attached near sternpost (|x| < 0.25, not detached +1.24m)
  const woodMesh = staticGroup.children.find(m => m.userData.pbrTier === 'wood')
  assert.ok(woodMesh, 'baked wood mesh must exist in wreck staticGroup')
  const wp = woodMesh.geometry.attributes.position
  let rudderVerts = 0
  let maxRudderAbsX = 0
  for (let i = 0; i < wp.count; i++) {
    const z = wp.getZ(i)
    const y = wp.getY(i)
    if (z >= 8.70 && z <= 9.45 && y <= 3.90) {
      rudderVerts++
      maxRudderAbsX = Math.max(maxRudderAbsX, Math.abs(wp.getX(i)))
    }
  }
  assert.ok(rudderVerts > 20, `expected rudder vertices in z in [8.70, 9.45], got ${rudderVerts}`)
  assert.ok(maxRudderAbsX < 0.25, `wreck rudder must stay hinged near sternpost (|x| < 0.25), got max |x|=${maxRudderAbsX.toFixed(3)}`)
})

test('M3 Coral Reef, Sea Anemones, Giant Kelp & Abyssal Vents: grounded staghorn corals, sculpted reef flora, safe canyon vent clearance', () => {
  const bed = new Group()
  const stepSeabed = seabed(bed)
  const stepLife = marineLife(bed)
  const player = new Vector3(0, -10, -25)
  for (let s = 0; s < biomes.length; s++) {
    stepSeabed(1.5 + s, biomes[s])
    stepLife(1.5 + s, biomes[s], player)
  }

  // 1. Verify ALL 132 staghorn corals in life.js are grounded on ground(x, z) - 0.08 (never hardcoded y = 0!)
  let staghorn = null
  bed.traverse(o => {
    if (o.isInstancedMesh && o.userData.coralKind === 'staghorn') staghorn = o
  })
  assert.ok(staghorn, 'staghorn coral InstancedMesh must exist in life.js')
  assert.equal(staghorn.material.roughness, PBR_TIERS.coral.roughness)
  assert.equal(staghorn.material.metalness, PBR_TIERS.coral.metalness)
  const mat = new Matrix4()
  let nonZeroGroundCount = 0
  for (let i = 0; i < 132; i++) {
    staghorn.getMatrixAt(i, mat)
    const x = mat.elements[12]
    const y = mat.elements[13]
    const z = mat.elements[14]
    const expectedY = ground(x, z) - 0.08
    assert.ok(Math.abs(y - expectedY) < 1e-4, `staghorn coral #${i} y=${y} not grounded at ground(${x.toFixed(1)}, ${z.toFixed(1)})-0.08=${expectedY.toFixed(3)}`)
    if (Math.abs(y) > 0.25) nonZeroGroundCount++
  }
  assert.ok(nonZeroGroundCount > 90, 'staghorn corals must follow contoured seabed terrain rather than y=0 plane')

  // 2. Verify all new seabed ecosystem species exist with expected counts & attributes
  const { brainCorals, seaFans, anemones, kelpSet, vents, crystals } = bed.userData.seabedRig
  assert.ok(brainCorals?.isInstancedMesh && brainCorals.count >= 70)
  assert.ok(seaFans?.isInstancedMesh && seaFans.count >= 60)
  assert.ok(anemones?.isInstancedMesh && anemones.count >= 60 && anemones.geometry.attributes.aGlow)
  assert.ok(kelpSet?.isInstancedMesh && kelpSet.count >= 200)
  // Verify giant kelp has golden-amber pneumatocyst gas bladders (high R, high G, low B vertex colors)
  const kCol = kelpSet.geometry.attributes.color
  let goldenBladderVerts = 0
  for (let i = 0; i < kCol.count; i++) {
    if (kCol.getX(i) > 0.72 && kCol.getY(i) > 0.55 && kCol.getZ(i) < 0.35) goldenBladderVerts++
  }
  assert.ok(goldenBladderVerts > 100, `giant kelp must include golden-amber gas bladder vertices, got ${goldenBladderVerts}`)

  // 3. Verify Ch.V hydrothermal chimneys & bioluminescent crystals sit safely flanking |x| >= 8.5 & clear of RELIC_DEFS[4] = (-2, -41)
  assert.ok(vents?.isInstancedMesh && vents.count >= 20 && vents.geometry.attributes.aHeat)
  assert.ok(crystals?.isInstancedMesh && crystals.count >= 40 && crystals.geometry.attributes.aCrystalGlow)
  for (const set of [vents, crystals]) {
    for (let i = 0; i < set.count; i++) {
      set.getMatrixAt(i, mat)
      const x = mat.elements[12], z = mat.elements[14]
      assert.ok(Math.abs(x) >= 8.5 && Math.abs(x) <= 22.5, `${set.userData.seabedKind} #${i} |x|=${Math.abs(x)} must stay in [8.5, 22.5]`)
      assert.ok(Math.hypot(x + 2, z + 41) > 7.0, `${set.userData.seabedKind} #${i} must stay clear of Ch.V Relic Sanctuary`)
    }
  }
})

test('M3 Relic Sanctuary & Harbour Landmarks: zero wireframe, baked sanctuary masonry & armillary cage, Fresnel lighthouse & gabled cottages', () => {
  const scene = new Group()
  const stepCoast = landscape(scene)
  const stepReef = reef(scene)
  const swimmer = diver(new Group())
  const player = new Vector3(0, -10, -25)

  // Step all 5 stages (including awakened sanctuary) without NaN or errors
  for (let s = 0; s < biomes.length; s++) {
    stepCoast(s, 1.0 + s * 0.5)
    stepReef(1.0 + s * 0.5, s, true, player, s / 4, s === 4, swimmer)
  }

  let sanctuary = null
  let harbour = null
  scene.traverse(o => {
    if (o.userData.sanctuaryRig) sanctuary = o
    if (o.userData.harbourRig) harbour = o
  })
  assert.ok(sanctuary, 'Relic Sanctuary must exist in reef()')
  assert.ok(harbour, 'Harbour landmark group must exist in landscape()')

  // Sanctuary: ZERO wireframe: true materials, baked static masonry + armillary filigree cage
  let wireframeCount = 0
  sanctuary.traverse(o => {
    if (o.isMesh && o.material?.wireframe) wireframeCount++
  })
  assert.equal(wireframeCount, 0, 'Relic Sanctuary must have ZERO wireframe: true materials')

  const { sanctuaryStatic, outerRing, innerRing, coreShell, runeCaps } = sanctuary.userData.sanctuaryRig
  assert.ok(countMeshes(sanctuaryStatic) <= 3, `sanctuary static masonry should be baked into <= 3 meshes, got ${countMeshes(sanctuaryStatic)}`)
  assert.equal(countMeshes(outerRing), 1, 'outer astrolabe ring must be baked into 1 draw call')
  assert.equal(countMeshes(innerRing), 1, 'inner astrolabe ring must be baked into 1 draw call')
  assert.equal(countMeshes(coreShell), 1, '3D armillary filigree cage must be baked into 1 draw call')
  assert.equal(runeCaps.length, 6, 'sanctuary must have 6 progressive rune obelisk pillars')

  // Harbour: Fresnel glass lantern room, baked multi-tier PBR cliffs/pier/lighthouse/cottages, batched windows (1 mesh)
  const { cliffs, windows, lighthouseGlass, lighthouseRig, animatedBuoys, cottageCount } = harbour.userData.harbourRig
  assert.equal(cottageCount, 30)
  assert.equal(lighthouseGlass.material.userData.isFresnelGlass, true, 'lighthouse lantern room must use Fresnel glass material')
  assert.ok(lighthouseRig.children.length >= 3, 'lighthouseRig must contain rotating Fresnel brass lens + volumetric beams')
  // Regression: volumetric beam cone apexes inside lighthouseRig must anchor onto the Fresnel bullseye lenses (|localX| ~ 0.50, |localY| < 0.15)
  const beamCones = lighthouseRig.children.filter(c => c.isMesh && c.geometry?.type === 'ConeGeometry')
  assert.equal(beamCones.length, 2, 'expected twin volumetric lighthouse beam cones')
  for (const cone of beamCones) {
    cone.updateMatrix()
    const apex = new Vector3(0, 18, 0).applyMatrix4(cone.matrix)
    assert.ok(Math.abs(Math.abs(apex.x) - 0.50) < 0.05, `beam cone apex |x| must match bullseye lens (~0.50), got ${Math.abs(apex.x).toFixed(3)}`)
    assert.ok(Math.abs(apex.y) < 0.15, `beam cone apex |y| must sit on lens center (<0.15), got ${apex.y.toFixed(3)}`)
  }
  assert.equal(countMeshes(windows), 1, 'all cottage & pier warm windows must be batched into 1 unlit draw call')
  assert.equal(animatedBuoys.length, 4)

  const harbourTiers = new Set()
  cliffs.traverse(o => { if (o.isMesh && o.userData.pbrTier) harbourTiers.add(o.userData.pbrTier) })
  assert.ok(
    harbourTiers.has('stone') && harbourTiers.has('wood') && harbourTiers.has('metal') && harbourTiers.has('enamel'),
    `expected stone/wood/metal/enamel PBR tiers in harbour, got ${[...harbourTiers]}`
  )
})

test('M3 Global Shader Hook Audit: ALL onBeforeCompile materials across trail/seabed/world/life/animals have unique cache keys, intact #includes, and zero inverted smoothstep', () => {
  const scene = new Group()
  landscape(scene)
  reef(scene)
  trail(scene)

  const hookedMats = new Set()
  scene.traverse(o => {
    const m = o.material
    if (m && typeof m.onBeforeCompile === 'function' && m.onBeforeCompile !== Object.getPrototypeOf(m).onBeforeCompile) {
      hookedMats.add(m)
    }
  })

  // Expect >= 12 distinct custom onBeforeCompile materials across all M2 + M3 modules!
  assert.ok(hookedMats.size >= 12, `expected >= 12 custom onBeforeCompile materials, found ${hookedMats.size}`)

  const cacheKeys = new Set()
  for (const mat of hookedMats) {
    const key = mat.customProgramCacheKey()
    assert.ok(typeof key === 'string' && key.length > 0, `custom onBeforeCompile material (${mat.type}) must define a non-empty customProgramCacheKey`)
    assert.ok(!cacheKeys.has(key), `duplicate customProgramCacheKey detected: '${key}'`)
    cacheKeys.add(key)

    if (mat.isMeshStandardMaterial) {
      const shader = makeMockStandardShader()
      mat.onBeforeCompile(shader)
      assertPreservesStandardAnchors(shader, key)
    } else if (mat.isMeshBasicMaterial) {
      const shader = makeMockBasicShader()
      mat.onBeforeCompile(shader)
      assertPreservesBasicAnchors(shader, key)
    }
  }
})
