import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PILL_ALIGN_SHOTS

const BO = '00000000-0000-4000-8000-000000000002'

const byBo = (name: string) => (w: World) => {
  const row = w.tables.list_items.find((i) => i.name === name)!
  row.added_by = BO
}

type Edge = { name: string; pill: number; row: number; section: number }

const edges = (page: Page) => page.locator('.lists-grid .item-row').evaluateAll((rows) => rows.flatMap((r): Edge[] => {
  const pill = r.querySelector('.row-qty')
  if (!pill) return []
  const box = r.getBoundingClientRect()
  return [{
    name: r.querySelector('.row-name')!.textContent ?? '',
    pill: pill.getBoundingClientRect().right,
    row: r.querySelector('.row-more')?.getBoundingClientRect().left ?? box.right - parseFloat(getComputedStyle(r).paddingRight),
    section: [...document.querySelectorAll('.lists-grid section')].findIndex((s) => s.contains(r)),
  }]
}))

async function shoot(page: Page, name: string, project: string) {
  if (!SHOTS || !project.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${project.replace('phone-', '')}.png`), animations: 'disabled', caret: 'hide' })
}

for (const [list, pill] of [['l-indkob', 'Mælk'], ['l-byg', null]] as const) {
  test(`with no avatars the amounts on ${list} sit at the right edge of their rows`, async ({ page }, info) => {
    const { unknown, errors } = await boot(page, { hash: `#lister/${list}` }, false)
    await expect(page.locator('.lists-grid .item-row').first()).toBeVisible()
    if (pill) await expect(page.getByRole('button', { name: `Mængde af ${pill}` })).toBeVisible()
    await expect(page.locator('.row-avatar')).toHaveCount(0)
    const all = await edges(page)
    if (list === 'l-indkob') expect(all.length).toBeGreaterThan(1)
    for (const e of all) expect(e.row - e.pill, `${e.name}: pill ${e.pill}, row ${e.row}`).toBeLessThanOrEqual(24)
    if (list === 'l-indkob') await shoot(page, 'no-avatar', info.project.name)
    expect([...unknown], 'calls the mock does not answer').toEqual([])
    expect(errors, 'page errors').toEqual([])
  })
}

test('with an avatar on one row the amounts keep one right edge, clear of the avatar and the text', async ({ page }, info) => {
  const { unknown, errors } = await boot(page, { tweak: byBo('Æbler'), hash: '#lister/l-indkob' }, false)
  const avatar = page.getByRole('img', { name: 'Tilføjet af Bo Visuel' })
  await expect(avatar).toBeVisible()
  const all = await edges(page)
  expect(all.length).toBeGreaterThan(1)
  for (const s of new Set(all.map((e) => e.section))) {
    const rights = all.filter((e) => e.section === s).map((e) => Math.round(e.pill))
    expect(new Set(rights).size, `section ${s}: ${rights.join(', ')}`).toBe(1)
  }
  const a = (await avatar.boundingBox())!
  const apples = (await page.getByRole('button', { name: 'Mængde af Æbler' }).boundingBox())!
  expect(apples.x + apples.width).toBeLessThanOrEqual(a.x)
  for (const r of await page.locator('.lists-grid .item-row').all()) {
    const text = await r.locator('.item-text').boundingBox()
    const qty = r.locator('.row-qty')
    if (!text || !(await qty.count())) continue
    expect(text.x + text.width).toBeLessThanOrEqual((await qty.boundingBox())!.x)
  }
  await shoot(page, 'with-avatar', info.project.name)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
