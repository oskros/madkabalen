import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { festWorld, POOLS, type Dish, type Row } from './festWorld'

const SHOTS = process.env.FEST_SHOTS
const COURSES = ['snacks', 'forret', 'mellemret', 'hovedret', 'ost', 'dessert', 'petit_four']
const LABELS = ['Snacks', 'Forret', 'Mellemret', 'Hovedret', 'Ost', 'Dessert', 'Petit four']

const LONG: Record<string, Dish[]> = Object.fromEntries(COURSES.map((c, ci) => [c, Array.from({ length: 5 }, (_, i): Dish => ({
  id: `${c}-${i}`,
  name: `${['Langtidsbagt', 'Sprødstegt', 'Hjemmelavet', 'Krydderristet', 'Lynmarineret'][i]} ${LABELS[ci].toLowerCase()} med rødbedespirer, peberrodsflødeskum og karamelliserede skalotteløg nr. ${i + 1}`,
  heroes: [`${c}-hero-${i}`], yield: c === 'snacks' ? 'stk' : undefined, meal: c === 'hovedret' ? 'main' : undefined,
}))]))

const FEW: Record<string, Dish[]> = { ...POOLS, forret: [], mellemret: [] }

const BENT: Record<string, Dish[]> = {
  ...POOLS,
  forret: [{ id: 'gazpacho', name: 'Gazpacho', heroes: ['agurk'], pairing: { veg_off: ['agurk', 'tomat'], starchy: true } }],
  mellemret: [{ id: 'risotto', name: 'Svamperisotto', heroes: ['svampe'], pairing: { starchy: true, cold_off: true } }],
  ost: [{ id: 'chutney', name: 'Æblechutney', heroes: ['æble'], yield: 'glas', pairing: { needs_met: false } }],
}

const menu = (over: Row): Row => ({ id: 'm', name: 'Menu', date: '2026-12-31', serve_at: '19:00:00', people: 8, focus: 'blandet', cuisine: null, courses: { forret: 1, hovedret: 1, dessert: 1 }, avoid_groups: [], allergies: [], avoid: [], list_id: null, ...over })

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const w = page.viewportSize()!.width
  await page.screenshot({ path: join(SHOTS, `${name}-${info.project.name}-${w}.png`), fullPage: true, animations: 'disabled', caret: 'hide' })
}

async function noOverflow(page: Page, where: string) {
  const over = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const bad: string[] = []
    if (document.documentElement.scrollWidth > vw) bad.push(`page scrollWidth ${document.documentElement.scrollWidth} > ${vw}`)
    for (const el of document.querySelectorAll<HTMLElement>('.fest-page *, [role="dialog"] *')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') bad.push(`${el.tagName}.${el.className} ${Math.round(r.left)}-${Math.round(r.right)}`)
    }
    return bad.slice(0, 5)
  })
  expect(over, `horizontal overflow on ${where}`).toEqual([])
}

async function noEmDash(page: Page, where: string) {
  const text = await page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement
    clone.querySelectorAll('.fest-dish-name, .fest-step-dish, .fest-row-name').forEach((e) => e.remove())
    return clone.innerText
  })
  expect(text.includes('\u2014'), `em dash in UI copy on ${where}`).toBe(false)
}

const widths = (info: TestInfo) => (info.project.name.startsWith('phone') ? [Number(process.env.FEST_W ?? 360)] : [1280])

test('Festmenuer edge: empty list', async ({ page }, info) => {
  for (const w of widths(info)) {
    await page.setViewportSize({ width: w, height: 800 })
    const { settled } = await boot(page, { tweak: (wd) => festWorld(wd, POOLS, []), hash: '#festmenuer' }, w > 900)
    await expect(page.getByText('Ingen menuer.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ny menu' })).toHaveCount(1)
    await settled()
    await noOverflow(page, `empty ${w}`)
    await noEmDash(page, 'empty')
    await shot(page, info, 'edge-empty')
  }
})

test('Festmenuer edge: a long menu, 3 dishes per course, 20 guests, long names', async ({ page }, info) => {
  for (const w of widths(info)) {
    await page.setViewportSize({ width: w, height: 900 })
    const courses = Object.fromEntries(COURSES.map((c) => [c, 3]))
    const { settled, tables, errors } = await boot(page, { tweak: (wd) => festWorld(wd, LONG, [menu({ id: 'long', name: 'Sølvbryllup hos mormor og morfar i sommerhuset ved Vesterhavet', people: 20, courses })]), hash: '#festmenuer/long' }, w > 900)
    await expect(page.getByRole('region', { name: 'Petit four' })).toBeVisible()
    await expect.poll(() => tables.menu_courses.length).toBe(21)
    for (const l of LABELS) await expect(page.getByRole('region', { name: l }).getByRole('listitem')).toHaveCount(3)
    const sn = await page.getByRole('region', { name: 'Snacks' }).locator('.fest-dish-sub').first().innerText()
    expect(sn).toContain('34 stk.')
    const hv = await page.getByRole('region', { name: 'Hovedret' }).locator('.fest-dish-sub').first().innerText()
    expect(hv).toContain('20 små portioner')
    expect(await page.getByRole('region', { name: 'Ost' }).locator('.fest-dish-sub').first().innerText()).toContain('1 opskrift')
    await settled()
    await noOverflow(page, `long ${w}`)
    await noEmDash(page, 'long')
    await shot(page, info, 'edge-long')
    expect(errors).toEqual([])
  }
})

test('Festmenuer edge: a diet with few dishes leaves courses empty, with no way to fill them', async ({ page }, info) => {
  for (const w of widths(info)) {
    await page.setViewportSize({ width: w, height: 900 })
    const { settled } = await boot(page, { tweak: (wd) => festWorld(wd, FEW, [menu({ id: 'few', name: 'Vegansk nytår', courses: { forret: 1, mellemret: 1, hovedret: 1 } })]), hash: '#festmenuer/few' }, w > 900)
    const forret = page.getByRole('region', { name: 'Forret' })
    await expect(forret.getByText('Ingen ret passer.')).toBeVisible()
    await expect(forret.getByRole('button', { name: 'Byt' })).toHaveCount(0)
    await settled()
    await noOverflow(page, `few ${w}`)
    await shot(page, info, 'edge-few')
  }
})

test('Festmenuer edge: a dish that bends the season, the starch or the ost says so on its card', async ({ page }, info) => {
  for (const w of widths(info)) {
    await page.setViewportSize({ width: w, height: 900 })
    const { settled } = await boot(page, { tweak: (wd) => festWorld(wd, BENT, [menu({ id: 'bent', name: 'Vintermenu', date: '2027-02-13', courses: { forret: 1, mellemret: 1, hovedret: 1, ost: 1 } })]), hash: '#festmenuer/bent' }, w > 900)
    await expect(page.getByRole('region', { name: 'Forret' }).getByText('Uden for sæson')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Mellemret' }).getByText('Mættende igen')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Mellemret' }).getByText('Kold ret om vinteren')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Ost' }).getByText('Uden ost')).toBeVisible()
    await settled()
    await noOverflow(page, `bent ${w}`)
    await noEmDash(page, 'bent')
    await shot(page, info, 'edge-bent')
  }
})

test('Festmenuer edge: form limits, no courses, 1 guest, a past date, two menus on one day', async ({ page }, info) => {
  const { settled, tables } = await boot(page, { tweak: (wd) => festWorld(wd, POOLS, [menu({ id: 'a', name: 'Frokost', date: '2026-12-24', serve_at: '12:00:00' })]), hash: '#festmenuer' }, !info.project.name.startsWith('phone'))
  await page.getByRole('button', { name: 'Ny menu' }).click()
  const form = dialog(page)
  for (const c of ['Forret', 'Hovedret', 'Dessert']) await form.getByRole('button', { name: `Færre: ${c}` }).click()
  await form.getByLabel('Navn').fill('Aften')
  await form.locator('input[type="date"]').fill('2026-12-24')
  await form.getByRole('button', { name: 'Flere gæster' }).click()
  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(form.getByRole('alert')).toHaveText('Vælg mindst én ret.')
  await form.getByRole('button', { name: 'Flere: Hovedret' }).click()
  for (let i = 0; i < 3; i++) await form.getByRole('button', { name: 'Færre gæster' }).click()
  await expect(form.locator('output[aria-label="Gæster"]')).toHaveText('1')
  await expect(form.getByRole('button', { name: 'Færre gæster' })).toBeDisabled()
  await noOverflow(page, 'form')
  await noEmDash(page, 'form')
  await shot(page, info, 'edge-form')
  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Aften' })).toBeVisible()
  await expect(page.getByText('1 gæst').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Hovedret' }).getByText('1 portion', { exact: false })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('region', { name: 'Kommende' }).getByRole('link')).toHaveCount(2)
  await settled()
  await shot(page, info, 'edge-two-same-day')

  await page.getByRole('button', { name: 'Ny menu' }).click()
  const f2 = dialog(page)
  expect(await f2.locator('input[type="date"]').getAttribute('min')).toBe('2026-12-09')
  await f2.getByLabel('Navn').fill('Fortid')
  await f2.locator('input[type="date"]').fill('2026-12-01')
  await f2.getByRole('button', { name: 'Flere gæster' }).click()
  await f2.getByRole('button', { name: 'Lav menu' }).click()
  await expect(f2.getByRole('alert')).toHaveText('Vælg en dato fra i dag.')
  await expect(f2.getByRole('button', { name: /^Dato/ })).toBeFocused()
  expect(await f2.locator('input[type="date"]').getAttribute('max')).toBe('2027-12-10')
  await f2.locator('input[type="date"]').fill('2027-12-11')
  await f2.getByRole('button', { name: 'Lav menu' }).click()
  await expect(f2.getByRole('alert')).toHaveText('Vælg en dato inden for et år.')
  expect(tables.menus.some((m) => m.name === 'Fortid')).toBe(false)
})

test('Festmenuer edge: a dish already on the menu whose do-ahead is past says For sent', async ({ page }, info) => {
  await boot(page, { tweak: (wd) => {
    festWorld(wd, POOLS, [menu({ id: 'late', name: 'Snart', date: '2026-12-10', courses: { hovedret: 1, petit_four: 1 } })])
    wd.tables.menu_courses = [
      { menu_id: 'late', course: 'hovedret', slot: 1, recipe_id: 'helstegt-torsk' },
      { menu_id: 'late', course: 'petit_four', slot: 1, recipe_id: 'romkugler' },
    ]
  }, hash: '#festmenuer/late' }, !info.project.name.startsWith('phone'))
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.getByRole('button', { name: 'Forbered' }).click()
  const ahead = phone ? dialog(page) : page.getByRole('complementary', { name: 'Forbered' })
  await expect(ahead.getByText('For sent')).toHaveCount(1)
  await expect(ahead.locator('.fest-step', { hasText: 'Romkugler' }).getByText('For sent')).toBeVisible()
  await shot(page, info, 'edge-late')
})

test('Festmenuer edge: a dish gone from the pool leaves a place Byt can fill', async ({ page }, info) => {
  const { tables } = await boot(page, { tweak: (wd) => {
    festWorld(wd, POOLS, [menu({ id: 'gone', name: 'Væk' })])
    wd.tables.menu_courses = [
      { menu_id: 'gone', course: 'forret', slot: 1, recipe_id: 'skjult-ret' },
      { menu_id: 'gone', course: 'hovedret', slot: 1, recipe_id: 'helstegt-torsk' },
      { menu_id: 'gone', course: 'dessert', slot: 1, recipe_id: 'citron-fromage' },
    ]
  }, hash: '#festmenuer/gone' }, !info.project.name.startsWith('phone'))
  const forret = page.getByRole('region', { name: 'Forret' })
  await expect(forret.getByText('Ingen ret passer.')).toBeVisible()
  await forret.getByRole('button', { name: 'Byt' }).click()
  await expect(forret.getByText('Ingen ret passer.')).toHaveCount(0)
  await expect.poll(() => tables.menu_courses.find((c) => c.menu_id === 'gone' && c.course === 'forret')?.recipe_id).not.toBe('skjult-ret')
})

test('Festmenuer edge: 40 guests get a portion of every dish, and snacks count in pieces', async ({ page }, info) => {
  await boot(page, { tweak: (wd) => festWorld(wd, POOLS, [menu({ id: 'big', name: 'Stort', people: 40, courses: { snacks: 2, hovedret: 1, dessert: 2 } })]), hash: '#festmenuer/big' }, !info.project.name.startsWith('phone'))
  await expect(page.getByRole('region', { name: 'Snacks' }).getByText('100 stk.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Snacks' }).getByText('40 små portioner')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Hovedret' }).getByText('40 portioner')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dessert' }).getByText('40 små portioner')).toHaveCount(2)
})

test('Festmenuer edge: a member who is not admin sees no Festmenuer', async ({ page }, info) => {
  await boot(page, { tweak: (wd) => {
    festWorld(wd, POOLS, [menu({ id: 'm1', name: 'Nytår' })])
    wd.rpc.is_admin = false
  }, hash: '#madplan' }, !info.project.name.startsWith('phone'))
  await page.locator('.menu-tab').click()
  await expect(dialog(page).getByRole('link', { name: 'Indstillinger' }).or(dialog(page).getByRole('link').first())).toBeVisible()
  await expect(dialog(page).getByRole('link', { name: 'Festmenuer' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    location.hash = '#festmenuer/m1'
  })
  await expect(page).toHaveURL(/#madplan/)
})

test('Festmenuer edge: a non-admin sees no Festmenu link on the menu\'s list', async ({ page }, info) => {
  const { settled } = await boot(page, { tweak: (wd) => {
    festWorld(wd, POOLS, [menu({ id: 'm1', name: 'Nytår', list_id: 'L' })])
    wd.rpc.is_admin = false
    wd.tables.shopping_lists.push({ ...wd.tables.shopping_lists[0], id: 'L', name: 'Nytår', kind: 'dagligvarer', group_by: 'varegruppe', private: false, is_default: false })
    wd.tables.list_items.push({ ...wd.tables.list_items[0], id: 'li1', list_id: 'L', menu_id: 'm1', plan_id: null, plan_date: null, key: 'torsk', name: 'torsk', checked_at: null, cleared_at: null, have_at: null, buy_on: '2026-12-31' })
  }, hash: '#lister/L' }, !info.project.name.startsWith('phone'))
  await settled()
  await expect(page.getByText('torsk', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Festmenu:/ })).toHaveCount(0)
})

test('Festmenuer edge: a recipe opened from a menu shows every guest, with the amounts of the course portion', async ({ page }, info) => {
  const pools: Record<string, Dish[]> = { hovedret: [{ id: 'laks-citron', name: 'Ovnbagt laks med citron og dild', heroes: ['laks'], protein: 'fish', meal: 'main' }], mellemret: [{ id: 'linsedal', name: 'Rød linsedal med kokosmælk', heroes: ['linser'], kind: 'soup', meal: 'main' }] }
  const { settled } = await boot(page, { tweak: (wd) => {
    const keep = wd.tables.recipes.filter((r) => ['laks-citron', 'linsedal'].includes(String(r.id)))
    festWorld(wd, pools, [menu({ id: 'p', name: 'Portion', people: 9, courses: { mellemret: 1, hovedret: 1 } })])
    wd.tables.recipes = [...keep, ...wd.tables.recipes.filter((r) => !['laks-citron', 'linsedal'].includes(String(r.id)))]
  }, hash: '#festmenuer/p' }, !info.project.name.startsWith('phone'))
  const want: Record<string, string> = { Mellemret: '800 g', Hovedret: '1350 g' }
  const shown: Record<string, string> = { Mellemret: '9 små portioner', Hovedret: '9 portioner' }
  await expect(page.getByRole('region', { name: 'Mellemret' }).getByText('9 små portioner')).toBeVisible()
  await settled()
  await shot(page, info, 'edge-portion-card')
  for (const course of ['Mellemret', 'Hovedret']) {
    const region = page.getByRole('region', { name: course })
    const sub = (await region.locator('.fest-dish-sub').first().innerText()).split(' · ')[0]
    await region.locator('.fest-dish-open').first().click()
    const sheet = dialog(page)
    await expect(sheet.getByText('laksefilet', { exact: false }).or(sheet.getByText('Ingredienser')).first()).toBeVisible()
    await settled()
    expect(sub).toBe(shown[course])
    await expect(sheet.getByRole('textbox', { name: 'Personer' })).toHaveValue('9')
    await expect(sheet.getByRole('row', { name: /laksefilet/ })).toContainText(want[course])
    await expect(sheet.getByText('Små portioner: 56 % af opskriftens.')).toHaveCount(course === 'Mellemret' ? 1 : 0)
    await shot(page, info, `edge-portion-${course}`)
    await sheet.getByRole('button', { name: 'Luk' }).first().click()
  }
})

test('Festmenuer edge: the date field reads Vælg dato, then the picked date, and fits beside Kl. at 130% text', async ({ page }, info) => {
  await boot(page, { tweak: (wd) => festWorld(wd, POOLS, []), hash: '#festmenuer' }, !info.project.name.startsWith('phone'))
  await page.getByRole('button', { name: 'Ny menu' }).click()
  const form = dialog(page)
  const field = form.getByRole('button', { name: /^Dato/ })
  await expect(field).toHaveText('Vælg dato')
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await expect(field).toHaveAccessibleName('Dato')
  const box = (await field.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  await noOverflow(page, 'date empty')
  await shot(page, info, 'date-empty')
  await field.evaluate((el) => {
    const input = el.parentElement!.querySelector('input')!
    input.showPicker = () => { input.dataset.opened = String(Number(input.dataset.opened ?? 0) + 1) }
  })
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(form.locator('input[type="date"]')).toHaveAttribute('data-opened', '1')
  await form.locator('input[type="date"]').fill('2026-12-31')
  await expect(field).toHaveText('Tor 31. dec')
  await expect(field).toHaveAccessibleName('Dato: Tor 31. dec')
  await noOverflow(page, 'date picked')
  await shot(page, info, 'date-picked')
  for (const scale of [1, 1.3]) {
    await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)
    const fit = await field.evaluate((el) => {
      const text = el.querySelector('span')!
      const select = el.closest('.fest-when')!.querySelector('select')!
      const b = el.getBoundingClientRect(), s = select.getBoundingClientRect()
      return { oneLine: text.getBoundingClientRect().height < parseFloat(getComputedStyle(text).lineHeight) * 1.5, inside: text.getBoundingClientRect().right <= b.right + 0.5, apart: b.right <= s.left + 0.5 || b.bottom <= s.top + 0.5 }
    })
    expect(fit, `date field at ${scale * 100}%`).toEqual({ oneLine: true, inside: true, apart: true })
    await noOverflow(page, `date at ${scale * 100}%`)
    if (scale > 1) await shot(page, info, 'date-picked-130')
  }
})
