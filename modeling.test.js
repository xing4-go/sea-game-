import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { createSub, fitBoat } from './src/vehicles.js'
import { diver } from './src/motion.js'
import { boat } from './src/world.js'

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
