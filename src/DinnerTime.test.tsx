import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Household } from './api'
import { DinnerTime } from './SettingsPage'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))

const household = { id: 'H', dinner_time: '18:00' } as Household

describe('DinnerTime', () => {
  it('names the select by its title only, not by its options or the info button', () => {
    const html = renderToStaticMarkup(<DinnerTime household={household} onChange={() => {}} />)
    expect(html).toContain('<span id="dinner-time-title">Vi spiser kl.</span>')
    expect(html).toMatch(/<select id="dinner-time"[^>]* aria-labelledby="dinner-time-title"/)
    expect(html).not.toMatch(/<label[^>]*>[\s\S]*<select/)
  })
})
