import { expect, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { dialog, type Screen } from '../../e2e/visual/harness'
import { NOW, USER, type World } from '../../e2e/visual/world'

export const OUT = process.env.DESIGN_OUT ?? (() => { throw new Error('Set DESIGN_OUT, or use run.sh') })()

export type Tab = 'madplan' | 'lister' | 'sous' | 'opskrifter' | 'indstillinger' | 'start' | 'states'

export const TABS: Record<Tab, string> = {
  madplan: 'Madplan',
  lister: 'Lister',
  sous: 'Sous',
  opskrifter: 'Opskrifter',
  indstillinger: 'Indstillinger',
  start: 'Login and setup',
  states: 'Hover and press states',
}

type Row = Record<string, unknown>
const MINUTE = 60_000
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE).toISOString()

const CONVERSATION: Row[] = [
  { role: 'user', content: 'Hvad skal vi have i aften?', changes: [], context: { tab: 'madplan' } },
  { role: 'assistant', content: 'I aften står den på Kyllingelår med rodfrugter: 15 minutter ved komfuret og 45 i ovnen.', changes: [] },
  { role: 'user', content: 'Kan du finde noget med fisk til torsdag?', changes: [], context: { tab: 'madplan' } },
  {
    role: 'assistant', content: 'Torsk i fad passer til torsdag og tager 40 minutter i alt.',
    changes: [{ plan_id: 'p-uge50', date: '2026-12-10', part: 'main', recipe_id: 'torsk-fad', from: 'Rød linsedal med kokosmælk', from_id: 'linsedal', to: 'Torsk i fad med spinat', proposed: true }],
  },
  { role: 'user', content: 'Sæt tortillas og creme fraiche på Indkøb', changes: [], context: { tab: 'lister', label: 'Indkøb' } },
  { role: 'assistant', content: 'Sat på Indkøb.', changes: [{ kind: 'list', op: 'add', list_id: 'l-indkob', list: 'Indkøb', ids: ['i-sous-1', 'i-sous-2'], names: ['Tortillas', 'Creme fraiche'] }] },
  { role: 'user', content: 'Noget hurtigt med laks?', changes: [], context: { tab: 'opskrifter' } },
  { role: 'assistant', content: 'Prøv den her:', changes: [{ kind: 'recipe', id: 'laks-citron', name: 'Ovnbagt laks med citron og dild', minutes: 35, host: 'valdemarsro.dk', part: 'main' }] },
]

const listItem = (id: string, name: string, category: string): Row => ({
  id, list_id: 'l-indkob', name, qty: null, unit: null, amount_text: null, note: null, key: name.toLowerCase(), category, position: 100,
  checked_at: null, checked_by: null, added_by: USER.id, created_at: ago(30), plan_id: null, plan_date: null, recipe_id: null,
  cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null,
})

/** A Sous conversation from the last hour, with a plan proposal, a list change and a recipe card. */
export function withConversation(w: World) {
  w.tables.chat_messages = CONVERSATION.map((m, i) => ({ id: `c-${i}`, plan_id: 'p-uge50', context: null, ...m, created_at: ago(40 - i * 4) }))
  w.tables.list_items.push(listItem('i-sous-1', 'Tortillas', 'grain'), listItem('i-sous-2', 'Creme fraiche', 'dairy'))
}

/** The current plan with laks taken from the freezer, so it offers Fra fryseren. */
export function withFreezer(w: World) {
  for (const p of w.tables.plans) if (p.id === 'p-uge50') p.freezer = ['laks']
}

/** Two kinds of tomatoes on Indkøb, so the list shows a family block with Køb én slags. */
export function withFamily(w: World) {
  w.tables.list_items.push(
    { ...listItem('i-tom-1', 'Flåede tomater', 'vegetable'), family: 'tomat' },
    { ...listItem('i-tom-2', 'Cherrytomater', 'vegetable'), family: 'tomat' },
  )
}

const ITEM_DEFAULTS: Row = {
  qty: null, unit: null, amount_text: null, note: null, position: 1000, checked_at: null, checked_by: null, added_by: USER.id, plan_id: null, plan_date: null,
  recipe_id: null, cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null,
}

/** New list items get the column defaults the database gives them, so items fed from a plan show up as on the live app. */
export function withListDefaults(w: World) {
  w.defaults = { ...w.defaults, list_items: ITEM_DEFAULTS }
}

/** Lets plans be saved, trashed and searched with filters, so the flows run end to end on the mock. */
export function withWorkingPlans(w: World) {
  withListDefaults(w)
  const recipes = w.rpc.plan_candidates as Row[]
  w.rpc.save_plan_dinners = (args, tables) => {
    const id = (args.p_plan as string | null) ?? `p-ny-${tables.plans.length}`
    const plan = { id, status: args.p_status, settings: args.p_settings, freezer: [], created_at: NOW.toISOString() }
    const at = tables.plans.findIndex((p) => p.id === id)
    if (at >= 0) tables.plans[at] = { ...tables.plans[at], ...plan }
    else tables.plans.push(plan)
    const replaced = new Set(args.p_replace as string[])
    const slots = args.p_slots as Row[]
    const dates = new Set(slots.map((s) => s.date))
    tables.plan_slots = tables.plan_slots.filter((s) => s.plan_id !== id && !(dates.has(s.date) && replaced.has(s.plan_id as string)))
    tables.plan_slots.push(...slots.map((s) => ({ plan_id: id, ...s })))
    return id
  }
  w.rpc.trash_plan = (args, tables) => {
    tables.plans = tables.plans.filter((p) => p.id !== args.p_plan)
    tables.plan_slots = tables.plan_slots.filter((s) => s.plan_id !== args.p_plan)
    return null
  }
  w.rpc.browse_recipes = (args) => {
    const q = String(args.p_query ?? '').toLowerCase()
    const hits = recipes.filter((r) =>
      (args.p_meal_type ? r.meal_type === args.p_meal_type : true)
      && String(r.name).toLowerCase().includes(q)
      && (!args.p_vegetarian || r.is_vegetarian)
      && (!args.p_vegan || r.is_vegan)
      && (!args.p_pescetarian || r.is_pescetarian || r.is_vegetarian)
      && (args.p_max_minutes == null || Number(r.active_minutes) + Number(r.passive_minutes ?? 0) <= Number(args.p_max_minutes)))
    return hits.map((r) => ({ ...r, total: hits.length }))
  }
  w.rpc.start_fresh_chat = null
}

/** NDJSON the chat function streams: a few status lines, then the reply with a proposal for Thursday's dinner. */
export function sousReply(): string {
  const change = { plan_id: 'p-uge50', date: '2026-12-10', part: 'main', recipe_id: 'torsk-fad', from: 'Rød linsedal med kokosmælk', from_id: 'linsedal', to: 'Torsk i fad med spinat', proposed: true }
  return [
    { type: 'status', text: 'Kigger på madplanen' },
    { type: 'status', text: 'Finder retter med fisk' },
    { type: 'done', reply: 'Torsk i fad passer til torsdag og tager 40 minutter i alt.', changes: [change], budget: { spent: 0.03, budget: 0.2 } },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n'
}

export async function routeSous(page: Page, delayMs = 0) {
  await page.route(/\/functions\/v1\/chat$/, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
    return route.fulfill({ status: 200, contentType: 'application/x-ndjson', headers: { 'access-control-allow-origin': '*' }, body: sousReply() })
  })
}

const SCROLLS_MAX = 4

/** One shot per viewport of page height, scrolled in place, so fixed bars sit where people see them; a sheet or dialog gets one shot. */
export async function shoot(page: Page, project: string, name: string, each?: () => Promise<void>): Promise<string[]> {
  const height = page.viewportSize()!.height
  const total = await page.evaluate(() => document.scrollingElement!.scrollHeight)
  const layered = await page.locator('[role="dialog"], [aria-modal="true"], .picker-layer').count() > 0
  const steps = layered ? 1 : Math.min(SCROLLS_MAX, Math.ceil(total / height))
  const files: string[] = []
  for (let i = 0; i < steps; i++) {
    await page.evaluate((y) => document.scrollingElement!.scrollTo({ top: y, behavior: 'instant' }), i * height)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const file = join(OUT, 'screens', project, `${name}${i ? `@${i + 1}` : ''}.png`)
    mkdirSync(dirname(file), { recursive: true })
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide', scale: 'device' })
    files.push(file)
    await each?.()
  }
  return files
}

export function writeJson(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(data, null, 2))
}

export function writeGz(file: string, data: unknown) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, gzipSync(JSON.stringify(data)))
}

const sous = async (page: Page) => {
  await page.locator('.sous-tab, .sous-fab').filter({ visible: true }).click()
  await expect(page.locator('.chat-input, textarea').first()).toBeVisible()
}

/** Screens the visual harness does not shoot. */
export const EXTRA: Screen[] = [
  {
    name: 'madplan-create', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Ny madplan/ }).first().click()
      await expect(dialog(page).getByRole('button', { name: 'Lav madplan' })).toBeVisible()
    },
  },
  {
    name: 'madplan-draft-configure', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Konfigurér madplan/ }).first().click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-move', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await page.getByRole('menu').getByRole('menuitem', { name: 'Flyt', exact: true }).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-recipe-side', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.dish', { hasText: 'Torsk i fad' }).click()
      await dialog(page).getByRole('tab').nth(1).click()
      await expect(dialog(page).getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true')
    },
  },
  {
    name: 'madplan-recipe-more', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.dish', { hasText: 'Torsk i fad' }).click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
      await expect(async () => {
        await dialog(page).getByRole('button', { name: 'Mere', exact: true }).first().click()
        await expect(page.getByRole('menu')).toBeVisible({ timeout: 1000 })
      }).toPass()
    },
  },
  {
    name: 'lister-bought-open', hash: '#lister/l-indkob',
    act: async ({ page }) => {
      await page.locator('.bought-toggle').click()
      await expect(page.locator('.bought-toggle')).toHaveAttribute('aria-expanded', 'true')
    },
  },
  {
    name: 'lister-row-menu', hash: '#lister/l-indkob',
    act: async ({ page }) => {
      await page.getByText('Havregryn', { exact: true }).first().click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'lister-row-keyboard', hash: '#lister/l-indkob',
    act: async ({ page }) => {
      await page.evaluate(() => {
        const real = window.visualViewport!
        const target = new EventTarget()
        let kb = 0
        const fake = {
          get height() { return window.innerHeight - kb }, get width() { return real.width }, offsetTop: 0, offsetLeft: 0,
          get pageTop() { return window.scrollY }, pageLeft: 0, scale: 1,
          addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target), dispatchEvent: target.dispatchEvent.bind(target),
        }
        Object.defineProperty(window, 'visualViewport', { get: () => fake })
        Object.assign(window, { captureKeyboard: (h: number) => { kb = h; target.dispatchEvent(new Event('resize')) } })
      })
      await page.getByText('Havregryn', { exact: true }).first().click()
      await expect(dialog(page)).toBeVisible()
      await dialog(page).getByRole('textbox', { name: 'Navn' }).focus()
      await page.evaluate(() => {
        (window as unknown as { captureKeyboard: (h: number) => void }).captureKeyboard(364)
        const pad = document.createElement('div')
        pad.textContent = 'tastatur'
        Object.assign(pad.style, { position: 'fixed', left: '0', right: '0', bottom: '0', height: '364px', zIndex: '99', display: 'grid', placeItems: 'center', background: '#3a3f3c', color: '#c8cdca', font: '600 18px system-ui' })
        document.body.append(pad)
      })
    },
  },
  {
    name: 'lister-row-group', hash: '#lister/l-indkob',
    act: async ({ page }) => {
      await page.getByText('Havregryn', { exact: true }).first().click()
      await dialog(page).getByRole('button', { name: /Varegruppe/ }).click()
      await expect(dialog(page).getByRole('list', { name: 'Varegruppe' })).toBeVisible()
    },
  },
  {
    name: 'lister-new', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Ny liste' }).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-picker-results', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await expect(async () => {
        await page.locator('.day-more').nth(2).click()
        await expect(page.getByRole('menu')).toBeVisible({ timeout: 1000 })
      }).toPass()
      await page.getByRole('menu').getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
      await expect(page.locator('.picker-layer .recipe-card').first()).toBeVisible()
      await page.getByRole('button', { name: 'Fjern Vegansk' }).click()
      await expect(page.locator('.picker-layer .recipe-card')).not.toHaveCount(2)
      await expect(page.locator('.picker-layer .recipe-grid')).not.toHaveAttribute('aria-busy', 'true')
    },
    pose: ({ page }) => page.locator('.picker-layer').evaluate((e) => e.scrollTo({ top: 360, behavior: 'instant' })),
  },
  {
    name: 'setup-navn', world: 'setup', tweak: (w) => { w.tables.households = [] }, hash: '',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Opret familie' }).click()
      await expect(page.locator('.setup-count')).toBeVisible()
    },
  },
  {
    name: 'lister-edit', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Ret Indkøb' }).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  { name: 'lister-pending', hash: '#lister/l-indkob', tweak: withListDefaults, ready: ({ page }) => expect(page.locator('.plan-news')).toBeVisible() },
  {
    name: 'have-review', hash: '#lister/l-indkob', tweak: withListDefaults,
    act: async ({ page }) => {
      await page.locator('.plan-news').getByRole('button', { name: 'Gennemgå' }).click()
      await expect(page.getByRole('button', { name: 'Har alt' })).toBeVisible()
    },
  },
  {
    name: 'sous-conversation', hash: '#madplan', tweak: withConversation,
    act: async ({ page }) => {
      await sous(page)
      await expect(page.getByText('Torsk i fad passer til torsdag')).toBeVisible()
    },
  },
  {
    name: 'sous-conversation-top', hash: '#madplan', tweak: withConversation,
    act: async ({ page }) => {
      await sous(page)
      await expect(page.getByText('Torsk i fad passer til torsdag')).toBeVisible()
    },
    pose: ({ page }) => page.locator('.chat-list').evaluate((e) => e.scrollTo({ top: 0, behavior: 'instant' })),
  },
  {
    name: 'sous-in-list', hash: '#lister/l-indkob',
    act: async ({ page }) => {
      await sous(page)
      await expect(page.locator('.chat-starters .sous-starter').first()).toBeVisible()
    },
  },
  {
    name: 'opskrifter-search', hash: '#opskrifter',
    act: async ({ page }) => {
      await page.getByRole('searchbox').first().fill('laks')
      await expect(page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first()).toBeVisible()
    },
  },
  {
    name: 'opskrifter-filtered', hash: '#opskrifter', tweak: withWorkingPlans,
    act: async ({ page, wide }) => {
      if (!wide) await page.locator('.filter-btn').click()
      const scope = wide ? page : dialog(page)
      await scope.getByRole('combobox', { name: 'Kost' }).selectOption('Vegetar')
      if (!wide) await dialog(page).getByRole('button', { name: /^Vis \d+ opskrift/ }).click()
      await expect(page.locator('.recipe-card', { hasText: 'Boller i karry' })).toHaveCount(0)
    },
  },
  {
    name: 'madplan-overview-past', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.locator('#past-plans-title').click()
      await expect(page.locator('#past-plans-title')).toHaveAttribute('aria-expanded', 'true')
    },
  },
  {
    name: 'madplan-trash', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.locator('#trash-plans-title').click()
      await expect(page.getByRole('button', { name: /^Gendan/ }).first()).toBeVisible()
    },
  },
  {
    name: 'madplan-freezer', hash: '#madplan/p-uge50', tweak: withFreezer,
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Redigér madplanen' }).click()
      await expect(page.locator('.freezer-line')).toBeVisible()
    },
  },
  {
    name: 'madplan-discard-confirm', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Kassér forslaget' }).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'lister-delete-confirm', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Ret Byggemarked' }).click()
      await dialog(page).getByRole('button', { name: 'Slet listen' }).click()
      await expect(dialog(page).getByRole('button', { name: 'Slet listen' })).toHaveCount(0)
    },
  },
  { name: 'lister-family', hash: '#lister/l-indkob', tweak: withFamily, ready: ({ page }) => expect(page.locator('.family').first()).toBeVisible() },
  {
    name: 'lister-merge', hash: '#lister/l-indkob', tweak: withFamily,
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Køb én slags' }).first().click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  ...([['setup-middagstid', 2], ['setup-paamindelser', 3]] as const).map(([name, steps]): Screen => ({
    name, world: 'setup', hash: '',
    act: async ({ page }) => {
      const count = page.locator('.setup-count')
      for (let i = 0; i < steps; i++) {
        const before = await count.textContent()
        await page.locator('.setup-next').click()
        await expect(count).not.toHaveText(before ?? '')
      }
    },
  })),
  ...(['opskrifter', 'indstillinger'] as const).map((tab): Screen => ({
    name: `${tab}-notifications`, hash: `#${tab}`,
    act: async ({ page }) => {
      await page.locator('.bell').click()
      await expect(dialog(page)).toBeVisible()
    },
  })),
  {
    name: 'sous-in-recipes', hash: '#opskrifter',
    act: async ({ page }) => {
      await sous(page)
      await expect(page.locator('.chat-starters .sous-starter').first()).toBeVisible()
    },
  },
  {
    name: 'sous-in-settings', hash: '#indstillinger/madplan',
    act: async ({ page }) => {
      await sous(page)
      await expect(page.locator('.chat-starters .sous-starter').first()).toBeVisible()
    },
  },
]

/** What each screen shows and which tab's contact sheet it belongs on. Every screen must be listed. */
export const ABOUT: Record<string, { tab: Tab; about: string }> = {
  'madplan-freezer': { tab: 'madplan', about: 'Current plan in edit mode with laks from the freezer: Fra fryseren is a row under the settings line, with Annuller in the strip' },
  'madplan-current': { tab: 'madplan', about: 'Current plan (week 50) opened from the Madplan tab, Wednesday is tonight, Monday and Tuesday wait for a rating; no next-plan card' },
  'madplan-overview': { tab: 'madplan', about: 'Madplaner overview: all plans as cards, past plans folded, trash link' },
  'madplan-draft': { tab: 'madplan', about: 'Draft plan (Forslag) for week 51: Byt alle beside the rules card, Gem alone in the bottom strip, Byt plus a more menu on each day' },
  'madplan-past': { tab: 'madplan', about: 'A past plan (week 49), dimmed and read-only' },
  'madplan-missing': { tab: 'madplan', about: 'Link to a plan that does not exist' },
  'madplan-empty': { tab: 'madplan', about: 'New household with no plans: empty state with Ny madplan' },
  'madplan-day-menu': { tab: 'madplan', about: 'Day menu: the ⋮ on a draft card opens the same anchored menu as the recipe sheet ⋮: Vælg selv, Spørg Sous, Flyt, Skub en dag (with what moves), Fjern middagen' },
  'madplan-move': { tab: 'madplan', about: 'Day menu, Flyt: pick another day for the dinner; taken evenings are filled tiles with a dot, the picked day is filled with a check' },
  'madplan-picker': { tab: 'madplan', about: 'Søg from a day: Opskrifter opened as a picker for that evening' },
  'madplan-recipe-sheet': { tab: 'madplan', about: 'Recipe sheet opened from a plan card (Ret tab), with Byt ret and Mere' },
  'madplan-recipe-side': { tab: 'madplan', about: 'Recipe sheet from a plan, Tilbehør tab' },
  'madplan-recipe-more': { tab: 'madplan', about: 'Recipe sheet from a plan with its Mere menu open' },
  'madplan-create': { tab: 'madplan', about: 'Ny madplan sheet: calendar strip of evenings and Lav madplan' },
  'madplan-create-configure': { tab: 'madplan', about: 'Ny madplan with Konfigurér madplan open: time limit, sides, diet days, included ingredients' },
  'madplan-draft-configure': { tab: 'madplan', about: 'Konfigurér madplan for an existing draft' },
  'madplan-notifications': { tab: 'madplan', about: 'Bell opened on the Madplan tab: notifications and rating prompts' },
  'rate-sheet': { tab: 'madplan', about: 'Rate sheet for a past dinner, opened from the past days fold' },
  'season-pop': { tab: 'madplan', about: 'Season pop-up from the draft season line' },
  'ingredient-drop-sheet': { tab: 'madplan', about: 'Ingredient search dropdown inside Konfigurér madplan' },
  'review-composer': { tab: 'madplan', about: 'Recipe sheet from last week scrolled to the review composer' },
  'lister-overview': { tab: 'lister', about: 'Alle lister: list cards with icons, previews and Ny liste' },
  'lister-grouped': { tab: 'lister', about: 'Indkøb list grouped by store section, with a folded Købt section' },
  'lister-bought-open': { tab: 'lister', about: 'Indkøb with the Købt section unfolded' },
  'lister-plain': { tab: 'lister', about: 'Byggemarked list without grouping, with a note under one row' },
  'lister-empty': { tab: 'lister', about: 'Empty private list (Juleaften)' },
  'lister-missing': { tab: 'lister', about: 'Link to a list that does not exist' },
  'lister-pending': { tab: 'lister', about: 'Indkøb right after a plan was saved: notice "N nye varer fra madplanen" with Gennemgå' },
  'have-review': { tab: 'lister', about: 'Har allerede review, first stage (Fra fryseren): tap what the family already has' },
  'lister-add': { tab: 'lister', about: 'Add items: full-screen add sheet on phone, inline field on desktop' },
  'lister-row-menu': { tab: 'lister', about: 'Row menu for an item: name, amount, unit, note, Varegruppe, Fjern' },
  'lister-row-keyboard': { tab: 'lister', about: 'Row menu with the name field focused and the keyboard open (simulated, 364 px)' },
  'lister-row-group': { tab: 'lister', about: 'Row menu with the Varegruppe picker open' },
  'lister-new': { tab: 'lister', about: 'Ny liste sheet: name, who can see it, type (grouping is set later in Ret listen, see lister-edit)' },
  'lister-edit': { tab: 'lister', about: 'Ret listen sheet for Indkøb' },
  'lister-notifications': { tab: 'lister', about: 'Bell opened on the Lister tab' },
  'sous-starters': { tab: 'sous', about: 'Sous opened over the current plan with no conversation: intro and starter chips' },
  'sous-conversation-top': { tab: 'sous', about: 'The same conversation scrolled to its start: context labels and the first answers' },
  'sous-in-list': { tab: 'sous', about: 'Sous opened from a list: list-specific starters' },
  'sous-conversation': { tab: 'sous', about: 'Sous mid-conversation: answer, plan proposal with Byt, list change with undo, recipe card' },
  opskrifter: { tab: 'opskrifter', about: 'Opskrifter landing: search box, filters and shelves (Hurtigt i aften, I sæson, favoritter)' },
  'opskrifter-search': { tab: 'opskrifter', about: 'Search results for "laks"' },
  'opskrifter-filters': { tab: 'opskrifter', about: 'Filtre: sheet on phone, side panel on desktop' },
  'opskrifter-filtered': { tab: 'opskrifter', about: 'Results with the Vegetar filter applied: active filter chips and count' },
  'opskrifter-recipe-sheet': { tab: 'opskrifter', about: 'Recipe sheet opened from Opskrifter: ingredients, steps, reviews' },
  'opskrifter-no-results': { tab: 'opskrifter', about: 'Search with no results' },
  'review-delete-confirm': { tab: 'opskrifter', about: 'Recipe sheet with reviews, confirming deletion of my review' },
  indstillinger: { tab: 'indstillinger', about: 'Indstillinger root: sections and the Nyheder pill' },
  'indstillinger-familie': { tab: 'indstillinger', about: 'Familie: name, who eats, members, invite code' },
  'indstillinger-madplan': { tab: 'indstillinger', about: 'Madplan settings: dinner time, time limits, diet, excluded ingredients, sources' },
  'indstillinger-lister': { tab: 'indstillinger', about: 'Lister settings: store order' },
  'indstillinger-paamindelser': { tab: 'indstillinger', about: 'Påmindelser: reminder and push settings' },
  'indstillinger-appen': { tab: 'indstillinger', about: 'Appen: theme, explainer, sign out, leave household' },
  'indstillinger-news': { tab: 'indstillinger', about: 'Nyheder sheet with release notes' },
  explainer: { tab: 'indstillinger', about: 'Sådan virker Madkabalen explainer page' },
  'ingredient-drop-page': { tab: 'indstillinger', about: 'Ingredient search dropdown on the Madplan settings page' },
  'settings-leave-confirm': { tab: 'indstillinger', about: 'Forlad familien confirmation (type the family name)' },
  'settings-remove-confirm': { tab: 'indstillinger', about: 'Remove member confirmation' },
  login: { tab: 'start', about: 'Login screen, signed out' },
  start: { tab: 'start', about: 'Signed in without a household: Ny familie or Har en kode' },
  'start-join': { tab: 'start', about: 'Join a household with a code' },
  setup: { tab: 'start', about: 'First-run setup wizard, Kost step (2 af 5; the family exists, so the name step is skipped)' },
  'setup-next-step': { tab: 'start', about: 'First-run setup wizard, Allergier step (3 af 5)' },
  'setup-navn': { tab: 'start', about: 'First-run setup wizard, Familiens navn step (1 af 5), after Opret familie' },
  'madplan-overview-past': { tab: 'madplan', about: 'Madplaner overview with Tidligere madplaner unfolded' },
  'madplan-trash': { tab: 'madplan', about: 'Madplaner overview with Slettede madplaner unfolded: a deleted plan with Gendan' },
  'madplan-discard-confirm': { tab: 'madplan', about: 'Kassér forslaget confirmation for the unsaved draft' },
  'lister-delete-confirm': { tab: 'lister', about: 'Ret listen for Byggemarked with Slet listen asked to confirm' },
  'lister-family': { tab: 'lister', about: 'Indkøb with two kinds of tomatoes grouped as one family, with Køb én slags' },
  'lister-merge': { tab: 'lister', about: 'Køb én slags sheet: pick one kind, the rest merge into it' },
  'setup-middagstid': { tab: 'start', about: 'First-run setup wizard, Middagstid step (4 af 5)' },
  'setup-paamindelser': { tab: 'start', about: 'First-run setup wizard, Påmindelser step (5 af 5)' },
  'madplan-picker-results': { tab: 'madplan', about: 'Vælg selv for the vegan Wednesday with the Vegansk chip lifted, scrolled into the results' },
  'opskrifter-notifications': { tab: 'opskrifter', about: 'Bell opened on the Opskrifter tab' },
  'indstillinger-notifications': { tab: 'indstillinger', about: 'Bell opened on the Indstillinger tab' },
  'sous-in-recipes': { tab: 'sous', about: 'Sous opened over Opskrifter: recipe starters' },
  'sous-in-settings': { tab: 'sous', about: 'Sous opened over the Madplan settings page' },
  'hover-btn': { tab: 'states', about: 'Hover on a secondary button (draft actions)' },
  'hover-btn-primary': { tab: 'states', about: 'Hover on the primary Gem button' },
  'press-btn': { tab: 'states', about: 'Pressed secondary button' },
  'hover-icon-btn': { tab: 'states', about: 'Hover on a day icon button' },
  'press-icon-btn': { tab: 'states', about: 'Pressed day icon button' },
  'hover-bell': { tab: 'states', about: 'Hover on the bell' },
  'press-bell': { tab: 'states', about: 'Pressed bell' },
  'hover-chip': { tab: 'states', about: 'Hover on a filter chip' },
  'press-chip': { tab: 'states', about: 'Pressed filter chip' },
  'hover-quiet': { tab: 'states', about: 'Hover on a quiet icon button (list card menu)' },
  'press-quiet': { tab: 'states', about: 'Pressed quiet icon button' },
}
