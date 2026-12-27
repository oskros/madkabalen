import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} }, rpc: async (_: string, args: { p_ids: string[] }) => ({ data: args.p_ids.map((id) => ({ id, name: id })), error: null }) } }))
import { addSides, emptyDinners, isSideStub } from './planner'
import { withCards } from './api'
import type { Pools, Recipe } from './types'

const recipe = (id: string, p: Partial<Recipe> = {}): Recipe => ({
  id, name: id, source_url: null, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [], needs_side: true,
  is_vegetarian: false, is_vegan: false, proteins: [], heroes: [], season_hits: [], rating: null, ingredient_names: [], ...p,
}) as Recipe
const side = (id: string, includes: string[] = []) => ({ id, score: 1, protein_g: 0, heroes: [], proteins: [], active_minutes: 10, fills: [], includes })
const needs = { starch_gap: false, staple: null, starch_open: false, veg_gap: false, fresh_gap: false, protein_need: 'ok', protein_g: null, dinner_protein: 0, needs_side: true, wants_side: false }
const settings = (include: string[]) => ({ days: 2, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include }) as never

function pools(carded: boolean): Pools {
  const composed = new Map([
    ['a|', { main_id: 'a', needs, sides: [side('plain'), side('sqX', ['squash'])] }],
    ['b|', { main_id: 'b', needs, sides: [side('sqY', ['squash']), side('plain2')] }],
  ]) as Pools['composed']
  const cards = new Map([['plain', recipe('plain')], ['plain2', recipe('plain2')], ['sqX', recipe('sqX', { ingredient_names: ['squash'] })], ['sqY', recipe('sqY', { ingredient_names: ['squash'] })]])
  return { mains: [], veg: [], staples: undefined, composed, sideCards: carded ? cards : new Map(), uncarded: carded ? new Set() : new Set(cards.keys()), seed: 's' } as unknown as Pools
}

const dinners = emptyDinners(2).map((d, i) => ({ ...d, main: recipe(i ? 'b' : 'a') }))
const pick = (p: Pools, include: string[]) => addSides(dinners, dinners.map((d) => d.day), p, settings(include), new Set()).map((d) => d.side?.id)

describe('sides picked before their cards', () => {
  it('are the sides the cards would pick, with and without wanted ingredients', () => {
    for (const include of [[], ['squash'], ['squash', 'kale']]) expect(pick(pools(false), include), include.join()).toEqual(pick(pools(true), include))
  })

  it('never stay stand-ins once the cards are asked for, even when another call already fetched one', async () => {
    const p = pools(false)
    const picked = addSides(dinners, dinners.map((d) => d.day), p, settings([]), new Set())
    expect(picked.every((d) => !d.side || isSideStub(d.side))).toBe(true)
    p.sideCards!.set('plain', recipe('plain'))
    p.uncarded!.delete('plain')
    const filled = await withCards(picked)
    expect(filled.some((d) => isSideStub(d.side))).toBe(false)
    expect(filled.map((d) => d.side?.name)).toEqual(picked.map((d) => d.side?.id))
  })
})
