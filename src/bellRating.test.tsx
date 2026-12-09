import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { RateRow } from './Notifications'
import { failed, openNote, pickStars, QUICK_START, saveNote, stored, type QuickRate } from './quickRate'
import type { Recipe } from './types'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))

const laks = { id: 'laks', name: 'Citronlaks', rating: null, main_protein: 'fish', meal_type: 'main' } as unknown as Recipe
const noop = () => {}
const render = (state: QuickRate) =>
  renderToStaticMarkup(<RateRow recipe={laks} side={false} state={state} onOpen={noop} onPick={noop} onNote={noop} onSaveNote={noop} onUndo={noop} onRetry={noop} />)
const filled = (html: string) => (html.match(/<button[^>]*class="on"/g) ?? []).length
const saved4 = stored(pickStars(QUICK_START, 4), { stars: 4, note: '' })

describe('rating row under the bell', () => {
  it('starts with empty stars and nothing else', () => {
    const html = render(QUICK_START)
    expect(filled(html)).toBe(0)
    expect(html).not.toContain('Gemt')
  })
  it('fills the stars as soon as one is tapped', () => {
    const html = render(pickStars(QUICK_START, 4))
    expect(filled(html)).toBe(4)
    expect(html).toContain('aria-checked="true" class="on" aria-label="4 stjerner"')
    expect(html).toContain('Gemmer…')
  })
  it('says Gemt and offers a note and undo once saved, still showing the stars', () => {
    const html = render(saved4)
    expect(filled(html)).toBe(4)
    expect(html).toContain('Gemt')
    expect(html).toContain('Tilføj note')
    expect(html).toContain('Fortryd')
  })
  it('shows a changed rating', () => {
    expect(filled(render(stored(pickStars(saved4, 2), { stars: 2, note: '' })))).toBe(2)
  })
  it('opens a note field, and shows the saved note after', () => {
    const open = render(openNote(saved4, true))
    expect(open).toContain('aria-label="Note"')
    expect(open).toContain('>Gem</button>')
    const withNote = render(stored(saveNote(openNote(saved4, true), 'Mere citron'), { stars: 4, note: 'Mere citron' }))
    expect(withNote).toContain('Mere citron')
    expect(withNote).toContain('Ret note')
    expect(withNote).not.toContain('aria-label="Note"')
  })
  it('shows a failed save with the stars kept and a way to try again', () => {
    const html = render(failed(pickStars(QUICK_START, 3)))
    expect(filled(html)).toBe(3)
    expect(html).toContain('Kunne ikke gemme.')
    expect(html).toContain('Prøv igen')
    expect(html).not.toContain('Gemt')
  })
})
