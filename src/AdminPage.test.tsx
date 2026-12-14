import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({ isAdmin: async () => false }))
import { AdminPage, AdminView } from './AdminPage'
import type { FamilyStats, UserStats } from './api'

const USER: UserStats = {
  email: 'anna@example.test', family_id: 'f1', family: 'Familien Test', joined_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-10T10:00:00Z', last_active_at: null, onboarded: true,
  ratings: 3, comments: 1, chat_messages: 1200, sous_requests: 0, lists: 1, items_added: 20, items_checked: 9, push_devices: 1, plans: 4, dinners: 21,
}
const FAMILY: FamilyStats = { id: 'f1', name: 'Familien Test', created_at: '2026-12-01T10:00:00Z', members: 2, onboarded: 1, plans: 4, saved_plans: 3, trashed_plans: 1, dinners: 21, hidden_recipes: 2 }
const DATA = {
  emails: [
    { email: 'anna@example.test', added_at: '2026-12-01T09:00:00Z', has_account: true },
    { email: 'bo@example.test', added_at: '2026-12-05T09:00:00Z', has_account: false },
  ],
  users: [USER, { ...USER, email: 'bo@example.test', onboarded: false, ratings: 2, chat_messages: 34 }, { ...USER, email: 'solo@example.test', family_id: null, family: null, plans: 0, dinners: 0 }],
  families: [FAMILY, { ...FAMILY, id: 'f2', name: 'Larsen', members: 1, onboarded: 1, plans: 2, dinners: 5 }],
}
const html = () => renderToStaticMarkup(<AdminView data={DATA} onChanged={() => {}} />)
const rowOf = (markup: string, head: string) => markup.match(new RegExp(`<tr><th scope="row"[^>]*>${head}[\\s\\S]*?</tr>`))?.[0] ?? ''

describe('AdminPage', () => {
  it('shows nothing before the database says the account is an admin', () => {
    const page = renderToStaticMarkup(<AdminPage />)
    expect(page).toContain('Admin')
    expect(page).not.toContain('Tilladte e-mails')
  })

  it('lists each allowed email with its date, whether it has an account, and a remove button', () => {
    expect(html()).toContain('Tilladte e-mails')
    expect(html()).toMatch(/anna@example\.test<\/span><small class="row-sub">1\. dec\. · har konto/)
    expect(html()).toMatch(/bo@example\.test<\/span><small class="row-sub">5\. dec\. · ingen konto/)
    expect(html()).toContain('aria-label="Fjern bo@example.test"')
  })

  it('puts the users in a table with a caption, column and row headers, and family columns marked', () => {
    const h = html()
    expect(h).toContain('<caption class="admin-caption">Brugere</caption>')
    expect(h).toContain('<th scope="colgroup" colSpan="2" class="admin-group">Familien</th>')
    expect(h).toContain('<th scope="col" class="num">Sous-beskeder</th>')
    expect(rowOf(h, 'anna')).toContain('<th scope="row" title="anna@example.test">anna<span class="admin-domain">@example.test</span></th>')
    expect(h).not.toContain('Sous-kald')
    expect(rowOf(h, 'anna')).toContain('<td class="num">1.200</td>')
  })

  it('totals the users: sums, onboarded out of all, and each family once', () => {
    const total = rowOf(html(), 'I alt')
    expect(total).toMatch(/^<tr><th scope="row">I alt<\/th><td><\/td><td><\/td><td><\/td>/)
    expect(total).toContain('<td class="num">2/3</td>')
    expect(total).toContain('<td class="num">2.434</td>')
    expect(total).toContain('<td class="num admin-group-start">4</td><td class="num">21</td>')
  })

  it('leaves the family cells empty for someone without a family', () => {
    const solo = rowOf(html(), 'solo')
    expect(solo).toContain('<td>1.12.</td><td>10.12.</td><td>aldrig</td>')
    expect(solo).toContain('<td class="num admin-group-start"></td><td class="num"></td>')
  })

  it('puts the families in their own table with a totals row', () => {
    const h = html()
    expect(h).toContain('<caption class="admin-caption">Familier</caption>')
    expect(rowOf(h, 'Larsen')).toContain('<td class="num">1/1</td>')
    const total = rowOf(h.slice(h.indexOf('Familier</caption>')), 'I alt')
    expect(rowOf(h, 'Larsen')).toContain('<td>1.12.</td>')
    expect(total).toContain('<td class="num">3</td><td class="num">2/3</td><td class="num">6</td>')
    expect(total).toContain('<td class="num">26</td><td class="num">4</td></tr>')
  })
})
