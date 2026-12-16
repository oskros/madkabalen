import { beforeEach, describe, expect, it, vi } from 'vitest'

const db: { read: (on: boolean) => void; saveError: Error | null; reads: string[] } = { read: () => {}, saveError: null, reads: [] }
vi.mock('./api', () => ({
  kcalPref: () => new Promise((resolve) => {
    db.read = resolve
  }),
  saveKcalPref: async () => {
    if (db.saveError) throw db.saveError
  },
  recipeKcal: async () => {
    db.reads.push('recipe_kcal')
    return new Map()
  },
  stapleKcal: async () => {
    db.reads.push('staple_kcal')
    return new Map()
  },
}))
import { loadKcalPref, resetKcalPref, setShowKcal, showKcalNow } from './kcal'

const tick = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  resetKcalPref()
  db.saveError = null
  db.reads = []
})

describe('Vis kalorier', () => {
  it('is off until the person switches it on', async () => {
    loadKcalPref()
    db.read(false)
    await tick()
    expect(showKcalNow()).toBe(false)
  })

  it('takes the saved choice when nobody toggled', async () => {
    loadKcalPref()
    db.read(true)
    await tick()
    expect(showKcalNow()).toBe(true)
  })

  it('keeps a toggle made before the saved choice arrives', async () => {
    loadKcalPref()
    await setShowKcal(true)
    db.read(false)
    await tick()
    expect(showKcalNow()).toBe(true)
  })

  it('puts the toggle back when saving fails', async () => {
    db.saveError = new Error('nope')
    await expect(setShowKcal(true)).rejects.toThrow()
    expect(showKcalNow()).toBe(false)
  })

  it('switches off again on sign-out, without reading any estimate', async () => {
    await setShowKcal(true)
    resetKcalPref()
    expect(showKcalNow()).toBe(false)
    expect(db.reads).toEqual([])
  })
})
