import { describe, expect, it } from 'vitest'
import { COMPOSE_LIMITS, composeArgs, composeKey, composePlate, pickComposedSide, type Composed, type ComposedSide, type ComposerNeeds } from '../supabase/functions/_shared/composer'
import type { Pairing } from '../supabase/functions/_shared/pairing'
import type { Staple, StapleKit } from '../supabase/functions/_shared/staples'
import { fromDayNo } from './dates'

const needs = (over: Partial<ComposerNeeds> = {}): ComposerNeeds => ({
  starch_gap: false, staple: null, starch_open: false, veg_gap: false, fresh_gap: false, protein_need: 'ok', protein_g: null, dinner_protein: 25, needs_side: true, wants_side: false, ...over,
})
const side = (id: string, heroes: string[] = [id], over: Partial<ComposedSide> = {}): ComposedSide =>
  ({ id, score: 1, protein_g: 0, heroes, proteins: [], active_minutes: 15, fills: [], ...over })
const pairing = (over: Partial<Pairing> = {}): Pairing => ({
  role: 'main', role_confidence: 'sure', tyngde: 'light', cuisine: 'nordisk', needs_condiment: false, stivelse: 'full', groent: 'full', protein: 'full', friskhed: 'full', ...over,
})
const main = { id: 'm', heroes: ['laks'], pairing: pairing() }
const composed = (sides: ComposedSide[], over: Partial<ComposerNeeds> = {}): Composed => ({ main_id: 'm', needs: needs(over), sides })
const ctx = (over: Partial<Parameters<typeof pickComposedSide>[2]> = {}) => ({ day: 2, dinners: [], skip: new Set<string>(), diet: undefined, ...over })
const dinner = (day: number, mainHeroes: string[], sideId?: string, staple?: string) =>
  ({ day, date: fromDayNo(day), main: { id: `d${day}`, heroes: mainHeroes, proteins: [] }, side: sideId ? { id: sideId, heroes: [], proteins: [] } : null, staple: staple ? { id: staple } : null })

const staple = (id: string, kind: Staple['kind'], starch_kind: Staple['starch_kind']): Staple =>
  ({ id, name: id, kind, starch_kind, ingredient: id, per_person: 70, unit: 'g', note: '', sort: 0, alternatives: [], is_vegetarian: true, is_vegan: true, allowed: true })
const KIT: StapleKit = {
  staples: [staple('kartofler', 'kartofler', 'potato'), staple('ris', 'ris', 'rice'), staple('broed', 'brød', 'bread')],
  ranks: [{ cuisine: 'nordisk', staple_id: 'kartofler', rank: 1, soup: false }, { cuisine: 'nordisk', staple_id: 'ris', rank: 2, soup: false }, { cuisine: 'nordisk', staple_id: 'broed', rank: 1, soup: true }],
}

describe('composeArgs', () => {
  it('sends each main with its evening diet, the household filters and the seed', () => {
    expect(composeArgs({ mains: [{ id: 'a', diet: 'vegan' }, { id: 'b' }], month: 7, avoid: ['svampe'], include: ['squash'], seed: 's' })).toEqual({
      p_mains: ['a', 'b'], p_diets: ['vegan', ''], p_month: 7, p_avoid: ['svampe'], p_seed: 's', p_limit: 10, p_include: ['squash'],
    })
  })

  it('keeps within what compose_plates accepts', () => {
    const args = composeArgs({ mains: Array.from({ length: 60 }, (_, i) => ({ id: `m${i}` })), month: 1, seed: '', limit: 99, only: Array.from({ length: 400 }, (_, i) => `s${i}`) })
    expect(args.p_mains).toHaveLength(COMPOSE_LIMITS.mains)
    expect(args.p_diets).toHaveLength(COMPOSE_LIMITS.mains)
    expect(args.p_limit).toBe(COMPOSE_LIMITS.sides)
    expect(args.p_sides).toHaveLength(COMPOSE_LIMITS.only)
    expect(args.p_avoid).toBeNull()
  })

  it('keys a main per evening diet', () => {
    expect(composeKey('a', 'vegan')).not.toBe(composeKey('a', undefined))
  })
})

describe('pickComposedSide', () => {
  it('takes the best-ranked side', () => {
    expect(pickComposedSide(main, [side('a'), side('b')], ctx())?.id).toBe('a')
  })

  it('passes a side already on the plan and one the family swapped away', () => {
    const dinners = [dinner(1, ['x'], 'a')]
    expect(pickComposedSide(main, [side('a'), side('b'), side('c')], ctx({ dinners, keep: new Set(['b']) }))?.id).toBe('c')
  })

  it('passes a side that repeats a key ingredient of the dinners around it, while another is left', () => {
    const dinners = [dinner(1, ['spinat', 'feta'])]
    expect(pickComposedSide(main, [side('a', ['spinat', 'feta']), side('b')], ctx({ dinners }))?.id).toBe('b')
  })

  it('brings back a recent side only when no other is left', () => {
    expect(pickComposedSide(main, [side('a'), side('b')], ctx({ skip: new Set(['a']) }))?.id).toBe('b')
    expect(pickComposedSide(main, [side('a')], ctx({ skip: new Set(['a']) }))?.id).toBe('a')
  })

  it('takes only a side using the wanted ingredient when asked for one', () => {
    const sides = [side('a'), side('b', ['squash'], { includes: ['squash'] })]
    expect(pickComposedSide(main, sides, ctx({ want: 'squash' }))?.id).toBe('b')
    expect(pickComposedSide(main, [side('a')], ctx({ want: 'squash' }))).toBeNull()
  })
})

describe('composePlate', () => {
  it('gives a dinner that lacks nothing neither staple nor side', () => {
    expect(composePlate(main, composed([side('a')], { needs_side: false }), KIT, ctx())).toEqual({ staple: null, side: null, topping: null })
  })

  it('still gives one when the family asks for a side', () => {
    expect(composePlate(main, composed([side('a')], { needs_side: false }), KIT, ctx({ asked: true })).side?.id).toBe('a')
  })

  it('fills a missing starch with the cuisine staple, turning past the one served the evening before', () => {
    const plate = composePlate(main, composed([side('a')], { starch_gap: true, needs_side: false }), KIT, ctx({ dinners: [dinner(1, ['x'], undefined, 'kartofler')] }))
    expect(plate.staple?.id).toBe('ris')
    expect(plate.side).toBeNull()
  })

  it('gives a side when no staple can fill the missing starch', () => {
    const kit = { ...KIT, staples: KIT.staples.map((s) => ({ ...s, allowed: false })) }
    const plate = composePlate(main, composed([side('kartoffelsalat')], { starch_gap: true, needs_side: false }), kit, ctx())
    expect(plate.staple).toBeNull()
    expect(plate.side?.id).toBe('kartoffelsalat')
  })

  it('gives a whole meal or a stew the green the composer offers as its topping, and a side recipe once the plan has used it up', () => {
    const green = (id: string, sort: number) => ({ ...staple(id, 'grønt', null), sort })
    const kit: StapleKit = { ...KIT, staples: [...KIT.staples, green('groentsagsstave', 30), green('simpel-salat', 31)] }
    const whole = composed([side('a')], { fresh_gap: true, fresh_staple: true, greens: ['groentsagsstave', 'simpel-salat'] })
    expect(composePlate(main, whole, kit, ctx())).toEqual({ staple: null, side: null, topping: expect.objectContaining({ id: 'groentsagsstave' }) })
    expect(composePlate(main, whole, kit, ctx({ dinners: [{ ...dinner(3, ['x']), topping: { id: 'groentsagsstave' } }] })).topping?.id).toBe('simpel-salat')
    expect(composePlate(main, whole, kit, ctx({ asked: true }))).toMatchObject({ topping: null, side: { id: 'a' } })
    const stew = composed([side('a')], { starch_gap: true, veg_gap: true, fresh_staple: true, greens: ['simpel-salat'] })
    expect(composePlate(main, stew, kit, ctx())).toMatchObject({ staple: { id: 'kartofler' }, side: null, topping: { id: 'simpel-salat' } })
    const full = [5, 6].map((d) => ({ ...dinner(d, ['x']), topping: { id: 'simpel-salat' } }))
    expect(composePlate(main, stew, kit, ctx({ dinners: full }))).toMatchObject({ staple: { id: 'kartofler' }, side: { id: 'a' }, topping: null })
  })

  it('gives a soup the family asks a side for the cuisine bread', () => {
    const soup = { ...main, pairing: pairing({ soup: true }) }
    expect(composePlate(soup, composed([side('a')], { needs_side: false }), KIT, ctx({ asked: true }))).toMatchObject({ staple: { id: 'broed' }, side: null })
  })
})
