import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, type Screen } from '../../e2e/visual/harness'
import type { World } from '../../e2e/visual/world'
import { OUT, routeSous, withWorkingPlans, writeJson } from './capture'
import { shifts, snap, touched, type Shift, type Snap } from './measure'

const IDLE_MS = 800
const TOP = 8

/** Layout movement per step: after the tap (60 ms to settled, touched elements left out) and while nothing was tapped. */
type Motion = { step: string; kind: 'after-tap' | 'idle'; disclosure: boolean; max: number; top: Shift[] }

type Frame = { file: string; caption: string; kind: 'start' | 'target' | 'just-after' | 'settled' }

/** Numbered frames of one flow: the tap target ringed, the screen right after the tap, and the screen once it has settled. */
class Recorder {
  frames: Frame[] = []
  motion: Motion[] = []
  private last: Snap | null = null
  private lastCaption = 'start'
  readonly dir: string

  constructor(readonly page: Page, project: string, readonly flow: string, readonly settled: () => Promise<void>) {
    this.dir = join(OUT, 'flows', flow, project)
    rmSync(this.dir, { recursive: true, force: true })
    mkdirSync(this.dir, { recursive: true })
  }

  private async shot(caption: string, kind: Frame['kind'], animations: 'allow' | 'disabled') {
    const n = String(this.frames.length + 1).padStart(2, '0')
    const file = join(this.dir, `${n}-${kind}.png`)
    await this.page.screenshot({ path: file, animations, caret: 'hide', scale: 'device' })
    this.frames.push({ file: file.slice(OUT.length + 1), caption, kind })
  }

  private note(step: string, kind: Motion['kind'], found: Shift[], disclosure = false) {
    this.motion.push({ step, kind, disclosure, max: found[0]?.px ?? 0, top: found.slice(0, TOP) })
  }

  /** Compares the last settled layout with the layout now, when nothing was tapped in between. */
  private async idle(caption: string) {
    const now = await snap(this.page)
    if (this.last) this.note(`${this.lastCaption} → before ${caption}`, 'idle', shifts(this.last, now))
    return now
  }

  async start(caption: string) {
    await this.shot(caption, 'start', 'disabled')
    this.last = await snap(this.page)
    await this.page.waitForTimeout(IDLE_MS)
    this.last = await this.idle(caption)
    this.lastCaption = caption
  }

  /** A settled frame once something slower than network idle has finished. */
  async end(caption: string) {
    await this.settled()
    await this.shot(caption, 'settled', 'disabled')
    await this.page.waitForTimeout(IDLE_MS)
    await this.idle(`${caption} (idle)`)
  }

  private async ring(target: Locator) {
    await target.scrollIntoViewIfNeeded({ timeout: 15_000 })
    const box = await target.boundingBox()
    if (!box) return
    await this.page.evaluate(({ x, y, w, h }) => {
      const ring = document.createElement('div')
      ring.id = 'design-capture-ring'
      Object.assign(ring.style, {
        position: 'fixed', left: `${x - 4}px`, top: `${y - 4}px`, width: `${w + 8}px`, height: `${h + 8}px`, borderRadius: '12px',
        border: '3px solid #ff2d95', boxShadow: '0 0 0 3px rgba(255,255,255,.9)', zIndex: '2147483647', pointerEvents: 'none',
      })
      document.body.append(ring)
    }, { x: box.x, y: box.y, w: box.width, h: box.height })
  }

  private async unring() {
    await this.page.evaluate(() => document.getElementById('design-capture-ring')?.remove())
  }

  /** Rings the target, runs the action, shoots right away and again once the app is idle. */
  async step(caption: string, target: Locator, action: (t: Locator) => Promise<void>) {
    await this.idle(caption)
    await this.ring(target)
    await this.shot(`${caption} (target)`, 'target', 'disabled')
    await this.unring()
    const ignore = new Set(await touched(target))
    const expanded = await target.getAttribute('aria-expanded').catch(() => null)
    await action(target)
    await this.page.waitForTimeout(60)
    const early = await snap(this.page)
    await this.shot(`${caption} (right after)`, 'just-after', 'allow')
    await this.settled()
    await this.page.waitForTimeout(250)
    const late = await snap(this.page)
    await this.shot(`${caption} (settled)`, 'settled', 'disabled')
    const toggled = expanded !== null && (await target.getAttribute('aria-expanded', { timeout: 1000 }).catch(() => expanded)) !== expanded
    this.note(caption, 'after-tap', shifts(early, late, ignore), toggled)
    this.last = late
    this.lastCaption = caption
  }

  tap(caption: string, target: Locator) {
    return this.step(caption, target, (t) => t.click())
  }

  fill(caption: string, target: Locator, text: string) {
    return this.step(caption, target, async (t) => {
      await t.click()
      await t.pressSequentially(text, { delay: 20 })
    })
  }

  select(caption: string, target: Locator, option: string) {
    return this.step(caption, target, (t) => t.selectOption(option).then(() => {}))
  }

  save(title: string, about: string, complete: boolean) {
    writeJson(join(this.dir, 'frames.json'), { flow: this.flow, title, about, complete, frames: this.frames })
  }
}

const GROCERY_MORE: Record<string, [string, string, string][]> = {
  porretaerte: [['3 porrer', 'porre', 'vegetable'], ['1 tærtedej', 'tærtedej', 'chilled'], ['150 g gedeost', 'gedeost', 'dairy'], ['3 æg', 'æg', 'egg']],
  pastasalat: [['250 g pasta', 'pasta', 'grain'], ['1 glas grøn pesto', 'pesto', 'preserved']],
  'torsk-fad': [['600 g torskefilet', 'torsk', 'fish'], ['200 g spinat', 'spinat', 'vegetable']],
  'bagte-kartofler': [['1 kg kartofler', 'kartofler', 'vegetable'], ['1 bundt rosmarin', 'rosmarin', 'vegetable']],
  'chili-sin-carne': [['2 dåser kidneybønner', 'kidneybønner', 'legume'], ['1 dåse hakkede tomater', 'hakkede tomater', 'preserved'], ['1 løg', 'løg', 'vegetable']],
  frikadeller: [['500 g hakket svinekød', 'hakket svinekød', 'meat'], ['1 kg kartofler', 'kartofler', 'vegetable']],
}

const SHOP = ['tomater', 'tortillas', 'toastbrød', 'pasta', 'parmesan', 'peberfrugt', 'kaffe', 'kyllingebryst'].map((name, i) => ({ name, category: 'other', uses: 10 - i, aliases: [] }))

function withGroceries(w: World) {
  const base = w.rpc.grocery_items as (a: Record<string, unknown>, t: Record<string, Record<string, unknown>[]>) => Record<string, unknown>[]
  w.rpc.grocery_items = (args, tables) => {
    const ids = new Set(tables.plan_slots.filter((s) => s.plan_id === args.p_plan_id).flatMap((s) => [s.main_id, s.side_id]))
    const more = Object.entries(GROCERY_MORE).filter(([id]) => ids.has(id)).flatMap(([recipe_id, lines]) => lines.map(([raw, name, category], i) => ({
      recipe_id, ingredient_index: i, raw, name, category, parsed_item: name, parsed_quantity: null, parsed_unit: null, quantity_basis: null,
      recipe_servings: '4', shop: null, buy: null,
    })))
    return [...base(args, tables), ...more]
  }
  w.rpc.shop_catalog = SHOP
}

const working = (w: World) => {
  withWorkingPlans(w)
  withGroceries(w)
}

type Flow = Pick<Screen, 'world' | 'hash'> & { name: string; title: string; about: string; tweak?: (w: World) => void; run: (r: Recorder, page: Page) => Promise<void> }

const FLOWS: Flow[] = [
  {
    name: 'create-plan', title: 'Create a meal plan', world: 'empty', hash: '#madplan',
    about: 'New household: Ny madplan, add Thursday and Friday, open Konfigurér madplan, add a vegetarian day, Lav madplan, then the new draft',
    run: async (r, page) => {
      await r.start('Madplan tab with no plans')
      await r.tap('Tap Ny madplan', page.getByRole('button', { name: /Ny madplan/ }).first())
      await r.tap('Tap Thursday to add it', dialog(page).getByRole('button', { name: 'tor 10. dec' }))
      await r.tap('Tap Friday to add it', dialog(page).getByRole('button', { name: 'fre 11. dec' }))
      await r.tap('Tap Konfigurér madplan', dialog(page).getByText('Konfigurér madplan').first())
      await r.tap('Tap + for one more vegetarian day', dialog(page).getByRole('button', { name: 'Flere vegetardage' }))
      await r.tap('Tap Lav madplan', dialog(page).getByRole('button', { name: 'Lav madplan' }))
      await expect(page.locator('.dish').first()).toBeVisible({ timeout: 30_000 })
      await r.end('The new draft plan')
    },
  },
  {
    name: 'swap-dish', title: 'Swap a dish', hash: '#madplan/p-uge51',
    about: 'Draft plan: swap Monday with the card button, then pick Wednesday\'s dish yourself through Mere, Vælg selv',
    run: async (r, page) => {
      await r.start('Draft plan for week 51')
      await r.tap('Tap Byt on Monday', page.locator('.swap-btn').first())
      await r.tap('Tap Mere on Wednesday', page.locator('.day-more').nth(2))
      await r.tap('Tap Vælg selv', page.getByRole('menu').getByRole('menuitem', { name: 'Vælg selv', exact: true }))
      await r.tap('Tap a recipe in the picker', page.locator('.picker-layer .recipe-card').first())
      await r.tap('Tap Brug til the evening', dialog(page).getByRole('button', { name: /^Brug til/ }))
    },
  },
  {
    name: 'shopping-list', title: 'Build the shopping list from a plan', hash: '#madplan/p-uge51',
    about: 'Draft plan: Gem, Gennemgå on the saved plan, mark an item as had, step through the Har allerede review, Tilføj til listen, Færdig',
    run: async (r, page) => {
      await r.start('Draft plan for week 51')
      await r.tap('Tap Gem', page.getByRole('button', { name: 'Gem madplanen' }))
      await r.tap('Tap Gennemgå on the saved plan', page.getByRole('button', { name: 'Gennemgå' }).first())
      for (let i = 0; i < 8; i++) {
        const next = page.getByRole('button', { name: /^(Næste|Videre|Tilføj \d+ til listen|Færdig)/ }).last()
        if (!(await next.isVisible().catch(() => false))) break
        const label = (await next.textContent())?.trim() ?? 'next'
        const items = page.locator('.have-item, .have-row, [aria-pressed]').filter({ visible: true })
        if (i === 0 && await items.count() > 1) await r.tap('Tap an item the family already has', items.nth(1))
        await r.tap(`Tap ${label}`, next)
        if (/^Færdig/.test(label)) break
      }
    },
  },
  {
    name: 'add-list-item', title: 'Add a list item', hash: '#lister/l-indkob',
    about: 'Indkøb: Tilføj, type an item, tap the suggestion, type a second, Enter, Færdig',
    run: async (r, page) => {
      await r.start('Indkøb list')
      await r.tap('Tap Tilføj', page.getByRole('button', { name: 'Tilføj', exact: true }))
      const field = page.locator('.add-input').filter({ visible: true }).first()
      await r.fill('Type "toma"', field, 'toma')
      await r.tap('Tap the suggestion', page.locator('.add-row').filter({ visible: true }).first())
      await r.fill('Type "2 pakker pasta"', field, '2 pakker pasta')
      await r.step('Press Enter', field, (t) => t.press('Enter'))
      await r.tap('Tap Færdig', page.getByRole('button', { name: /^Færdig/ }).filter({ visible: true }).first())
    },
  },
  {
    name: 'ask-sous', title: 'Ask Sous for a change', hash: '#madplan',
    about: 'Current plan: open Sous, ask for fish on Thursday, wait for the answer, tap Byt, close Sous and see the plan',
    run: async (r, page) => {
      await routeSous(page, 1500)
      await r.start('Current plan for week 50')
      await r.tap('Tap Sous', page.locator('.sous-tab, .sous-fab').filter({ visible: true }))
      const field = page.locator('.chat-field textarea, .chat-field input, textarea').filter({ visible: true }).first()
      await r.fill('Type a request', field, 'Kan vi få fisk på torsdag?')
      await r.tap('Tap send', page.getByRole('button', { name: 'Send til Sous' }))
      await r.tap('Tap Byt on the proposal', page.locator('.change-take').last())
      await r.tap('Tap Luk to close Sous', dialog(page).getByRole('button', { name: 'Luk' }))
    },
  },
  {
    name: 'find-recipe', title: 'Find a recipe with a filter', hash: '#opskrifter',
    about: 'Opskrifter: Filtre, Kost Vegetar, Vis N opskrifter, open a recipe',
    run: async (r, page) => {
      await r.start('Opskrifter landing')
      await r.tap('Tap Filtre', page.locator('.filter-btn'))
      await r.select('Pick Vegetar under Kost', dialog(page).getByRole('combobox', { name: 'Kost' }), 'Vegetar')
      await r.tap('Tap Vis N opskrifter', dialog(page).getByRole('button', { name: /^Vis \d+ opskrift/ }))
      await r.tap('Tap a recipe', page.locator('.recipe-card').filter({ visible: true }).first())
    },
  },
]

test('flow catalog', () => {
  writeJson(join(OUT, 'flows', 'catalog.json'), FLOWS.map(({ name, title, about }) => ({ name, title, about })))
})

for (const flow of FLOWS) {
  test(flow.name, async ({ page }, info) => {
    const { settled, unknown, errors } = await boot(page, { world: flow.world, hash: flow.hash, tweak: (w) => { working(w); flow.tweak?.(w) } }, false)
    const r = new Recorder(page, info.project.name, flow.name, settled)
    let complete = false
    try {
      await flow.run(r, page)
      complete = true
    } finally {
      r.save(flow.title, flow.about, complete)
      writeJson(join(r.dir, 'log.json'), { unanswered: [...unknown], errors })
      writeJson(join(r.dir, 'motion.json'), r.motion)
    }
  })
}
