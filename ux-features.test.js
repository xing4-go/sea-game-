import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, Vector3 } from 'three'
import { createProgression, CHAPTER_UNLOCK_KEY } from './src/progression.js'
import { voyageAlbum } from './src/album.js'
import { filterSonarContacts, sampleContourPixel, SONAR_DURATION } from './src/chart.js'
import { habitatFade } from './src/animals.js'
import { pilot, computeAutopilot } from './src/pilot.js'
import { stepHelm, stepSailing, stepDiving } from './src/kinematics.js'
import { moveBody, syncReefs } from './src/collision.js'
import { biomes } from './src/biomes.js'
import { getReefs } from './src/offshore.js'
import {
  ground,
  registerAllObstacles,
  getSpawnPosition,
  getStarRoute,
  getGatePosition,
  getUnderwaterRoute
} from './src/routes.js'

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null },
    setItem(k, v) { map.set(k, String(v)) }
  }
}

test('Chapter progression starts at Chapter I, unlocks sequentially on clear, and persists', () => {
  const storage = createMemoryStorage()
  const p = createProgression(5, storage)
  assert.equal(p.unlocked, 0)
  assert.equal(p.isUnlocked(0), true)
  for (let i = 1; i < 5; i++) assert.equal(p.isUnlocked(i), false)
  assert.equal(p.isUnlocked(-1), false)
  assert.equal(p.isUnlocked(5), false)

  // Clearing chapters 0 -> 1 -> 2 -> 3 unlocks 1 -> 2 -> 3 -> 4
  assert.equal(p.unlockNext(0), 1)
  assert.equal(p.isUnlocked(1), true)
  assert.equal(p.isUnlocked(2), false)
  assert.equal(storage.getItem(CHAPTER_UNLOCK_KEY), '1')

  // Reloading from storage restores unlocked progress
  const reloaded = createProgression(5, storage)
  assert.equal(reloaded.unlocked, 1)
  assert.equal(reloaded.unlockNext(1), 2)
  assert.equal(reloaded.unlockNext(2), 3)
  assert.equal(reloaded.unlockNext(3), 4)
  assert.equal(reloaded.unlockNext(4), 4)
  assert.equal(storage.getItem(CHAPTER_UNLOCK_KEY), '4')
})

function createMockAlbumEnv(initialRecords = []) {
  const dbStore = new Map(initialRecords.map(r => [r.id, r]))
  function makeEl(tag, id = '') {
    const el = {
      tag, id, hidden: false, disabled: false, open: false,
      src: '', alt: '', href: '', download: '', textContent: '',
      children: [], attrs: new Map(),
      setAttribute(k, v) { this.attrs.set(k, String(v)) },
      getAttribute(k) { return this.attrs.get(k) ?? null },
      removeAttribute(k) { this.attrs.delete(k); if (k === 'src') this.src = '' },
      append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n) } },
      prepend(node) { node.parent = this; this.children.unshift(node) },
      remove() {
        if (!this.parent) return
        const idx = this.parent.children.indexOf(this)
        if (idx >= 0) this.parent.children.splice(idx, 1)
        this.parent = null
      },
      scrollIntoView() {},
      showModal() { this.open = true },
      close() { this.open = false }
    }
    return el
  }

  const ids = ['album', 'prints', 'photoView', 'emptyAlbum', 'print', 'caption', 'download', 'photoIndex', 'closeAlbum', 'prevPhoto', 'nextPhoto', 'deletePhoto']
  const byId = Object.fromEntries(ids.map(id => [id, makeEl('div', id)]))
  const doc = {
    getElementById: id => byId[id] ?? null,
    createElement: tag => makeEl(tag)
  }

  const idb = {
    open() {
      const req = {}
      const database = {
        transaction() {
          const tx = {
            objectStore() {
              return {
                getAll() {
                  const r = {}
                  queueMicrotask(() => {
                    r.result = [...dbStore.values()].sort((a, b) => a.id - b.id)
                    r.onsuccess?.()
                  })
                  return r
                },
                put(record) {
                  dbStore.set(record.id, record)
                  queueMicrotask(() => tx.oncomplete?.())
                },
                delete(id) {
                  dbStore.delete(id)
                  queueMicrotask(() => tx.oncomplete?.())
                }
              }
            }
          }
          return tx
        }
      }
      queueMicrotask(() => { req.result = database; req.onsuccess?.() })
      return req
    }
  }

  let seq = 0
  const revoked = []
  const urlApi = {
    createObjectURL: () => `blob:mock-${++seq}`,
    revokeObjectURL: url => revoked.push(url)
  }

  return { doc, byId, idb, dbStore, urlApi, revoked, Image: function MockImage() { return makeEl('img') } }
}

test('Voyage album supports left/right navigation buttons, delete button, IndexedDB sync, and gallery cover updates', async () => {
  const env = createMockAlbumEnv([
    { id: 100, caption: '第一章 · 海面', blob: { size: 10 } },
    { id: 200, caption: '第二章 · 水下', blob: { size: 10 } },
    { id: 300, caption: '第三章 · 观景', blob: { size: 10 } }
  ])
  const covers = [], notes = []
  const album = voyageAlbum(url => covers.push(url), msg => notes.push(msg), env)
  await album.show()

  assert.equal(album.open, true)
  assert.equal(album.count, 3)
  assert.equal(env.byId.photoIndex.textContent, '1 / 3')
  assert.equal(env.byId.caption.textContent, '第三章 · 观景')
  assert.equal(env.byId.prevPhoto.disabled, false)
  assert.equal(env.byId.nextPhoto.disabled, false)

  // Next / Prev button navigation wraps cleanly
  env.byId.nextPhoto.onclick()
  assert.equal(env.byId.photoIndex.textContent, '2 / 3')
  assert.equal(env.byId.caption.textContent, '第二章 · 水下')

  env.byId.prevPhoto.onclick()
  assert.equal(env.byId.photoIndex.textContent, '1 / 3')
  env.byId.prevPhoto.onclick()
  assert.equal(env.byId.photoIndex.textContent, '3 / 3')
  assert.equal(env.byId.caption.textContent, '第一章 · 海面')

  // Delete currently selected photo (id=100)
  await album.removeSelected()
  assert.equal(album.count, 2)
  assert.equal(env.dbStore.has(100), false)
  assert.equal(env.revoked.length, 1)
  assert.equal(env.byId.photoIndex.textContent, '2 / 2')
  assert.equal(notes.at(-1), '已从航海相册删除')

  // Delete remaining photos and verify empty state + gallery cover reset to null
  await album.removeSelected()
  assert.equal(album.count, 1)
  assert.equal(env.byId.prevPhoto.disabled, true)
  assert.equal(env.byId.nextPhoto.disabled, true)

  await album.removeSelected()
  assert.equal(album.count, 0)
  assert.equal(env.dbStore.size, 0)
  assert.equal(env.byId.photoView.hidden, true)
  assert.equal(env.byId.emptyAlbum.hidden, false)
  assert.equal(covers.at(-1), null)
})

test('Minimap active sonar gates creature red dots and bathymetric contours highlight minor/major isolines cleanly', () => {
  const source = new Vector3(0, -5, 0)
  const echoes = [
    { position: new Vector3(5, -5, 0), size: 1.8 },     // medium/large fauna at 5m
    { position: new Vector3(16, -5, 0), size: 3.5 },    // giant fauna at 16m
    { position: new Vector3(4, -5, 0.2), size: 0.25 },  // schooling fish A
    { position: new Vector3(4.3, -5, 0.4), size: 0.25 } // schooling fish B in same 2m cell
  ]

  // Without active sonar (initial echo=-100 => scan >= 100, or negative scan), ZERO contacts appear
  assert.equal(filterSonarContacts(echoes, source, 100).length, 0)
  assert.equal(filterSonarContacts(echoes, source, -1).length, 0)
  assert.equal(filterSonarContacts(echoes, source, SONAR_DURATION).length, 0)

  // Early active sonar ping (scan=0.5s => reach=7.5m): detects 4m shoal (deduped to 1 red dot) + 5m fauna, NOT 16m fauna yet
  const early = filterSonarContacts(echoes, source, 0.5)
  assert.equal(early.length, 2)
  assert.ok(early.every(c => c.color === '#ff3b3b' && c.alpha > 0))

  // Expanded active sonar (scan=1.5s => reach=22m): detects 16m giant fauna too
  const expanded = filterSonarContacts(echoes, source, 1.5)
  assert.equal(expanded.length, 3)
  assert.ok(expanded.every(c => c.color === '#ff3b3b'))

  // Bathymetric contour pixel: major index isoline (d=6, majorStep=3) is brighter than minor (d=5) and non-isoline (d=5.5)
  const off = sampleContourPixel(5.5, 0.08, 0.04, 15, 3)
  const minor = sampleContourPixel(5.0, 0.08, 0.04, 15, 3)
  const major = sampleContourPixel(6.0, 0.08, 0.04, 15, 3)
  assert.ok(minor[1] > off[1], 'minor contour line must brighten terrain')
  assert.ok(major[0] > minor[0] && major[1] > minor[1], 'major index contour must stand out above minor contour')
})

test('habitatFade smoothly scales wrapped creatures down to zero before the 48m habitatAxis boundary', () => {
  const obs = new Vector3(10, -5, -20)
  assert.equal(habitatFade(10, -20, obs), 1)
  assert.equal(habitatFade(42, -20, obs), 1)
  const mid = habitatFade(50, -20, obs) // dx=40 in (33, 46.5)
  assert.ok(mid > 0.1 && mid < 0.9, `expected smooth mid fade at dx=40, got ${mid}`)
  assert.equal(habitatFade(56.5, -20, obs), 0) // dx=46.5 before 48m wrap!
  assert.equal(habitatFade(10, 26.5, obs), 0)  // dz=46.5 before 48m wrap!
})

test('Autopilot completes ALL 5 chapters end-to-end (sail -> 10 stars -> gate -> dive -> 24 pearls -> relic -> return) without stalling', () => {
  registerAllObstacles()
  for (let stage = 0; stage < biomes.length; stage++) {
    const submarine = biomes[stage].terrain === 'canyon'
    const guide = pilot()
    const pos = getSpawnPosition(stage).clone()
    const vel = new Vector3()
    const ship = new Group()
    const stars = getStarRoute(stage).map(p => ({ position: p.clone(), visible: true }))
    const gate = getGatePosition(stage).clone()
    const { pearls, finish } = getUnderwaterRoute(stage)

    let phase = 'sail'
    let step = 0
    let depth = 0
    let heading = 0
    let turn = 0
    let verticalSpeed = 0
    let bodyTilt = 0
    let activeReefs = null
    const dt = 0.08
    let completed = false

    for (let tick = 0; tick < 6000; tick++) {
      const nearby = getReefs(stage, pos.x, pos.z)
      if (nearby !== activeReefs) {
        syncReefs(stage, nearby)
        activeReefs = nearby
      }
      const inWater = phase === 'dive' || phase === 'return'
      const activeStar = stars.find(s => s.visible)
      const target = inWater ? (step < pearls.length ? pearls[step] : finish) : (activeStar ? activeStar.position : gate)
      const aim = guide(stage, inWater, pos, depth, phase !== 'return' ? target : null, dt, ship) ?? target
      const cmd = computeAutopilot({ phase, dive: inWater, submarine, pos, depth, verticalSpeed, heading, aim, target, ship })

      const oldHeading = heading
      const oldTilt = bodyTilt
      if (inWater) {
        const limit = cmd.turnLimit ?? (submarine ? 2.15 : 2.85)
        const change = Math.max(-limit * dt, Math.min(limit * dt, cmd.correction * (1 - Math.exp(-dt * 12))))
        heading += change
        const dRes = stepDiving({
          submarine, vel, heading, pitch: 0, throttle: cmd.throttle,
          verticalInput: cmd.verticalInput, verticalSpeed, depth,
          auto: true, targetY: aim.y, kickPhase: tick * 0.2, dt
        })
        verticalSpeed = dRes.verticalSpeed
        bodyTilt += (dRes.bodyTiltTarget - bodyTilt) * (1 - Math.exp(-dt * 5.2))
      } else {
        const command = cmd.correction * 4.6 - turn * 0.35
        turn = stepHelm(turn, command, vel.length(), dt)
        heading += turn * dt
        stepSailing({ vel, heading, throttle: cmd.throttle, turn, surge: 0, dt })
      }

      const moved = moveBody({
        pos, vel, depth, verticalSpeed, heading, oldHeading, stage,
        dive: inWater, dt, ground, oldTilt, tilt: bodyTilt, ship, submarine
      })
      depth = moved.depth
      verticalSpeed = moved.verticalSpeed
      if (!inWater) {
        ship.position.set(pos.x, 0, pos.z)
        ship.rotation.y = -heading
        ship.updateMatrixWorld(true)
      }

      const d2 = Math.hypot(target.x - pos.x, target.z - pos.z)
      if (phase === 'sail') {
        for (const s of stars) {
          if (s.visible && Math.hypot(s.position.x - pos.x, s.position.z - pos.z) < 2.9) {
            s.visible = false
            break
          }
        }
        if (stars.every(s => !s.visible)) phase = 'gate'
      } else if (phase === 'gate' && d2 < 4.1) {
        phase = 'dive'
        depth = 0.05
        ship.position.set(pos.x, 0, pos.z)
        ship.rotation.y = -heading
        ship.updateMatrixWorld(true)
        pos.x += 1.94 * Math.cos(heading)
        pos.z += 1.94 * Math.sin(heading)
        vel.setScalar(0)
        turn = 0
      } else if (phase === 'dive') {
        if (step < pearls.length && Math.hypot(d2, target.y + depth) < 1.75) {
          step++
        } else if (step === pearls.length && d2 < 3.6 && Math.abs(depth + target.y) < 3.4) {
          phase = 'return'
        }
      } else if (phase === 'return' && depth <= 0.05) {
        completed = true
        break
      }
    }

    assert.equal(
      completed,
      true,
      `Chapter ${stage} (${biomes[stage].name}) stalled in phase=${phase} step=${step}/${pearls.length} pos=(${pos.x.toFixed(1)},${pos.z.toFixed(1)}) depth=${depth.toFixed(1)}`
    )
  }
})

test('Autopilot return ascent slides clear when directly beneath anchored boat keel', () => {
  const ship = new Group()
  ship.position.set(0, 0, 0)
  ship.updateMatrixWorld(true)
  const pos = new Vector3(0, 0, 0)
  const vel = new Vector3()
  let depth = 2.2, verticalSpeed = 0, heading = 0
  const dt = 0.08
  for (let i = 0; i < 80 && depth > 0.05; i++) {
    const cmd = computeAutopilot({
      phase: 'return', dive: true, submarine: false, pos, depth, verticalSpeed,
      heading, aim: pos, target: pos, ship
    })
    const oldHeading = heading
    heading += Math.max(-2.85 * dt, Math.min(2.85 * dt, cmd.correction * (1 - Math.exp(-dt * 12))))
    const dRes = stepDiving({
      vel, heading, pitch: 0, throttle: cmd.throttle, verticalInput: cmd.verticalInput,
      verticalSpeed, depth, auto: true, dt
    })
    verticalSpeed = dRes.verticalSpeed
    const res = moveBody({
      pos, vel, depth, verticalSpeed, heading, oldHeading, stage: 0,
      dive: true, dt, ground: () => 0, ship
    })
    depth = res.depth
    verticalSpeed = res.verticalSpeed
  }
  assert.ok(depth <= 0.05, `Expected return autopilot to clear boat keel and reach surface, stuck at depth=${depth.toFixed(2)}`)
})

test('Gameplay never hides or locks cursor and restricts autopilot exit strictly to F/Esc', () => {
  const mainSrc = readFileSync(new URL('./src/main.js', import.meta.url), 'utf8')
  const cssSrc = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.ok(!mainSrc.includes('requestPointerLock'), 'src/main.js must never call requestPointerLock (hides cursor)')
  assert.ok(!/cursor\s*:\s*none/i.test(cssSrc), 'style.css must never hide cursor with cursor:none')
  assert.ok(cssSrc.includes('cursor:default'), 'style.css must keep cursor visible during gameplay')
  assert.ok(mainSrc.includes("key === 'escape'") && mainSrc.includes('setAuto(false)'), 'Esc must exit autopilot')
})
