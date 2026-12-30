import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SOURCES_OTHER_SHOTS

const BIG = [
  { host: 'kogebogen.dk', recipes: 24000 },
  { host: 'hverdagsmad.dk', recipes: 18000 },
  { host: 'grydeogpande.dk', recipes: 9500 },
  { host: 'egne', recipes: 6 },
]
const SMALL = ['lillekoekken.com', 'suppeskeen.net', 'olivenlunden.com', 'krydderiboden.in', 'havrebloggen.dk', 'tacoaften.mx', 'pastaogvin.it', 'surdejsdagbog.dk']

const sources = (w: World) => {
  w.rpc.recipe_sources = [...BIG, ...SMALL.map((host) => ({ host, recipes: 1 }))]
  w.tables.households = w.tables.households.map((h) => ({ ...h, source_weights: { 'tacoaften.mx': 'aldrig' } }))
}

test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 })

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.addStyleTag({ content: '@media (max-width: 759px) { .bar { display: none; } }' })
  await page.locator('ul.sources').evaluate((e) => e.lastElementChild!.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled', caret: 'hide' })
}

test('small sources share one Andre row that names them and sets them all at once', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'phone only')
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const { tables } = await boot(page, { hash: '#indstillinger/madplan', tweak: sources }, false)
  const rows = page.locator('ul.sources > li')
  await expect(rows).toHaveCount(BIG.length + 1)
  await expect(rows.last().locator('.source-name')).toContainText('Andre')
  await expect(rows.last().locator('.row-sub')).toHaveText(/af forslagene$/)
  await expect(page.getByRole('slider', { name: 'Hvor tit egne opskrifter kommer med' })).toBeVisible()
  for (const host of SMALL) await expect(page.getByRole('slider', { name: `Hvor tit ${host} kommer med` })).toHaveCount(0)

  const other = page.getByRole('slider', { name: 'Hvor tit andre kilder kommer med' })
  await expect(other).toHaveAttribute('aria-valuetext', 'Normal')
  await shot(page, `sources-other-${dark}`)

  const button = page.getByRole('button', { name: 'Om andre' })
  const box = (await button.evaluate((b) => {
    const r = b.getBoundingClientRect()
    const before = getComputedStyle(b, '::before')
    return { w: r.width - 2 * parseFloat(before.left), h: r.height - 2 * parseFloat(before.top) }
  }))
  expect(Math.min(box.w, box.h)).toBeGreaterThanOrEqual(44)
  await button.tap()
  await expect(page.getByRole('note')).toHaveText(`${SMALL.length} kilder: ${SMALL.join(', ')}`)
  await shot(page, `sources-other-info-${dark}`)
  await page.getByRole('heading', { name: 'Opskriftskilder' }).click()
  await expect(page.getByRole('note')).toHaveCount(0)

  const patches: string[] = []
  page.on('request', (r) => r.method() === 'PATCH' && r.url().includes('/households') && patches.push(r.postData() ?? ''))
  const steps = other.locator('.level-steps')
  const width = (await steps.boundingBox())!.width
  await steps.tap({ position: { x: width * 0.6, y: 2 } })
  await expect.poll(() => tables.households[0].source_weights).toEqual({})
  expect(patches).toHaveLength(1)
  await other.focus()
  await other.press('ArrowLeft')
  await expect(other).toHaveAttribute('aria-valuetext', 'Mindre')
  await expect.poll(() => tables.households[0].source_weights).toEqual(Object.fromEntries(SMALL.map((h) => [h, 'mindre'])))
  expect(patches).toHaveLength(2)
  await expect(rows).toHaveCount(BIG.length + 1)
})
