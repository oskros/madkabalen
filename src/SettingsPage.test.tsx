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
  it('folds into a Kost row and a Spiser ikke row showing the diet and what else is left out', () => {
    const household = { id: 'H', avoid_groups: ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'egg'], avoid: ['koriander', 'svampe'] } as unknown as Household
    const html = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} />)
    const rows = [...html.matchAll(/<button[^>]*aria-expanded="false"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, '|').split('|').filter(Boolean))
    expect(rows).toEqual([['Kost', 'Vegetar'], ['Spiser ikke', '3 valgt']])
    expect(html).not.toContain('role="combobox"')
  })

  it('names up to two picks in the folded row', () => {
    const household = { id: 'H', avoid_groups: ['egg'], avoid: ['koriander'] } as unknown as Household
    const html = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} />)
    expect(html).toContain('<span class="diet-value">Æg, Koriander</span>')
  })

  it('unfolded for setup, the diet the groups cover is picked, its groups locked as covered, and extras excluded', () => {
    const household = { id: 'H', avoid_groups: ['red_meat', 'poultry', 'pork', 'dairy'], avoid: [] } as unknown as Household
    const html = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} unfolded />)
    expect(html).toMatch(/<label class="diet-option on"><input type="radio" class="diet-input" name="diet-kost" checked=""\/>.*?<span>Pescetar/)
    expect(html).toMatch(/<label class="diet-check covered"><input type="checkbox" class="diet-input" disabled="" checked=""\/>.*?<span>Svinekød<small class="row-sub"><span class="diet-sr">Dækket af <\/span>Pescetar<\/small>/)
    expect(html).toMatch(/<label class="diet-check on"><input type="checkbox" class="diet-input" checked=""\/>.*?<span>Mælke\u00ADprodukter<\/span>/)
  })

  it('Vegansk locks every animal group but Honning, which stays a free choice ticked or not', () => {
    const groups = ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg']
    for (const avoid_groups of [[...groups, 'honey'], groups]) {
      const household = { id: 'H', avoid_groups, avoid: [] } as unknown as Household
      const html = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} unfolded />)
      expect(html).toMatch(/<label class="diet-option on"><input type="radio" class="diet-input" name="diet-kost" checked=""\/>.*?<span>Vegansk/)
      expect(html.match(/<label class="diet-check covered">/g)).toHaveLength(7)
      const honey = avoid_groups.includes('honey') ? 'diet-check preset on"><input type="checkbox" class="diet-input" checked=""/>' : 'diet-check preset"><input type="checkbox" class="diet-input"/>'
      expect(html).toContain(`<label class="${honey}`)
      expect(html).toMatch(/<span>Honning<small class="row-sub"><span class="diet-sr">Valgfri i <\/span>Vegansk<\/small><\/span>/)
      const folded = renderToStaticMarkup(<DietSettings household={household} onChange={() => {}} />)
      expect(folded).toMatch(/<span>Kost<\/span>.*?Vegansk.*?<span>Spiser ikke<\/span>.*?Intet ekstra/)
    }
  })
})
