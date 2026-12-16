import { describe, expect, it } from 'vitest'
import { browsedNow, browseStoreKey, keepBrowsed } from './browseCache'
import { forgetLists } from './listSync'
import type { Recipe } from './types'

function memory() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
  }
}

const page = (id: string) => ({ recipes: [{ id } as Recipe], total: 1 })

describe('browseCache', () => {
  it('shows the stored default view after a restart, only for the same query', () => {
    const s = memory()
    keepBrowsed('h1', 'default', page('a'), true, s)
    s.setItem(browseStoreKey('h2'), s.getItem(browseStoreKey('h1'))!)
    expect(browsedNow('h2', 'default', s)?.recipes[0].id).toBe('a')
    expect(browsedNow('h2', 'other', s)).toBeNull()
  })

  it('keeps a filtered page for this session only', () => {
    const s = memory()
    keepBrowsed('h3', 'filtered', page('b'), false, s)
    expect(s.getItem(browseStoreKey('h3'))).toBeNull()
    expect(browsedNow('h3', 'filtered', s)?.recipes[0].id).toBe('b')
  })

  it('is cleared on sign-out with the shelves', () => {
    const s = memory()
    s.setItem(browseStoreKey('h4'), '{}')
    s.setItem('madplan-shelves:h4', '{}')
    forgetLists(s)
    expect(s.length).toBe(0)
  })
})
