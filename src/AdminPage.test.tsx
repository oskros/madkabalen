import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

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
    { ...USER, email: 'bo@example.test', onboarded: false, ratings: 2, comments: 2, chat_messages: 34, last_active_at: '2026-12-12T10:00:00Z' },
    { ...USER, email: 'solo@example.test', family_id: null, family: null, plans: 0, dinners: 0, ratings: 0, last_active_at: '2026-12-05T10:00:00Z' },
  ],
  families: [FAMILY, { ...FAMILY, id: 'f2', name: 'Larsen', members: 1, onboarded: 1, plans: 2, dinners: 5 }],
}
const html = () => renderToStaticMarkup(<AdminView data={DATA} onChanged={() => {}} />)
const rowOf = (markup: string, head: string) => markup.match(new RegExp(`<tr[^>]*><th scope="row[^>]*>${head}[\\s\\S]*?</tr>`))?.[0] ?? ''
const sheet = (markup: string, id: string) => markup.slice(markup.indexOf(`aria-labelledby="${id}"><thead>`))

describe('AdminPage', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T12:00:00Z')) })
  afterAll(() => { vi.useRealTimers() })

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

  it('shows users by their local part, with short labels for phones and full names for wide screens', () => {
    const h = sheet(html(), 'admin-users')
    expect(h).toContain('<th scope="col" title="Sous-beskeder" aria-label="Sous-beskeder" class="num"><span class="admin-short">Sous</span><span class="admin-long">Sous-beskeder</span></th>')
    expect(h).toContain('<th scope="col" title="Push-enheder" aria-label="Push-enheder" class="num admin-wide"><span class="admin-short">Push</span><span class="admin-long">Push-enheder</span></th>')
    expect(h).toContain('<th scope="col" title="Familie" class="admin-wide">Familie</th>')
    expect(rowOf(h, 'anna')).toContain('<th scope="row" class="admin-name" title="anna@example.test">anna</th>')
    expect(rowOf(h, 'anna')).toContain('<td class="num">1.200</td>')
    expect(h).not.toContain('Sous-kald')
  })

  it('drops the onboarded, sign-in and review columns from users', () => {
    const head = sheet(html(), 'admin-users').split('</thead>')[0]
    for (const gone of ['Sat op', 'Logget ind', 'Anmeldelser']) expect(head).not.toContain(gone)
  })

  it('shows the later of sign-in and last activity as Aktiv', () => {
    const h = sheet(html(), 'admin-users')
    expect(rowOf(h, 'anna')).toContain('<td class="num">1/12</td><td class="num">10/12</td><td class="num" title="1 anmeldelse">3</td>')
    expect(rowOf(h, 'bo')).toContain('<td class="num">1/12</td><td class="num">12/12</td>')
    expect(rowOf(h, 'solo')).toContain('<td class="num">1/12</td><td class="num">10/12</td>')
  })

  it('counts ratings in the cell and reviews only in its title', () => {
    const h = sheet(html(), 'admin-users')
    expect(rowOf(h, 'bo')).toContain('<td class="num" title="2 anmeldelser">2</td>')
    expect(rowOf(h, 'solo')).toContain('<td class="num admin-quiet" title="1 anmeldelse">0</td>')
  })

  it('marks never and zero as quiet', () => {
    const solo = rowOf(sheet(html(), 'admin-users'), 'solo')
    expect(solo).toContain('<td class="admin-wide admin-quiet">–</td>')
    expect(solo).toContain('<td class="num admin-quiet" title="1 anmeldelse">0</td>')
  })

  it('totals the users: sums, newest dates, all reviews in the ratings title', () => {
    const total = rowOf(sheet(html(), 'admin-users'), 'I alt')
    expect(total).toContain('<td class="num">1/12</td><td class="num">12/12</td><td class="num" title="4 anmeldelser">5</td><td class="num">3</td><td class="num">2.434</td>')
  })

  it('puts the families in their own sheet with members, plans and dinners and a totals row', () => {
    const h = sheet(html(), 'admin-families')
    expect(h).toContain('<th scope="col" title="Medlemmer" aria-label="Medlemmer" class="num"><span class="admin-short">Medl</span><span class="admin-long">Medlemmer</span></th>')
    for (const gone of ['Sat op', 'Gemte madplaner', 'Slettede madplaner', 'Skjulte retter']) expect(h).not.toContain(gone)
    expect(rowOf(h, 'Larsen')).toContain('<td class="num">1/12</td><td class="num">1</td><td class="num">2</td><td class="num">5</td></tr>')
    expect(rowOf(h, 'I alt')).toContain('<td class="num">1/12</td><td class="num">3</td><td class="num">6</td><td class="num">26</td></tr>')
  })

  it('lists each family with its month of Sous cost and a labelled switch', () => {
    const sous = [{ id: 'f1', name: 'Familien Test', llm_enabled: true, month_usd: 1.25 }, { id: 'f2', name: 'Larsen', llm_enabled: false, month_usd: 0 }]
    const h = renderToStaticMarkup(<AdminView data={{ ...DATA, sous }} onChanged={() => {}} />)
    expect(h).toContain('<h3 id="admin-sous">Sous</h3><span class="row-sub">1 af 2</span>')
    const s = sheet(h, 'admin-sous')
    expect(rowOf(s, 'Familien Test')).toMatch(/<td class="num" title="\$1,25">[\d,]+ kr<\/td><td class="admin-action"><input type="checkbox" role="switch" class="switch" aria-label="Sous for Familien Test" checked=""/)
    expect(rowOf(s, 'Larsen')).toContain('<td class="num admin-quiet" title="$0,00">0,00 kr</td>')
    expect(rowOf(s, 'Larsen')).not.toContain('checked')
  })

  it('leaves the Sous list out when the database has no admin_family_sous yet', () => {
    expect(html()).not.toContain('admin-sous')
  })
})
