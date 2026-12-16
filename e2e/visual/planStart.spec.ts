import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PLAN_START_SHOTS

type Row = Record<string, unknown>

/** Wednesday 9 December with nothing planned until a plan from Friday 11th to Monday 14th. */
function friToMon(w: World) {
  const move: Record<string, string> = { '2026-12-14': '2026-12-11', '2026-12-15': '2026-12-12', '2026-12-16': '2026-12-13', '2026-12-17': '2026-12-14' }
  w.tables.plans = w.tables.plans.filter((p: Row) => p.id !== 'p-uge50')
  w.tables.plan_slots = w.tables.plan_slots
    .filter((s: Row) => s.plan_id !== 'p-uge50')
    .map((s: Row) => (s.plan_id === 'p-uge51' ? { ...s, date: move[s.date as string] } : s))
}

for (const width of [412, 1280]) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: width > 1000 ? 800 : 915 } })

    test('a new plan starts after the next plan, and the days before it show as free in that plan', async ({ page }, info) => {
      const desktop = info.project.name.startsWith('desktop')
      test.skip(desktop !== width > 1000, 'one width per project kind')
      const dark = info.project.use.colorScheme === 'dark'
      const shot = async (name: string) => {
        if (!SHOTS || dark) return
        mkdirSync(SHOTS, { recursive: true })
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        await page.screenshot({ path: join(SHOTS, `${name}-${width}.png`), animations: 'disabled', caret: 'hide' })
      }

      await boot(page, { tweak: friToMon, hash: '#madplan/planer' }, desktop)
      await expect(page.getByRole('button', { name: 'Ny madplan fra tir 15.' })).toBeVisible()
      await shot('overview')

      await page.goto('./#madplan/p-uge51')
      const gaps = page.locator('.plan-group .day.gap')
      await expect(gaps).toHaveCount(2)
      await expect(gaps.nth(0)).toHaveAttribute('data-date', '2026-12-09')
      await expect(gaps.nth(1)).toHaveAttribute('data-date', '2026-12-10')
      await expect(gaps.getByRole('button', { name: /^Tilføj middag/ })).toHaveCount(2)
      await expect(gaps.getByRole('button', { name: /^Fjern/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Tilføj \S+ 10\.$/ })).toHaveCount(0)
      await shot('plan')
    })
  })
}
