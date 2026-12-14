import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({ isAppAdmin: async () => false }))
import { AdminPage, AdminView } from './AdminPage'
import type { AppTotals, UserStats } from './api'

const TOTALS: AppTotals = {
  users: 6, onboarded: 5, households: 4, allowlist: 9, plans: 12, saved_plans: 8, trashed_plans: 1, dinners: 70,
  ratings: 30, comments: 4, chat_messages: 1234, sous_requests: 50, lists: 7, items: 300, push_devices: 2, hidden_recipes: 3,
}
const USER: UserStats = {
  email: 'anna@example.test', family: 'Familien Test', joined_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-10T10:00:00Z', last_active_at: null, onboarded: true,
  ratings: 3, comments: 1, chat_messages: 0, sous_requests: 0, lists: 1, items_added: 20, items_checked: 9, push_devices: 1,
  family_members: 2, plans: 4, saved_plans: 3, dinners: 21, hidden_recipes: 0,
}
const DATA = {
  emails: [
    { email: 'anna@example.test', added_at: '2026-12-01T09:00:00Z', has_account: true },
    { email: 'bo@example.test', added_at: '2026-12-05T09:00:00Z', has_account: false },
  ],
  users: [USER, { ...USER, email: 'solo@example.test', family: null }],
  totals: TOTALS,
}

describe('AdminPage', () => {
  it('shows nothing before the database says the account is an admin', () => {
    const html = renderToStaticMarkup(<AdminPage />)
    expect(html).toContain('Admin')
    expect(html).not.toContain('Tilladte e-mails')
  })

  it('lists each allowed email with its date, whether it has an account, and a remove button', () => {
    const html = renderToStaticMarkup(<AdminView data={DATA} onChanged={() => {}} />)
    expect(html).toContain('Tilladte e-mails')
    expect(html).toMatch(/anna@example\.test<\/span><small class="row-sub">1\. dec\. · har konto/)
    expect(html).toMatch(/bo@example\.test<\/span><small class="row-sub">5\. dec\. · ingen konto/)
    expect(html).toContain('aria-label="Fjern bo@example.test"')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Tilføj/)
  })

  it('shows app totals and per-user counts', () => {
    const html = renderToStaticMarkup(<AdminView data={DATA} onChanged={() => {}} />)
    expect(html).toContain('<dt>Beskeder</dt><dd>1.234</dd>')
    expect(html).toContain('<dt>Familier</dt><dd>4</dd>')
    expect(html).toContain('Familien Test · sat op')
    expect(html).toContain('aktiv aldrig')
    expect(html).toContain('<dt>Varer tilføjet</dt><dd>20</dd>')
    expect(html).toContain('<dt>Middage</dt><dd>21</dd>')
  })

  it('leaves the family counts out for someone without a family', () => {
    const html = renderToStaticMarkup(<AdminView data={{ ...DATA, users: [{ ...USER, family: null }] }} onChanged={() => {}} />)
    expect(html).toContain('Ingen familie')
    expect(html).not.toContain('admin-label')
  })
})
