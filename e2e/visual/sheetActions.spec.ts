import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe, recipesTab } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SHEET_ACTIONS_SHOTS

type Row = Record<string, unknown>

const own = (id: string, name: string, own_status: string, extra: Row = {}): Row => ({
  id, name, own_status, meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 20, pre_prep_minutes: null, pre_prep_note: null,
  ingredients: [{ item: '250 g tempeh', quantity: 250, unit: 'g', ingredient: 'tempeh' }],
  instructions: ['Steg tempeh i ti minutter.'], updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'plant', replaces_id: null,
  declined_reason: null, chips: null, ...extra,
})

const OWN = [
  own('u-review', 'Tempeh test', 'in_review'),
  own('u-ready', 'Linsedal', 'ready'),
  own('u-declined', 'Kartoffelsuppe', 'ready', { declined_reason: 'Mangler mængder på krydderierne' }),
  own('u-tagged', 'Mormors frikadeller', 'tagged', { main_protein: 'pork', chips: { suppe: false, boernevenlig: true } }),
]

function withOwn(w: World) {
  w.rpc.own_recipes = () => structuredClone(OWN)
  w.rpc.recipe_sources = [{ host: 'valdemarsro.dk', recipes: 812 }, { host: 'egne', recipes: OWN.length }]
  w.tables.recipes.push(...OWN.map((r) => ({
    id: r.id, name: r.name, source_url: null, servings: r.servings, prep_minutes: 30, cook_minutes: 0, passive_minutes: 20, ingredients: r.ingredients,
    instructions: r.instructions, step_groups: null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
  })))
}

type Case = { name: string; hash: string; open: (page: Page) => Promise<void>; status?: string; actions: string[] }

const ownCase = (name: string, recipe: string, actions: string[], status?: string): Case => ({
  name, hash: '#opskrifter', status, actions,
  open: async (page) => {
    await recipesTab(page, 'Egne')
    await page.locator('.own-list .recipe-card', { hasText: recipe }).click()
    await expect(dialog(page).getByText('Steg tempeh i ti minutter.')).toBeVisible()
  },
})

const CASES: Case[] = [
  ownCase('own-review', 'Tempeh test', ['Favorit', 'Redigér', 'Mere om opskriften'], 'Til gennemgang'),
  ownCase('own-ready', 'Linsedal', ['Favorit', 'Redigér', 'Send til gennemgang', 'Mere om opskriften']),
  ownCase('own-declined', 'Kartoffelsuppe', ['Favorit', 'Redigér', 'Send til gennemgang', 'Mere om opskriften'], 'Ikke godkendt'),
  ownCase('own-tagged', 'Mormors frikadeller', ['Favorit', 'Bed om ændring']),
  { name: 'library', hash: '#opskrifter', open: openRecipe, actions: ['Favorit'] },
  {
    name: 'plan', hash: '#madplan/p-uge51', actions: ['Favorit', 'Byt ret', 'Mere'],
    open: async (page) => {
      await page.locator('.dish', { hasText: 'Torsk i fad' }).click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
    },
  },
]

const wideOf = (info: TestInfo) => !info.project.use.hasTouch
const SCALES = [1, 1.3]

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${name}-${theme}.png`), animations: 'disabled', caret: 'hide' })
}

/** The head's controls: one row, one face height, every target at least 44 px, nothing past the sheet's edge. */
async function measure(head: Locator) {
  return head.evaluate((el) => {
    const row = el.querySelector('.recipe-actions')
    const scroll = el.closest('.sheet-scroll')!
    const items = [...(row?.querySelectorAll<HTMLElement>(':scope > button, :scope > .more-btn') ?? [])].map((b) => {
      const r = b.getBoundingClientRect()
      const hit = getComputedStyle(b, '::before')
      const reach = hit.content !== 'none' && hit.position === 'absolute' ? Math.max(r.height, r.height - 2 * parseFloat(hit.top)) : r.height
      return { name: b.getAttribute('aria-label') ?? b.textContent!.trim(), top: r.top, mid: r.top + r.height / 2, height: r.height, right: r.right, reach }
    })
    const badges = el.querySelector('.sheet-badges')
    return { items, badges: badges?.textContent ?? '', overflow: scroll.scrollWidth - scroll.clientWidth, edge: scroll.getBoundingClientRect().right }
  })
}

for (const c of CASES) {
  for (const width of [360, 412, 1280]) {
    test(`the recipe sheet head of ${c.name} at ${width} px keeps status beside the type and its actions in one row`, async ({ page }, info) => {
      const wide = wideOf(info)
      test.skip(wide !== (width >= 1024), 'phone widths on the phone projects, 1280 on desktop')
      await page.setViewportSize({ width, height: wide ? 800 : 915 })
      const { errors } = await boot(page, { hash: c.hash, tweak: withOwn }, wide)
      await c.open(page)
      for (const scale of SCALES) {
        await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)
        await shot(page, info, `${width}-${c.name}${scale === 1 ? '' : '-1_3x'}`)
        const m = await measure(dialog(page).locator('.sheet-head'))
        expect(m.items.map((i) => i.name)).toEqual(c.actions)
        if (c.status) expect(m.badges).toContain(c.status)
        expect(m.overflow).toBeLessThanOrEqual(0)
        const face = m.items[0].height
        for (const i of m.items) {
          expect(Math.abs(i.height - face), `${i.name} height`).toBeLessThanOrEqual(1)
          expect(i.reach, `${i.name} target`).toBeGreaterThanOrEqual(44)
          expect(i.right).toBeLessThanOrEqual(m.edge)
        }
        if (m.items.length > 1) expect(Math.abs(m.items[1].mid - m.items[0].mid), 'first two share a row').toBeLessThanOrEqual(1)
        const last = m.items[m.items.length - 1]
        const before = m.items[m.items.length - 2]
        if (before) expect(Math.abs(last.mid - before.mid), 'last sits beside the one before').toBeLessThanOrEqual(1)
      }
      expect(errors).toEqual([])
    })
  }
}
