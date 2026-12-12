import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { OUTPUT_DIR } from '../env'
import { boot, SCREENS } from './harness'

/** Where this run's screenshots go; the compare script diffs two such folders. */
const SHOTS = process.env.VISUAL_DIR ?? join(OUTPUT_DIR, 'visual', 'current')

const SCROLLS_MAX = 4

/** One shot per viewport of page height, scrolled in place, so fixed bars sit where people see them. */
async function shoot(page: Page, info: TestInfo, name: string) {
  const height = page.viewportSize()!.height
  const total = await page.evaluate(() => document.scrollingElement!.scrollHeight)
  const layered = await page.locator('[role="dialog"], [aria-modal="true"]').count() > 0
  const steps = layered ? 1 : Math.min(SCROLLS_MAX, Math.ceil(total / height))
  for (let i = 0; i < steps; i++) {
    await page.evaluate((y) => {
      document.scrollingElement!.scrollTo({ top: y, behavior: 'instant' })
    }, i * height)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const file = join(SHOTS, info.project.name, `${name}${i ? `@${i + 1}` : ''}.png`)
    mkdirSync(dirname(file), { recursive: true })
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide', scale: 'device' })
  }
}

/** With VISUAL_STYLES=1, each screen also records every element's computed style, and each control's style when hovered, pressed and focused. */
const STYLES = process.env.VISUAL_STYLES === '1'
const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [tabindex]'
const FORCED = [['hover'], ['hover', 'active'], ['focus', 'focus-visible']]

async function dumpStyles(page: Page, info: TestInfo, name: string) {
  const plain = await page.evaluate((controls) => {
    const path = (e: Element): string => {
      const parts: string[] = []
      for (let n: Element | null = e; n && n !== document.documentElement; n = n.parentElement) {
        parts.unshift(`${n.tagName.toLowerCase()}:${n.parentElement ? [...n.parentElement.children].indexOf(n) : 0}`)
      }
      return parts.join('>')
    }
    const read = (s: CSSStyleDeclaration) => [...s].map((p) => `${p}:${s.getPropertyValue(p)}`).join(';')
    const styles: Record<string, string> = {}
    const classes: Record<string, string> = {}
    for (const e of document.querySelectorAll('body, body *')) {
      const p = path(e)
      styles[p] = read(getComputedStyle(e))
      if (e.getAttribute('class')) classes[p] = e.getAttribute('class')!
      for (const pseudo of ['::before', '::after']) {
        const s = getComputedStyle(e, pseudo)
        if (s.content !== 'none' && s.content !== 'normal') styles[`${p}${pseudo}`] = read(s)
      }
    }
    return { styles, classes, controls: [...document.querySelectorAll(controls)].map(path) }
  }, CONTROLS)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: CONTROLS })
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' })
  const forced: Record<string, string> = {}
  for (const [i, nodeId] of nodeIds.entries()) {
    for (const classes of FORCED) {
      await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: classes })
      const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId })
      forced[`${plain.controls[i]}|${classes.join('+')}`] = computedStyle.filter((p) => !/^(transition|animation)/.test(p.name)).map((p) => `${p.name}:${p.value}`).join(';')
    }
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
  }
  await cdp.detach()
  const file = join(SHOTS, info.project.name, `${name}.styles.json.gz`)
  writeFileSync(file, gzipSync(JSON.stringify({ plain: plain.styles, forced, classes: plain.classes })))
}

for (const screen of SCREENS) {
  test(screen.name, async ({ page }, info) => {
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
    await shoot(page, info, screen.name)
    if (STYLES) await dumpStyles(page, info, screen.name)

    expect([...unknown], 'calls the mock does not answer').toEqual([])
    expect(errors, 'page errors').toEqual([])
  })
}
