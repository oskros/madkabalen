import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Household } from './api'
import { DietSettings, leaveDialog, shareText } from './SettingsPage'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))

describe('leaving the family', () => {
  it('calls it a deletion for the last member, who types the family name', () => {
    expect(leaveDialog(1)).toEqual({ title: 'Slet familien?', text: 'Alle madplaner og lister slettes.', action: 'Slet familien', typed: true })
  })

  it('lets anyone else leave without typing', () => {
    expect(leaveDialog(3)).toEqual({ title: 'Forlad familien?', text: 'Kræver en ny invitation for at komme tilbage.', action: 'Forlad familien', typed: false })
  })

  it('asks for the name when the members are unknown', () => {
    for (const unknown of [null, 0]) expect(leaveDialog(unknown)).toMatchObject({ title: 'Forlad familien?', text: 'Er du den sidste, slettes familien.', typed: true })
  })
})

describe('source share', () => {
  it('reads as an approximate percentage, or none', () => {
    expect(shareText(0.384)).toBe('ca. 38 % af forslagene')
    expect(shareText(0.004)).toBe('under 1 % af forslagene')
    expect(shareText(0)).toBe('ingen forslag')
  })
})

describe('Spiser ikke', () => {
  it('shows presets, food groups and excluded ingredients as pills, ending with + Ingrediens', () => {
    const household = { id: 'H', avoid_groups: ['pork'], avoid: ['koriander', 'svampe'] } as unknown as Household
    const html = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} />)
    const pills = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
    expect(pills.slice(0, 4)).toEqual(['Alt', 'Pescetar', 'Vegetar', 'Vegansk'])
    expect(pills.slice(-3)).toEqual(['Koriander', 'Svampe (alle slags)', 'Ingrediens'])
    expect(html).toMatch(/aria-pressed="true"[^>]*>.*?Svinekød/)
    expect(html).not.toContain('role="combobox"')
  })
})
