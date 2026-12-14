import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { PastDay } from './Madplan'
import type { Dinner, Recipe } from './types'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))

const dish = (id: string, rating: number | null, over: Partial<Recipe> = {}) =>
  ({ id, name: id, rating, main_protein: 'fish', meal_type: 'main', tags: [], dish_type: [], ...over }) as unknown as Recipe
const dinner = (main: Recipe, side: Recipe | null): Dinner => ({ day: 0, date: '2026-12-07', main, side, kept: true }) as Dinner
const render = (d: Dinner) => renderToStaticMarkup(<ul><PastDay date="2026-12-07" dinner={d} flash={false} onSheet={() => {}} /></ul>)
const shown = (html: string) => [...html.matchAll(/aria-label="(\d) af 5 stjerner"/g)].map((m) => Number(m[1]))

describe('eaten evening row', () => {
  it('shows the side its own stars after the main', () => {
    const html = render(dinner(dish('laks', 4), dish('salat', 5, { meal_type: 'side' })))
    expect(shown(html)).toEqual([4, 5])
    expect(html.indexOf('+ salat')).toBeLessThan(html.lastIndexOf('stars-shown'))
    expect(html).not.toContain('Bedøm')
  })
  it('keeps the main its stars and asks for a rating while the side is unrated', () => {
    const html = render(dinner(dish('laks', 4), dish('salat', null, { meal_type: 'side' })))
    expect(shown(html)).toEqual([4])
    expect(html).toContain('Bedøm')
    expect(html).toContain('past-day asking')
  })
  it('shows no side stars when the side review was deleted', () => {
    const html = render(dinner(dish('laks', 3), dish('salat', null, { meal_type: 'side', review_deleted: true })))
    expect(shown(html)).toEqual([3])
  })
})
