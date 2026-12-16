import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.REORDER_SHOTS
const TAG = process.env.REORDER_TAG ?? 'after'

const line = (quantity: number | null, unit: string | null, ingredient: string, group?: string): Row =>
  ({ item: ingredient, quantity, unit, ingredient, ...(group ? { group } : {}) })

const base = { own_status: 'draft', meal_type: 'main', servings: '4', active_minutes: 20, passive_minutes: 0, pre_prep_minutes: null, pre_prep_note: null,
  updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'fish', replaces_id: null, declined_reason: null, chips: null }

const TUN: Row = {
  ...base, id: 'u-tun', name: 'Pasta med tun',
  ingredients: [
    line(1, 'dåse', 'tun'), line(300, 'g', 'spaghetti'), line(100, 'g', 'grøn pesto'), line(50, 'g', 'parmesan'), line(null, 'efter smag', 'olivenolie'),
    line(1, null, 'lime'), line(null, 'efter smag', 'salt'), line(null, 'efter smag', 'peber'), line(1, 'glas', 'kapers'),
  ],
  instructions: ['Kog pastaen.', 'Vend tun, pesto og kapers i.', 'Riv parmesan over.'],
}

const PIZZA: Row = {
  ...base, id: 'u-pizza', name: 'Pizza', main_protein: 'none',
  ingredients: [
    line(500, 'g', 'hvedemel', 'Dej'), line(25, 'g', 'gær', 'Dej'), line(3, 'dl', 'vand', 'Dej'),
    line(1, 'dåse', 'hakkede tomater', 'Fyld'), line(150, 'g', 'mozzarella', 'Fyld'),
  ],
  instructions: ['Rør dejen.', 'Lad den hæve.', 'Bag pizzaen.'],
  step_groups: ['Dej', 'Dej', 'Fyld'],
}

function withOwn(w: World) {
  const sent: Row[] = []
  w.rpc.own_recipes = () => structuredClone([TUN, PIZZA])
  w.rpc.ingredient_pick = []
  w.rpc.save_recipe = (args: Row) => {
    const p = args.p as Row
    sent.push(p)
    return { id: (p.id as string | null) ?? 'u-new', own_status: p.ready ? 'ready' : 'draft', updated_at: '2026-12-09T15:00:00Z', wants_ready: false }
  }
  w.tables.recipes.push(...[TUN, PIZZA].map((r) => ({
    id: r.id, name: r.name, source_url: null, servings: r.servings, prep_minutes: 20, cook_minutes: 0, passive_minutes: 0, ingredients: r.ingredients,
    instructions: r.instructions, step_groups: r.step_groups ?? null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
  })))
  return sent
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${TAG}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function openForm(page: Page, name: string, width: number) {
  await page.setViewportSize({ width, height: width > 900 ? 800 : 915 })
  let sent: Row[] = []
  const { errors } = await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, width > 900)
  await recipesTab(page, 'Egne')
  await page.locator('.own-list .recipe-card', { hasText: name }).click()
  const form = dialog(page)
  await expect(form.getByLabel('Navn')).toHaveValue(name)
  return { form, sent: () => sent, errors }
}

const scrollTo = (form: Locator, selector: string) =>
  form.locator(selector).first().evaluate((e) => {
    const s = e.closest('.sheet-scroll')!
    s.scrollTop += e.getBoundingClientRect().top - s.getBoundingClientRect().top - 100
  })

type Pointer = { down: (x: number, y: number) => Promise<void>; move: (x: number, y: number) => Promise<void>; up: () => Promise<void> }

/** A finger holds the grip before it drags; a mouse drags at once. */
async function pointer(page: Page, touch: boolean): Promise<Pointer> {
  if (!touch) {
    return {
      down: async (x, y) => {
        await page.mouse.move(x, y)
        await page.mouse.down()
      },
      move: (x, y) => page.mouse.move(x, y, { steps: 8 }),
      up: () => page.mouse.up(),
    }
  }
  const cdp = await page.context().newCDPSession(page)
  let at = { x: 0, y: 0 }
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  return {
    down: async (x, y) => {
      at = { x, y }
      await send('touchStart', x, y)
      await page.waitForTimeout(400)
    },
    move: async (x, y) => {
      for (let i = 1; i <= 8; i++) await send('touchMove', at.x + ((x - at.x) * i) / 8, at.y + ((y - at.y) * i) / 8)
      at = { x, y }
    },
    up: async () => {
      await send('touchEnd', at.x, at.y)
      await cdp.detach()
    },
  }
}

const centre = async (l: Locator) => {
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y }
}

/** Drags a row by its grip so its middle lands `dy` below the middle of `onto`. */
async function drag(page: Page, grip: Locator, onto: Locator, dy: number, touch: boolean, mid?: () => Promise<void>) {
  await onto.evaluate((e) => {
    const s = e.closest('.sheet-scroll')!
    s.scrollTop += e.getBoundingClientRect().top - (s.getBoundingClientRect().top + s.clientHeight * 0.3)
  })
  const a = await centre(grip)
  const b = await centre(onto)
  const p = await pointer(page, touch)
  await p.down(a.x, a.y)
  await p.move(a.x, (a.y + b.y + dy) / 2)
  await mid?.()
  await p.move(a.x, b.y + dy)
  await p.up()
}

const names = (form: Locator) => form.locator('.own-line:not(.finding) .own-pick-name').allTextContents()
const steps = (form: Locator) => form.locator('.own-step textarea').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value))
const ingredients = (p: Row) => (p.lines as Row[]).map((l) => l.ingredient)

test('dragging a grip reorders ingredients and steps, and Gem saves that order', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  const scheme = info.project.name.split('-')[1]
  const { form, sent, errors } = await openForm(page, 'Pasta med tun', phone ? 412 : 1280)
  const row = (name: string) => form.locator('.own-line', { hasText: name })
  await drag(page, form.getByRole('button', { name: 'Mere om kapers' }), row('Spaghetti'), -4, phone, async () => {
    await expect(row('Kapers')).toHaveClass(/lifted/)
    if (phone || scheme === 'light') await shot(page, `${phone ? 412 : 1280}-${scheme}-mid-drag`)
  })
  await expect(form.getByRole('menu')).toHaveCount(0)
  expect(await names(form)).toEqual(['Tun', 'Kapers', 'Spaghetti', 'Grøn pesto', 'Parmesan', 'Olivenolie', 'Lime', 'Salt', 'Peber'])
  await expect(form.getByRole('status').filter({ hasText: 'flyttet' })).toHaveText('Kapers flyttet til plads 2.')
  await expect(row('Kapers')).not.toHaveClass(/lifted/)
  expect(await row('Spaghetti').evaluate((e) => e.style.transform)).toBe('')

  await drag(page, form.getByRole('button', { name: 'Mere om trin 3' }), form.locator('.own-step').first(), -10, phone)
  expect(await steps(form)).toEqual(['Riv parmesan over.', 'Kog pastaen.', 'Vend tun, pesto og kapers i.'])
  await expect(form.getByRole('status').filter({ hasText: 'trin' })).toHaveText('Trin 3 er nu trin 1.')

  await form.getByRole('button', { name: 'Gem' }).click()
  await expect(form).toBeHidden()
  const saved = sent().at(-1)!
  expect(ingredients(saved)).toEqual(['tun', 'kapers', 'spaghetti', 'grøn pesto', 'parmesan', 'olivenolie', 'lime', 'salt', 'peber'])
  expect(saved.steps).toEqual(['Riv parmesan over.', 'Kog pastaen.', 'Vend tun, pesto og kapers i.'])
  expect(errors).toEqual([])
})

test('holding a dragged row at the top edge scrolls the form up to the first row', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  const { form } = await openForm(page, 'Pasta med tun', phone ? 360 : 1280)
  await page.setViewportSize({ width: phone ? 360 : 1280, height: 560 })
  const grip = form.getByRole('button', { name: 'Mere om kapers' })
  await grip.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(form.locator('.own-line', { hasText: 'Tun' })).not.toBeInViewport()
  const a = await centre(grip)
  const top = (await form.locator('.sheet-top').boundingBox())!
  const p = await pointer(page, phone)
  await p.down(a.x, a.y)
  await p.move(a.x, top.y + top.height + 4)
  await page.waitForTimeout(1500)
  await p.up()
  expect((await names(form))[0]).toBe('Kapers')
})

test('a swipe that starts on a grip scrolls instead of dragging', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'a touch gesture')
  const { form } = await openForm(page, 'Pasta med tun', 412)
  const grip = form.getByRole('button', { name: 'Mere om lime' })
  await grip.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const scroller = page.locator('.sheet-scroll').last()
  const before = await scroller.evaluate((e) => e.scrollTop)
  const a = await centre(grip)
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: a.x, y, id: 1 }] })
  await touch('touchStart', a.y)
  for (let i = 1; i <= 10; i++) await touch('touchMove', a.y - i * 20)
  await touch('touchEnd', a.y - 200)
  await cdp.detach()
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(before + 100)
  expect(await names(form)).toEqual(['Tun', 'Spaghetti', 'Grøn pesto', 'Parmesan', 'Olivenolie', 'Lime', 'Salt', 'Peber', 'Kapers'])
  await expect(form.locator('.lifted')).toHaveCount(0)
})

test('Flyt op and Flyt ned move a row across sections from the keyboard, and the order is saved', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  const scheme = info.project.name.split('-')[1]
  const { form, sent } = await openForm(page, 'Pizza', phone ? 412 : 1280)
  const status = form.getByRole('status').filter({ hasText: 'flyttet' })
  const grip = form.getByRole('button', { name: 'Mere om mozzarella' })
  const menu = page.getByRole('menu', { name: 'Mere om mozzarella' })

  await form.getByRole('button', { name: 'Mere om hvedemel' }).click()
  await expect(page.getByRole('menuitem', { name: 'Flyt op' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Flyt ned' })).toBeEnabled()
  await page.keyboard.press('Escape')

  await grip.focus()
  await page.keyboard.press('Enter')
  await expect(menu.getByRole('menuitem', { name: 'Flyt op' })).toBeFocused()
  if (phone || scheme === 'light') await shot(page, `${phone ? 412 : 1280}-${scheme}-menu`)
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Mozzarella flyttet til plads 1 i Fyld.')
  await expect(grip).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Mozzarella flyttet til plads 4 i Dej.')
  await expect(grip).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Flyt ned' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Mozzarella flyttet til plads 1 i Fyld.')
  expect(await names(form)).toEqual(['Hvedemel', 'Gær', 'Vand', 'Mozzarella', 'Hakkede tomater'])

  await drag(page, form.getByRole('button', { name: 'Mere om gær' }), form.locator('.own-line', { hasText: 'Mozzarella' }), -20, phone)
  await expect(status).toHaveText('Gær flyttet til plads 1 i Fyld.')
  expect(await names(form)).toEqual(['Hvedemel', 'Vand', 'Gær', 'Mozzarella', 'Hakkede tomater'])

  await form.getByRole('button', { name: 'Mere om trin 1' }).click()
  await page.getByRole('menuitem', { name: 'Flyt ned' }).click()
  await expect(form.getByRole('status').filter({ hasText: 'trin' })).toHaveText('Trin 1 er nu trin 2.')

  await form.getByRole('button', { name: 'Gem' }).click()
  await expect(form).toBeHidden()
  const saved = sent().at(-1)!
  expect((saved.lines as Row[]).map((l) => [l.ingredient, l.group])).toEqual([
    ['hvedemel', 'Dej'], ['vand', 'Dej'], ['gær', 'Fyld'], ['mozzarella', 'Fyld'], ['hakkede tomater', 'Fyld'],
  ])
  expect(saved.steps).toEqual(['Lad den hæve.', 'Rør dejen.', 'Bag pizzaen.'])
  expect(saved.step_groups).toEqual(['Dej', 'Dej', 'Fyld'])
})

test('the last field of the form scrolls clear of the footer, and units stay readable', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  const { form } = await openForm(page, 'Pasta med tun', phone ? 360 : 1280)
  for (const scale of phone ? [1, 1.3] : [1]) {
    await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)
    for (const name of ['Tun', 'Kapers']) {
      const unit = form.locator('.own-line', { hasText: name }).locator('.own-unit')
      expect(await unit.evaluate((e) => {
        const probe = document.createElement('span')
        probe.style.font = getComputedStyle(e).font
        probe.textContent = (e as HTMLSelectElement).selectedOptions[0].text
        document.body.append(probe)
        const need = probe.getBoundingClientRect().width
        probe.remove()
        return e.clientWidth - need
      }), `${name} at ${scale}x`).toBeGreaterThanOrEqual(24)
    }
    await page.locator('.sheet-scroll').last().evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'instant' }))
    const last = (await form.locator('.own-add-step').last().boundingBox())!
    const foot = (await form.locator('.sheet-footer').boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual(foot.y)
  }
})

test('shots of the ingredient rows', async ({ page }, info) => {
  test.skip(!SHOTS, 'screenshots only')
  const project = info.project.name
  const phone = project.startsWith('phone')
  const scheme = project.split('-')[1]
  const width = phone ? 412 : 1280
  const { form } = await openForm(page, 'Pasta med tun', width)
  await scrollTo(form, '.own-lines')
  await shot(page, `${width}-${scheme}-ingredients`)
  await page.locator('.sheet-scroll').last().evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'instant' }))
  await shot(page, `${width}-${scheme}-end`)
  if (!phone) return
  await page.evaluate(() => { document.documentElement.style.fontSize = '130%' })
  await scrollTo(form, '.own-lines')
  await shot(page, `${width}-${scheme}-1_3x-ingredients`)
  if (TAG === 'before') return
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await form.getByRole('button', { name: 'Annuller' }).click()
  await expect(form).toBeHidden()
  await page.locator('.own-list .recipe-card', { hasText: 'Pizza' }).click()
  const pizza = dialog(page)
  for (const w of [360, 412]) {
    await page.setViewportSize({ width: w, height: 915 })
    for (const scale of [1, 1.3]) {
      await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)
      await scrollTo(pizza, '.own-lines')
      await shot(page, `${w}-${scheme}${scale === 1 ? '' : '-1_3x'}-sections`)
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  }
})
