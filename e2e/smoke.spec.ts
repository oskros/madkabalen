import { expect, test } from './fixtures'
import { PLAN_HEADING } from './plans'
import { openSettings } from './nav'

const TABS = [
  { label: 'Madplan', heading: PLAN_HEADING },
  { label: 'Lister', heading: /^Lister$|^Indkøb$/ },
  { label: 'Opskrifter', heading: /^Opskrifter$/ },
  { label: 'Indstillinger', heading: /^Indstillinger$/ },
]

test('opens on the plan tab and visits every tab and Indstillinger by clicking', async ({ page, openApp, shot }) => {
  await openApp()
  const tabs = page.locator('nav.tabs')
  await expect(tabs.getByRole('link', { name: 'Madplan' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 1, name: TABS[0].heading })).toBeVisible()
  await shot('madplan')

  for (const tab of [...TABS.slice(1), TABS[0]]) {
    if (tab.label === 'Indstillinger') await openSettings(page)
    else {
      await tabs.getByRole('link', { name: tab.label }).click()
      await expect(tabs.getByRole('link', { name: tab.label })).toHaveAttribute('aria-current', 'page')
    }
    await expect(page.getByRole('heading', { level: 1, name: tab.heading })).toBeVisible()
    await shot(tab.label.toLowerCase())
  }
})
