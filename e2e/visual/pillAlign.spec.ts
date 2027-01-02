import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PILL_ALIGN_SHOTS

const BO = '00000000-0000-4000-8000-000000000002'

const withAvatars = (w: World) => {
  const typed = w.tables.list_items.find((i) => i.name === 'Æbler')!
  typed.added_by = BO
  const noted = w.tables.list_items.find((i) => i.name === 'Mælk')!
  Object.assign(noted, { added_by: BO, note: 'laktosefri, den fra Arla i den blå karton med skruelåg' })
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

for (const [name, tweak] of [['no-avatar', undefined], ['with-avatar', withAvatars]] as const) {
  for (const list of ['l-indkob', 'l-byg'] as const) {
    test(`${name}: the amounts on ${list} sit at the right edge of their rows`, async ({ page }, info) => {
      const { unknown, errors } = await boot(page, { tweak, hash: `#lister/${list}` }, false)
      await expect(page.locator('.lists-grid .item-row').first()).toBeVisible()
      if (list === 'l-indkob') await expect(page.getByRole('button', { name: 'Mængde af Æbler' })).toBeVisible()
      const all = await edges(page)
      if (list === 'l-indkob') expect(all.length).toBeGreaterThan(1)
      for (const e of all) expect(e.row - e.pill, `${e.name}: pill ${e.pill}, row ${e.row}`).toBeLessThanOrEqual(24)
      if (list === 'l-indkob') await shoot(page, name, info.project.name)
      expect([...unknown], 'calls the mock does not answer').toEqual([])
      expect(errors, 'page errors').toEqual([])
    })
  }
}

test('an avatar sits in the subline, or after the name when there is none, and keeps its name', async ({ page }) => {
  const { unknown, errors } = await boot(page, { tweak: withAvatars, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.locator('.lists-grid .item-row').filter({ has: page.getByRole('checkbox', { name }) })
  const inside = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5

  const milk = row('Mælk')
  const milkAvatar = milk.getByRole('img', { name: 'Tilføjet af Bo Visuel' })
  await expect(milkAvatar).toBeVisible()
  const hint = milk.locator('.row-hint')
  expect(inside((await milkAvatar.boundingBox())!, (await hint.boundingBox())!), 'avatar inside the subline').toBe(true)
  expect(await hint.evaluate((e) => e.scrollWidth > e.clientWidth), 'long subline still ends in an ellipsis').toBe(true)

  const apples = row('Æbler')
  await expect(apples.locator('.row-hint')).toHaveCount(0)
  const applesAvatar = apples.getByRole('img', { name: 'Tilføjet af Bo Visuel' })
  expect(inside((await applesAvatar.boundingBox())!, (await apples.locator('.row-name').boundingBox())!), 'avatar on the name line').toBe(true)
  expect((await applesAvatar.boundingBox())!.x + (await applesAvatar.boundingBox())!.width).toBeLessThanOrEqual((await apples.locator('.row-qty').boundingBox())!.x)

  await expect(page.locator('.row-avatar')).toHaveCount(2)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
