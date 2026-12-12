import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { boot, SCREENS } from '../../e2e/visual/harness'
import { ABOUT, EXTRA, OUT, shoot, TABS, usePalette, writeJson } from './capture'

const ALL = [...SCREENS, ...EXTRA]

test('every screen is described', () => {
  expect(ALL.map((s) => s.name).filter((n) => !ABOUT[n]), 'add these to ABOUT in capture.ts').toEqual([])
  writeJson(join(OUT, 'screens', 'catalog.json'), { tabs: TABS, screens: ALL.map((s) => ({ name: s.name, ...ABOUT[s.name] })) })
})

for (const screen of ALL) {
  test(screen.name, async ({ page }, info) => {
    await usePalette(page)
    const { ctx, unknown, errors, settled } = await boot(page, screen, (info.project.use.viewport?.width ?? 0) >= 900)
    await screen.ready?.(ctx)
    if (screen.act) {
      await screen.act(ctx)
      await settled()
    }
    if (screen.pose) {
      await screen.pose(ctx)
      await page.waitForTimeout(300)
    }
    const files = await shoot(page, info.project.name, screen.name)
    writeJson(join(OUT, 'screens', info.project.name, `${screen.name}.json`), {
      name: screen.name, ...ABOUT[screen.name], project: info.project.name, files: files.map((f) => f.slice(OUT.length + 1)),
      unanswered: [...unknown], errors,
    })
  })
}
