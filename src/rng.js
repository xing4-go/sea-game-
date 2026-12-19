// Deterministic Mulberry32 PRNG and FNV-1a string seed helper.
// Pure ES module safe in both browser and headless Node tests.

export function hashSeed(tag) {
  let h = 2166136261 >>> 0
  const text = String(tag)
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function createRng(seed) {
  let state = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function seeded(tag) {
  return createRng(hashSeed(tag))
}
