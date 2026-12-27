import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SETTINGS_FIT_SHOTS

const ALLERGY_SETS: [string, string[], string][] = [
  ['1', ['celery'], 'Selleri'],
  ['2', ['gluten', 'egg'], 'Gluten, Æg'],
  ['5', ['gluten', 'egg', 'fish', 'peanuts', 'soy'], '5 valgt'],
]

const allergies = (list: string[]) => (w: World) => {
  w.tables.households = w.tables.households.map((h) => ({ ...h, allergies: list }))
}

const scaled = (page: Page, scale: number) => page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)

async function shot(page: Page, name: string, target?: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.addStyleTag({ content: '@media (max-width: 759px) { .bar { display: none; } }' })
  if (target) await page.locator(target).first().evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled', caret: 'hide' })
}

/** The folded row's summary sits on the title's line, inside the row; returns whether it is cut short. */
async function summaryOnTitleLine(page: Page, name: string) {
  const row = page.getByRole('button', { name: new RegExp(`^${name}`) })
  const box = await row.evaluate((r) => {
    const a = r.firstElementChild!.getBoundingClientRect()
    const b = r.querySelector('.row-end')!.getBoundingClientRect()
    const value = r.querySelector('.diet-value') as HTMLElement
    return { titleMid: a.top + a.height / 2, endMid: b.top + b.height / 2, rowRight: r.getBoundingClientRect().right, endRight: b.right, clipped: value.scrollWidth > value.clientWidth }
  })
  expect(Math.abs(box.titleMid - box.endMid), `${name}: summary on the title line`).toBeLessThan(4)
  expect(box.endRight, `${name}: summary inside the row`).toBeLessThanOrEqual(box.rowRight)
  return box.clipped
}

/** Every checkbox and radio label ends inside its card. */
async function labelsInside(page: Page) {
  const out = await page.locator('.diet-check, .diet-option').evaluateAll((labels) => labels.map((l) => {
    const card = l.closest('.group, .setup-card') ?? l.parentElement!
    const text = l.lastElementChild as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(text)
    return { name: text.textContent, right: Math.max(range.getBoundingClientRect().right, l.getBoundingClientRect().right), card: card.getBoundingClientRect().right }
  }))
  expect(out.length).toBeGreaterThan(0)
  expect(out.filter((o) => o.right > o.card + 0.5).map((o) => `${o.name}: ${o.right} > ${o.card}`), 'labels past their card').toEqual([])
}

const unfold = (page: Page, row: string) => page.getByRole('button', { name: new RegExp(`^${row}`) }).click()

for (const [n, list, summary] of ALLERGY_SETS) {
  test(`Allergier with ${n} picked keeps its summary on the title line, also at 130 % text`, async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'phone only')
    const dark = info.project.use.colorScheme === 'dark'
    await boot(page, { hash: '#indstillinger/madplan', tweak: allergies(list) }, false)
    for (const scale of [1, 1.3]) {
      await scaled(page, scale)
      await expect(page.getByRole('button', { name: /^Allergier/ }).locator('.diet-value')).toHaveText(summary)
      expect(await summaryOnTitleLine(page, 'Allergier'), 'summary shown whole').toBe(false)
      await summaryOnTitleLine(page, 'Spiser ikke')
      await shot(page, `allergier-${n}-${scale === 1 ? '' : '130-'}${dark ? 'dark' : 'light'}`, '.diet-fold')
    }
  })
}

test('the longest two allergies still fit whole at 130 % text', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.use.colorScheme === 'dark', 'phone light only')
  await boot(page, { hash: '#indstillinger/madplan', tweak: allergies(['peanuts', 'molluscs']) }, false)
  await scaled(page, 1.3)
  await expect(page.getByRole('button', { name: /^Allergier/ }).locator('.diet-value')).toHaveText('Jordnødder, Bløddyr')
  expect(await summaryOnTitleLine(page, 'Allergier'), 'summary shown whole').toBe(false)
})

test('one long Spiser ikke pick stays on the title line, cut short, at 130 % text', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.use.colorScheme === 'dark', 'phone light only')
  await boot(page, { hash: '#indstillinger/madplan', tweak: (w) => { w.tables.households = w.tables.households.map((h) => ({ ...h, avoid: ['svampe'] })) } }, false)
  await scaled(page, 1.3)
  await expect(page.getByRole('button', { name: /^Spiser ikke/ }).locator('.diet-value')).toHaveText('Svampe (alle slags)')
  await summaryOnTitleLine(page, 'Spiser ikke')
  await shot(page, 'spiser-ikke-long-130-light', '.diet-fold')
})

test('every checkbox grid label stays inside its card at 390 px, also at 130 % text', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'phone only')
  const dark = info.project.use.colorScheme === 'dark'
  await boot(page, { hash: '#indstillinger/madplan' }, false)
  for (const row of ['Kost', 'Spiser ikke', 'Allergier']) await unfold(page, row)
  const dairy = page.getByRole('group', { name: 'Spiser ikke' }).getByRole('checkbox', { name: 'Mælkeprodukter', exact: true })
  await expect(dairy).toHaveAccessibleName('Mælkeprodukter')
  await dairy.check()
  await expect(page.getByRole('button', { name: /^Spiser ikke/ }).locator('.diet-value')).toHaveText('Mælkeprodukter, Koriander')
  expect(await page.getByRole('button', { name: /^Spiser ikke/ }).locator('.diet-value').evaluate((e) => e.textContent!.includes('\u00AD'))).toBe(false)
  await dairy.uncheck()
  for (const scale of [1, 1.3]) {
    await scaled(page, scale)
    await labelsInside(page)
    await shot(page, `spiser-ikke-${scale === 1 ? '' : '130-'}${dark ? 'dark' : 'light'}`, '.diet-check:has-text("produkter")')
  }
})

test('the onboarding diet and allergy grids stay inside their card at 130 % text', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.use.colorScheme === 'dark', 'phone light only')
  await boot(page, { world: 'setup', hash: '' }, false)
  for (let i = 0; i < 12 && !(await page.locator('.diet-checks').count()); i++) {
    await page.locator('.setup-next').click()
    await page.waitForTimeout(400)
  }
  await expect(page.locator('.diet-checks').first()).toBeVisible()
  await scaled(page, 1.3)
  for (let i = 0; i < 4 && (await page.locator('.diet-checks').count()); i++) {
    await labelsInside(page)
    await shot(page, `setup-step-${i}-130`, '.diet-checks')
    await page.locator('.setup-next').click()
    await page.waitForTimeout(400)
  }
})

test('Køb fisk på frost explains itself behind an info icon, without flipping the switch', async ({ page, isMobile }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  test.skip(!isMobile && dark, 'phone light and dark, desktop light')
  await boot(page, { hash: '#indstillinger/madplan' }, !isMobile)
  const fish = page.getByRole('switch', { name: 'Køb fisk på frost' })
  await expect(fish).not.toBeChecked()
  await expect(page.getByText('Laks, torsk, sej, rejer')).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Om køb fisk på frost' })
  const name = `${isMobile ? 'phone' : 'desktop'}-${dark ? 'dark' : 'light'}`
  await page.locator('#frozen-switch').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot(page, `frost-${name}-closed`)
  await button.click()
  const note = page.getByRole('note')
  await expect(note).toContainText('kommer på listen som frost')
  await expect(fish).not.toBeChecked()
  await shot(page, `frost-${name}-open`)
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
  await button.click()
  await expect(note).toBeVisible()
  await page.getByRole('heading', { name: 'Indkøb' }).click()
  await expect(note).toHaveCount(0)
  await expect(fish).not.toBeChecked()
})
