export const CHAPTER_UNLOCK_KEY = 'tide-unlocked-stage'

export function createProgression(totalChapters = 5, storage = globalThis.localStorage) {
  const maxStage = Math.max(0, totalChapters - 1)
  let unlocked = 0
  try {
    const raw = storage?.getItem?.(CHAPTER_UNLOCK_KEY)
    const parsed = raw === null || raw === undefined ? NaN : Number.parseInt(String(raw), 10)
    if (Number.isInteger(parsed)) {
      unlocked = Math.max(0, Math.min(maxStage, parsed))
    }
  } catch { /* Storage is optional. */ }

  return {
    get unlocked() { return unlocked },
    isUnlocked(stage) {
      return Number.isInteger(stage) && stage >= 0 && stage <= unlocked
    },
    canSelect(stage) {
      return Number.isInteger(stage) && stage >= 0 && stage <= unlocked
    },
    unlockNext(clearedStage) {
      if (!Number.isInteger(clearedStage) || clearedStage < 0) return unlocked
      const next = Math.min(maxStage, Math.max(unlocked, clearedStage + 1))
      if (next > unlocked) {
        unlocked = next
        try {
          storage?.setItem?.(CHAPTER_UNLOCK_KEY, String(unlocked))
        } catch { /* Session only. */ }
      }
      return unlocked
    }
  }
}
