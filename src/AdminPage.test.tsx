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
  users: [
    USER,
    { ...USER, email: 'bo@example.test', onboarded: false, ratings: 2, chat_messages: 34, last_active_at: '2026-12-12T10:00:00Z' },
    { ...USER, email: 'solo@example.test', family_id: null, family: null, plans: 0, dinners: 0, ratings: 0 },
  ],
  families: [FAMILY, { ...FAMILY, id: 'f2', name: 'Larsen', members: 1, onboarded: 1, plans: 2, dinners: 5 }],
}
const html = (layout?: 'sheets' | 'households') => renderToStaticMarkup(<AdminView data={DATA} onChanged={() => {}} layout={layout} />)
const rowOf = (markup: string, head: string) => markup.match(new RegExp(`<tr[^>]*><th scope="row[^>]*>${head}[\\s\\S]*?</tr>`))?.[0] ?? ''
const sheet = (markup: string, id: string) => markup.slice(markup.indexOf(`aria-labelledby="${id}"><thead>`))

describe('AdminPage', () => {
  it('shows nothing before the database says the account is an admin', () => {
    const page = renderToStaticMarkup(<AdminPage />)
    expect(page).toContain('Admin')
    expect(page).not.toContain('Tilladte e-mails')
  })

  it('lists each allowed email in one row: address, account mark, date and a remove button', () => {
    const h = html()
    expect(h).toContain('Tilladte e-mails')
    expect(h).toMatch(/title="anna@example\.test" aria-expanded="false">anna@example\.test<\/button><\/th><td class="num admin-yes"><svg[\s\S]*?har konto<\/span><\/td><td class="num">1\/12<\/td>/)
    expect(h).toMatch(/bo@example\.test<\/button><\/th><td class="num admin-quiet">–<span class="admin-sr">ingen konto<\/span><\/td><td class="num">5\/12<\/td>/)
    expect(h).toContain('aria-label="Fjern bo@example.test"')
  })

  it('shows users by their local part, with short labels naming their column in full', () => {
    const h = sheet(html(), 'admin-users')
    expect(h).toContain('<th scope="col" title="Sous-beskeder" aria-label="Sous-beskeder" class="num">Sous</th>')
    expect(h).toContain('<th scope="col" title="Push-enheder" aria-label="Push-enheder" class="num admin-wide">Push</th>')
    expect(rowOf(h, 'anna')).toContain('<th scope="row" class="admin-name" title="anna@example.test">anna</th>')
    expect(rowOf(h, 'anna')).toContain('<td class="num">1.200</td>')
    expect(h).not.toContain('Sous-kald')
  })

  it('marks never and zero as quiet', () => {
    const solo = rowOf(sheet(html(), 'admin-users'), 'solo')
    expect(solo).toContain('<td class="num">1/12</td><td class="num admin-wide">10/12</td><td class="num admin-quiet">–</td>')
    expect(solo).toContain('<td class="num admin-quiet">0</td>')
  })

  it('totals the users: sums, onboarded out of all, newest dates', () => {
    const total = rowOf(sheet(html(), 'admin-users'), 'I alt')
    expect(total).toContain('<td class="num">1/12</td><td class="num admin-wide">10/12</td><td class="num">12/12</td><td class="num">2/3</td><td class="num">5</td>')
    expect(total).toContain('<td class="num">2.434</td>')
  })

  it('puts the families in their own sheet with members and a totals row', () => {
    const h = sheet(html(), 'admin-families')
    expect(h).toContain('<th scope="col" title="Medlemmer" aria-label="Medlemmer" class="num">Medl</th>')
    expect(rowOf(h, 'Larsen')).toContain('<td class="num">1/12</td><td class="num">1</td><td class="num">1</td><td class="num">2</td>')
    expect(rowOf(h, 'I alt')).toContain('<td class="num">3</td><td class="num">2</td><td class="num">6</td>')
    expect(rowOf(h, 'I alt')).toContain('<td class="num">26</td><td class="num">4</td></tr>')
  })

  it('groups users under their family in the household layout, with family subtotals', () => {
    const h = html('households')
    expect(h).not.toContain('admin-users')
    expect(h).toContain('<th scope="rowgroup" colSpan="3" class="admin-name" title="Familien Test">Familien Test</th><td class="num">1/2</td><td class="num">5</td><td class="num">1.234</td>')
    expect(h).toContain('<th scope="rowgroup" colSpan="3" class="admin-name">Uden familie</th><td class="num">1/1</td>')
    expect(h).toContain('title="Larsen">Larsen</th><td class="num">1/1</td>')
    const total = rowOf(h, 'I alt')
    expect(total).toContain('<td class="num">2/3</td><td class="num">5</td><td class="num">2.434</td>')
    expect(total).toContain('<td class="num">6</td><td class="num">26</td>')
  })
})
