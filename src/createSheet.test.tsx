import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))
import type { Household } from './api'
import { CreateSheet } from './CreateSheet'

const HOUSEHOLD = { avoid: [], avoid_groups: [], allergies: [], max_minutes: null } as unknown as Household

const markup = () => renderToStaticMarkup(
  <CreateSheet plans={[]} today="2026-12-11" household={HOUSEHOLD} onClose={() => {}} onCreate={() => {}} />,
)

describe('Konfigurér madplan', () => {
  it('keeps the fields in place but unreachable while closed, so they can fold out', () => {
    const html = markup()
    const toggle = html.match(/<button class="settings-summary plan-setting create-plan-settings"[^>]*>/)?.[0] ?? ''
    expect(toggle).toContain('aria-expanded="false"')
    const id = toggle.match(/aria-controls="([^"]+)"/)?.[1]
    expect(id).toBeTruthy()
    const panel = html.match(new RegExp(`<div id="${id}"[^>]*>`))?.[0] ?? ''
    expect(panel).toContain('class="collapse"')
    expect(panel).toMatch(/\binert=""/)
    expect(html.slice(html.indexOf(panel))).toContain('Skal med i ugen')
  })

  it('marks the diet and favourite counts as minimums, and names a count of 0 as no requirement', () => {
    const html = markup()
    expect(html).toContain('<span class="field-label">Minimum</span>')
    expect(html).toMatch(/<output aria-label="Favoritdage: intet krav">0<\/output>/)
    expect(html).toMatch(/<output aria-label="Fiskedage: intet krav">0<\/output>/)
  })
})
