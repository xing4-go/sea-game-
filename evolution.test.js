import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { biomes } from './src/biomes.js'
import { createRng, seeded } from './src/rng.js'
import { obstacle, resetObstacles, getObstacles, moveBody } from './src/collision.js'
import { stepSailing, stepDiving } from './src/kinematics.js'
import { pilot, detour } from './src/pilot.js'
import {
  ground,
  PEARL_COUNT,
  PLAYABLE_BOUNDS,
  registerAllObstacles,
  registerChapterObstacles,
  getStarRoute,
  getGatePosition,
  getRelicPosition,
  getUnderwaterRoute,
  getWreckLayout,
  verifyChapterRoutes
} from './src/routes.js'
import { getGlowMap } from './src/world.js'
import { paused } from './src/animals.js'

function snapshotObstacles(stage) {
  return getObstacles(stage).map(o => ({
    kind: o.kind,
    x: +o.x.toFixed(4),
    z: +o.z.toFixed(4),
    rx: +o.rx.toFixed(4),
    rz: +o.rz.toFixed(4),
    low: +o.low.toFixed(4),
    high: +o.high.toFixed(4),
    angle: +o.angle.toFixed(4),
    hasSeg: !!o.segment
  }))
}

test('1. Mulberry32 PRNG and world obstacle layouts are 100% deterministic across repeated runs', () => {
  const a = createRng(123456), b = createRng(123456)
  for (let i = 0; i < 50; i++) assert.equal(a(), b())

  const s1 = seeded('starry-tide-test'), s2 = seeded('starry-tide-test')
  for (let i = 0; i < 20; i++) assert.equal(s1(), s2())

  registerAllObstacles()
  const run1 = biomes.map((_, stage) => snapshotObstacles(stage))
  registerAllObstacles()
  const run2 = biomes.map((_, stage) => snapshotObstacles(stage))

  assert.deepEqual(run1, run2)
  for (let stage = 0; stage < biomes.length; stage++) {
    assert.ok(run1[stage].length > 100, `Chapter ${stage} should have registered seabed + landmark obstacles`)
  }
})

test('2. Headless DOM guards allow world, animals, routes, kinematics, pilot, and collision to run in Node', () => {
  assert.equal(getGlowMap(), null)
  assert.equal(paused(), false)
  assert.equal(typeof ground(0, 0), 'number')
})

test('3. All 5 chapters surface stars (10) & Vortex Gates are strictly in bounds and >= 3.2m clear of surface obstacles', () => {
  registerAllObstacles()
  for (let stage = 0; stage < biomes.length; stage++) {
    const stars = getStarRoute(stage)
    const gate = getGatePosition(stage)
    assert.equal(stars.length, 10, `Chapter ${stage} must have 10 surface stars`)
    const report = verifyChapterRoutes(stage)
    assert.equal(report.surfaceInBounds, true, `Chapter ${stage} surface route out of bounds`)
    assert.ok(
      report.minSurfaceClearance >= 3.2,
      `Chapter ${stage} (${report.name}) minSurfaceClearance=${report.minSurfaceClearance.toFixed(2)}m < 3.2m`
    )
    assert.ok(gate.x >= PLAYABLE_BOUNDS.minX && gate.x <= PLAYABLE_BOUNDS.maxX)
    assert.ok(gate.z >= PLAYABLE_BOUNDS.minZ && gate.z <= PLAYABLE_BOUNDS.maxZ)
  }
})

test('4. All underwater pearls and relics clear obstacles (>= 1.8m), seabed (>= 1.2m), and avoid hairpins (< 55°)', () => {
  registerAllObstacles()
  for (let stage = 0; stage < biomes.length; stage++) {
    const { pearls, finish } = getUnderwaterRoute(stage)
    assert.equal(pearls.length, PEARL_COUNT, `Chapter ${stage} must have ${PEARL_COUNT} underwater pearls`)
    assert.ok(finish instanceof Vector3)

    const report = verifyChapterRoutes(stage)
    assert.equal(report.underwaterInBounds, true, `Chapter ${stage} underwater route out of bounds`)
    assert.ok(
      report.minUnderwaterClearance >= 1.8,
      `Chapter ${stage} (${report.name}) minUnderwaterClearance=${report.minUnderwaterClearance.toFixed(2)}m < 1.8m`
    )
    assert.ok(
      report.minFloorClearance >= 1.2,
      `Chapter ${stage} (${report.name}) minFloorClearance=${report.minFloorClearance.toFixed(2)}m < 1.2m`
    )
    assert.ok(
      report.maxTurnDeg < 55,
      `Chapter ${stage} (${report.name}) maxTurnDeg=${report.maxTurnDeg.toFixed(1)}° >= 55° (hairpin U-turn detected)`
    )
  }
})

test('5. All 5 chapters have distinct bespoke surface star constellations and Relic Sanctuary positions', () => {
  registerAllObstacles()
  const starSigs = new Set()
  const relicSigs = new Set()
  for (let stage = 0; stage < biomes.length; stage++) {
    const stars = getStarRoute(stage)
    const sig = stars.map(p => `${Math.round(p.x)},${Math.round(p.z)}`).join('|')
    starSigs.add(sig)
    const relic = getRelicPosition(stage)
    relicSigs.add(`${Math.round(relic.x)},${Math.round(relic.z)}`)
  }
  assert.equal(starSigs.size, 5, 'All 5 chapters must have unique surface star constellations')
  assert.equal(relicSigs.size, 5, 'All 5 chapters must have unique Relic Sanctuary positions')
})

test('6. Wreck mast/rib obstacles use rotated world-space transform (rotation.z = -0.19)', () => {
  const wreck = getWreckLayout()
  const mast = wreck.rods.find(r => r.a.x === 0 && r.a.y === 2 && r.b.y === 12)
  assert.ok(mast, 'Expected vertical mast rod in wreck layout')
  // With rotZ = -0.19, top of mast (y=12) tilts in +x direction: dx = -12 * sin(-0.19) > 2.2m
  const dx = mast.worldB.x - wreck.pos.x
  assert.ok(dx > 2.0 && dx < 2.5, `Expected tilted mast world X offset ~2.27m, got ${dx.toFixed(3)}m`)
})

test('7. Diver seabed floor aligns with ground(x,z) - zone.depth - 3 (no artificial floor at zone.depth + 1)', () => {
  resetObstacles(0)
  const zoneDepth = biomes[0].depth // 12, seabed base = 15, ground(0,0) = -0.24 + 0.34*0.33 ≈ -0.128 -> floor ≈ -15.13
  const swimmer = {
    stage: 0, dive: true, depth: 11, verticalSpeed: 3.5, heading: 0, oldHeading: 0,
    pos: new Vector3(0, 0, 0), vel: new Vector3(), dt: 0.08, ground
  }
  for (let i = 0; i < 40; i++) {
    swimmer.verticalSpeed = 3.5
    const res = moveBody(swimmer)
    swimmer.depth = res.depth
  }
  const expectedFloorDepth = zoneDepth + 3 - ground(0, 0)
  assert.ok(
    swimmer.depth > zoneDepth + 1.5,
    `Diver should descend past old artificial cap (${zoneDepth + 1}m), reached ${swimmer.depth.toFixed(2)}m`
  )
  assert.ok(
    Math.abs(expectedFloorDepth - swimmer.depth) < 0.7,
    `Diver should stop accurately above seabed (${expectedFloorDepth.toFixed(2)}m), stopped at ${swimmer.depth.toFixed(2)}m`
  )
})

test('8. Sailing hydrodynamics: reverse speed capped >= -3.5 m/s and braking slows cleanly from full speed', () => {
  const vel = new Vector3(0, 0, -10.5) // moving north at 10.5 m/s with heading = 0
  let state
  // Brake for 0.6s
  for (let i = 0; i < 12; i++) {
    state = stepSailing({ vel, heading: 0, throttle: -1, turn: 0, surge: 0, dt: 0.05 })
  }
  assert.ok(state.forwardSpeed < 1.5, `Expected responsive braking below 1.5 m/s, got ${state.forwardSpeed.toFixed(2)}`)

  // Hold full reverse for 4s
  for (let i = 0; i < 80; i++) {
    state = stepSailing({ vel, heading: 0, throttle: -1, turn: 0, surge: 0, dt: 0.05 })
  }
  assert.ok(state.forwardSpeed <= -2.9 && state.forwardSpeed >= -3.5, `Reverse speed ${state.forwardSpeed.toFixed(2)} must stay within [-3.5, -2.9]`)
})

test('9. Sailing hydrodynamics: lateral collision momentum and carving leeway persist across frames (not wiped in 1 step)', () => {
  // Glancing impact gave lateral velocity +5 m/s along +x (heading = 0 -> right = +x)
  const vel = new Vector3(5.0, 0, -6.0)
  const after1 = stepSailing({ vel, heading: 0, throttle: 1, turn: 0, surge: 0, dt: 0.05 })
  assert.ok(after1.lateralSpeed > 3.5, `Lateral velocity must decay smoothly, got ${after1.lateralSpeed.toFixed(2)}`)

  // Turning at speed develops persistent carving leeway
  const vel2 = new Vector3(0, 0, -9.0)
  let h = 0
  let s2
  for (let i = 0; i < 10; i++) {
    h += 1.5 * 0.05
    s2 = stepSailing({ vel: vel2, heading: h, throttle: 1, turn: 1.5, surge: 0, dt: 0.05 })
  }
  assert.ok(Math.abs(s2.lateralSpeed) > 0.35, `Expected persistent carving leeway > 0.35 m/s, got ${s2.lateralSpeed.toFixed(3)}`)
})

test('10. Sailing hydrodynamics: wave surge pushes a coasting hull naturally when throttle === 0', () => {
  const vel = new Vector3(0, 0, 0)
  let state
  for (let i = 0; i < 15; i++) {
    state = stepSailing({ vel, heading: 0, throttle: 0, turn: 0, surge: 4.5, dt: 0.05 })
  }
  assert.ok(state.forwardSpeed > 0.8, `Expected coasting wave surge > 0.8 m/s, got ${state.forwardSpeed.toFixed(3)}`)
})

test('11. Diving kinematics: S brakes smoothly and back-paddles within [-1.15, -0.80] m/s', () => {
  const vel = new Vector3(0, 0, -4.5)
  let res
  for (let i = 0; i < 60; i++) {
    res = stepDiving({
      vel, heading: 0, pitch: 0, throttle: -1, verticalInput: 0,
      verticalSpeed: 0, depth: 6, auto: false, kickPhase: i * 0.2, dt: 0.05
    })
  }
  assert.ok(res.forwardSpeed <= -0.80 && res.forwardSpeed >= -1.15, `Back-paddle speed ${res.forwardSpeed.toFixed(2)} out of range`)
})

test('12. Diving kinematics: neutral buoyancy at depth < 4 produces zero forced idle sink', () => {
  const vel = new Vector3(0, 0, 0)
  let depth = 1.8
  let verticalSpeed = 0
  for (let i = 0; i < 60; i++) {
    const res = stepDiving({
      vel, heading: 0, pitch: 0, throttle: 0, verticalInput: 0,
      verticalSpeed, depth, auto: false, kickPhase: i * 0.05, dt: 0.05
    })
    verticalSpeed = res.verticalSpeed
    depth += verticalSpeed * 0.05
  }
  assert.ok(Math.abs(verticalSpeed) < 0.01, `Idle diver should hover neutrally, got verticalSpeed=${verticalSpeed}`)
  assert.ok(Math.abs(depth - 1.8) < 0.02, `Idle diver at depth < 4 should not sink, moved from 1.8m to ${depth.toFixed(3)}m`)
})

test('13. Diving kinematics: camera pitch couples cleanly with forward swim propulsion', () => {
  const velDown = new Vector3(0, 0, 0)
  let vsDown = 0
  for (let i = 0; i < 20; i++) {
    const r = stepDiving({
      vel: velDown, heading: 0, pitch: 0.35, throttle: 1, verticalInput: 0,
      verticalSpeed: vsDown, depth: 6, auto: false, kickPhase: i * 0.25, dt: 0.05
    })
    vsDown = r.verticalSpeed
  }
  assert.ok(vsDown > 0.55, `Looking down (pitch > 0) while swimming forward should dive deeper, got vs=${vsDown.toFixed(2)}`)

  const velUp = new Vector3(0, 0, 0)
  let vsUp = 0
  for (let i = 0; i < 20; i++) {
    const r = stepDiving({
      vel: velUp, heading: 0, pitch: -0.35, throttle: 1, verticalInput: 0,
      verticalSpeed: vsUp, depth: 8, auto: false, kickPhase: i * 0.25, dt: 0.05
    })
    vsUp = r.verticalSpeed
  }
  assert.ok(vsUp < -0.55, `Looking up (pitch < 0) while swimming forward should climb, got vs=${vsUp.toFixed(2)}`)
})

test('14. Proactive autopilot immediately detours around a blocking obstacle on step 1 (before ramming)', () => {
  resetObstacles(0)
  obstacle(0, 'rock', 0, -10, 4, 4, -5, 5)
  const guide = pilot()
  const pos = new Vector3(0, 0, -2)
  const target = new Vector3(0, 0, -24)
  // Step 1: should detect obstacle along LOS immediately and steer laterally around it!
  const aim1 = guide(0, false, pos, 0, target, 0.05)
  assert.ok(Math.abs(aim1.x) > 1.5, `Expected immediate proactive lateral detour on step 1, got aim=(${aim1.x.toFixed(2)}, ${aim1.z.toFixed(2)})`)
})

test('15. Autopilot plans locally toward remote targets and navigates around obstacles', () => {
  resetObstacles(1)
  obstacle(1, 'rock', 0, -12, 4.5, 4.5, -5, 5)

  // The local planning grid keeps its bearing and bounded memory offshore.
  const offshore = new Vector3(420, 0, -250)
  const longPath = detour(1, 0, false, offshore, new Vector3(10420, 0, -5250))
  const next = longPath.at(-1)
  assert.ok(next.x > offshore.x && next.x <= offshore.x + 64)
  assert.ok(Math.abs((next.z - offshore.z) / (next.x - offshore.x) + 0.5) < 1e-6)

  // Full navigation simulation around obstacle preserves final target.
  const guide = pilot()
  const pos = new Vector3(0, 0, -2)
  const target = new Vector3(0, 0, -24)
  let reached = false
  for (let i = 0; i < 180; i++) {
    const aim = guide(1, false, pos, 0, target, 0.08)
    const dx = aim.x - pos.x, dz = aim.z - pos.z
    const dist = Math.hypot(dx, dz)
    if (dist > 0.01) {
      pos.x += (dx / dist) * 0.45
      pos.z += (dz / dist) * 0.45
    }
    // Verify vessel stays clear of obstacle core while detouring.
    assert.ok(Math.hypot(pos.x - 0, pos.z - -12) > 4.2, `Pilot clipped into obstacle at (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)})`)
    if (Math.hypot(pos.x - target.x, pos.z - target.z) < 1.2) {
      reached = true
      break
    }
  }
  assert.equal(reached, true, 'Proactive 8-way A* autopilot should smoothly detour around rock and reach final target')
})

test('A long offshore approach replans around an obstacle on the projected waypoint', () => {
  resetObstacles(1)
  obstacle(1, 'rock', 300, 442, 6, 6, -2, 3)
  const guide = pilot(), pos = new Vector3(300, 0, 500), end = new Vector3(300, 0, 325)
  for (let i = 0; i < 460 && pos.distanceTo(end) > 1; i++) {
    const aim = guide(1, false, pos, 0, end, 0.08)
    const offset = new Vector3(aim.x - pos.x, 0, aim.z - pos.z)
    pos.addScaledVector(offset.normalize(), 0.45)
    assert.ok(Math.hypot(pos.x - 300, pos.z - 442) > 7)
  }
  assert.ok(pos.distanceTo(end) <= 1)
})

test('16. registerChapterObstacles isolates per-chapter obstacle resets deterministically', () => {
  registerChapterObstacles(2)
  const countA = getObstacles(2).length
  registerChapterObstacles(2)
  const countB = getObstacles(2).length
  assert.equal(countA, countB)
  assert.ok(countA > 200, 'Chapter 2 (Mangrove) should register rocks + lanterns + root branch segments')
})

test('17. Underwater wedged diver triggers stall > 1.35s and pickClearDepth() vertical recovery (not starved by 0.35s LOS checks)', () => {
  resetObstacles(0)
  // Place a wide underwater beam/barrier at y in [-10, -6.5] blocking depth=8 horizontally,
  // while shallower water above y = -6 (depth <= 5.5) is completely open!
  obstacle(0, 'wreck', 0, -10, 26, 2, -10, -6.5)
  const guide = pilot()
  const pos = new Vector3(0, 0, -6)
  const target = new Vector3(0, -8, -18)

  let aim
  // Diver remains stuck at pos=(0,-6) depth=8 across >2s (multiple 0.35s LOS check intervals).
  for (let i = 0; i < 30; i++) {
    aim = guide(0, true, pos, 8, target, 0.08)
  }
  // After stall > 1.35s, pickClearDepth() must shift aim.y upward out of the [-10, -6.5] band!
  assert.ok(
    aim.y > -6.0,
    `Expected pickClearDepth() vertical recovery above y=-6.0 after stall > 1.35s, got aim.y=${aim.y.toFixed(2)}`
  )
})

test('18. Indexed min-heap handles dense obstacle maze with heavy decreaseKey relaxations cleanly', () => {
  resetObstacles(3)
  // Create a staggered corridor of obstacles forcing extensive A* frontier expansion & decreaseKey updates.
  for (let row = 0; row < 5; row++) {
    const z = -6 - row * 7
    const gapX = row % 2 === 0 ? 12 : -12
    for (let x = -30; x <= 30; x += 6) {
      if (Math.abs(x - gapX) < 5) continue
      obstacle(3, 'rock', x, z, 2.5, 2.5, -5, 5)
    }
  }
  const path = detour(3, 0, false, new Vector3(0, 0, 2), new Vector3(0, 0, -40))
  assert.ok(path.length >= 2, 'Expected valid multi-waypoint A* path through staggered maze')
  const last = path[path.length - 1]
  assert.ok(Math.hypot(last.x - 0, last.z - -40) < 0.5, 'Final goal waypoint must be preserved')
})

test('19. Diver turn banking leans smoothly into the turn (negative roll on right turn)', () => {
  // Moving north (0, -4.5), then heading turns right (+0.25 rad) -> vLateral < 0 -> rollTarget < 0 (right shoulder dips).
  const vel = new Vector3(0, 0, -4.5)
  const res = stepDiving({
    vel, heading: 0.25, pitch: 0, throttle: 1, verticalInput: 0,
    verticalSpeed: 0, depth: 6, auto: false, kickPhase: 0, dt: 0.05
  })
  assert.ok(res.lateralSpeed < -0.5, `Expected negative vLateral on right turn, got ${res.lateralSpeed.toFixed(3)}`)
  assert.ok(res.rollTarget < -0.05, `Expected negative rollTarget (bank into right turn), got ${res.rollTarget.toFixed(3)}`)
})
