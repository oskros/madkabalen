import { describe, expect, it } from 'vitest'
import { keepRecipesTab, lastRecipesTab, RECIPES_TAB_KEY } from './exploreLink'
import { forgetLists } from './listSync'

function memory() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
  }
}

describe('the Opskrifter tab', () => {
  it('opens on Alle the first time', () => {
    expect(lastRecipesTab(memory())).toBe('alle')
  })

  it('opens on the tab it was left on', () => {
    const s = memory()
    keepRecipesTab(s, 'egne')
    expect(lastRecipesTab(s)).toBe('egne')
    keepRecipesTab(s, 'forslag')
    expect(lastRecipesTab(s)).toBe('forslag')
    keepRecipesTab(s, 'favoritter')
    expect(lastRecipesTab(s)).toBe('favoritter')
    keepRecipesTab(s, 'alle')
    expect(lastRecipesTab(s)).toBe('alle')
  })

  it('opens on Alle when the stored tab is unknown', () => {
    const s = memory()
    s.setItem(RECIPES_TAB_KEY, 'hylder')
    expect(lastRecipesTab(s)).toBe('alle')
  })

  it('is forgotten on sign-out', () => {
    const s = memory()
    keepRecipesTab(s, 'favoritter')
    forgetLists(s)
    expect(lastRecipesTab(s)).toBe('alle')
  })
})
