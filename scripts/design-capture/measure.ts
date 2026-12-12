import type { Locator, Page } from '@playwright/test'

/** Control types the pattern gate counts, by selector. */
export const CONTROL_TYPES: Record<string, string> = {
  button: '.btn:not(.page-back)',
  'icon button': '.icon-btn',
  chip: '.chip',
  segmented: '.seg button',
  input: 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=file]), textarea, select',
  'sheet header': '.sheet-title',
  'back control': '.page-back',
}

const INTERACTIVE = [
  'a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary',
  '[role=button]', '[role=link]', '[role=tab]', '[role=switch]', '[role=checkbox]', '[role=radio]', '[role=menuitem]', '[role=option]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

const STYLE_PROPS = [
  'display', 'position', 'width', 'height', 'min-height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'gap', 'border-top-width', 'border-top-style', 'border-top-color',
  'border-top-left-radius', 'border-bottom-right-radius', 'background-color', 'background-image', 'color', 'font-size', 'font-weight',
  'line-height', 'letter-spacing', 'text-transform', 'text-decoration-line', 'box-shadow', 'opacity', 'outline-color', 'z-index',
]

export type Control = { type: string; cls: string; name: string; h: number; w: number; radius: string; fs: string; bg: string; clipped: boolean }
export type Target = { path: string; desc: string; w: number; h: number; box: [number, number]; disabled: boolean }
export type StyleDump = { styles: Record<string, string[]>; classes: Record<string, string>; props: string[] }

/** Every visible control of the types above, with the dimensions the pattern gate counts. */
export function controls(page: Page): Promise<Control[]> {
  return page.evaluate((types) => {
    const out: Control[] = []
    for (const [type, selector] of Object.entries(types)) {
      for (const e of document.querySelectorAll<HTMLElement>(selector)) {
        if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
        const r = e.getBoundingClientRect()
        if (r.width < 1 || r.height < 1) continue
        const s = getComputedStyle(e)
        const label = e.querySelector<HTMLElement>(':scope > .seg-label, :scope > span')
        out.push({
          type, cls: e.getAttribute('class') ?? e.tagName.toLowerCase(),
          name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40),
          h: Math.round(r.height), w: Math.round(r.width), radius: s.borderTopLeftRadius, fs: s.fontSize, bg: s.backgroundColor,
          clipped: !!label && getComputedStyle(label).textOverflow === 'ellipsis' && label.scrollWidth > label.clientWidth + 1,
        })
      }
    }
    return out
  }, CONTROL_TYPES)
}

/**
 * Tap targets that are wholly on screen and not covered: the hit area is measured by probing elementFromPoint outwards from the
 * centre, so a pseudo-element or a wrapping label that widens the target counts. A control under a scrim is skipped, and so is one
 * partly under a fixed, sticky or floating layer (tab bar, sheet footer, dropdown), partly scrolled out of its container, or whose hit
 * area runs past the edge of the screen: where it
 * sits then depends on the scroll position, and the same control is measured on the screens that show it whole.
 */
export function targets(page: Page): Promise<Target[]> {
  return page.evaluate((selector) => {
    const PROBE = 64
    const path = (e: Element): string => {
      const parts: string[] = []
      for (let n: Element | null = e; n && n !== document.documentElement; n = n.parentElement) {
        parts.unshift(`${n.tagName.toLowerCase()}:${n.parentElement ? [...n.parentElement.children].indexOf(n) : 0}`)
      }
      return parts.join('>')
    }
    const owns = (e: Element, hit: Element | null) => {
      if (!hit) return false
      if (e === hit || e.contains(hit)) return true
      const labels = (e as HTMLInputElement).labels
      return !!labels && [...labels].some((l) => l === hit || l.contains(hit))
    }
    const layerOf = (n: Element) => {
      for (let x: Element | null = n; x && x !== document.body; x = x.parentElement) {
        const cs = getComputedStyle(x)
        if (cs.position === 'fixed' || cs.position === 'sticky' || (cs.position !== 'static' && cs.zIndex !== 'auto')) return x
      }
      return null
    }
    const hiddenAt = (e: Element, x: number, y: number) => {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return true
      const hit = document.elementFromPoint(x, y)
      if (!hit || owns(e, hit)) return false
      const layer = layerOf(hit)
      if (layer && !layer.contains(e)) return true
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a)
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
        const box = a.getBoundingClientRect()
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) return true
      }
      return false
    }
    const out: Target[] = []
    for (const e of document.querySelectorAll<HTMLElement>(selector)) {
      if (e.closest('[inert], [aria-hidden="true"]')) continue
      if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue
      const ref = (e as HTMLInputElement).labels?.[0] && e.getBoundingClientRect().width < 4 ? (e as HTMLInputElement).labels![0] : e
      const r = ref.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue
      if (!owns(e, document.elementFromPoint(cx, cy))) continue
      if ([[cx, r.top + 2], [cx, r.bottom - 2], [r.left + 2, cy], [r.right - 2, cy]].some(([x, y]) => hiddenAt(e, x, y))) continue
      let covered = false
      const reach = (dx: number, dy: number) => {
        let n = 0
        while (n < PROBE && owns(e, document.elementFromPoint(cx + dx * (n + 1), cy + dy * (n + 1)))) n++
        const [x, y] = [cx + dx * (n + 1), cy + dy * (n + 1)]
        if (n < PROBE && (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight)) covered = true
        if (x > r.left && x < r.right && y > r.top && y < r.bottom && hiddenAt(e, x, y)) covered = true
        return n
      }
      const w = reach(-1, 0) + reach(1, 0) + 1
      const h = reach(0, -1) + reach(0, 1) + 1
      if (covered) continue
      const name = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
      const cls = e.getAttribute('class')
      out.push({
        path: path(e), desc: `${e.tagName.toLowerCase()}${cls ? `.${cls.trim().split(/\s+/).join('.')}` : ''}${name ? ` "${name}"` : ''}`,
        w, h, box: [Math.round(r.width), Math.round(r.height)], disabled: (e as HTMLButtonElement).disabled === true,
      })
    }
    return out
  }, INTERACTIVE)
}

/** A curated computed style of every visible element, keyed by its DOM path, for the round-to-round style diff. */
export function styleDump(page: Page): Promise<StyleDump> {
  return page.evaluate((props) => {
    const path = (e: Element): string => {
      const parts: string[] = []
      for (let n: Element | null = e; n && n !== document.documentElement; n = n.parentElement) {
        parts.unshift(`${n.tagName.toLowerCase()}:${n.parentElement ? [...n.parentElement.children].indexOf(n) : 0}`)
      }
      return parts.join('>')
    }
    const styles: Record<string, string[]> = {}
    const classes: Record<string, string> = {}
    for (const e of document.querySelectorAll('body, body *')) {
      if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue
      if (!e.checkVisibility({ checkVisibilityCSS: true })) continue
      const p = path(e)
      const s = getComputedStyle(e)
      styles[p] = props.map((k) => s.getPropertyValue(k))
      classes[p] = e.getAttribute('class') ?? ''
    }
    return { styles, classes, props }
  }, STYLE_PROPS)
}

export type Snap = Record<number, { x: number; y: number; w: number; h: number; layer: number; desc: string }>

/**
 * Layout positions of every visible element: the offsetTop chain, so scrolling and transform animations do not count as
 * movement, only layout does. Sticky elements and their contents are left out, since scrolling moves them.
 */
export function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const w = window as unknown as { __dc?: { ids: WeakMap<Element, number>; next: number } }
    w.__dc ??= { ids: new WeakMap(), next: 1 }
    const reg = w.__dc
    const id = (e: Element) => {
      let n = reg.ids.get(e)
      if (!n) reg.ids.set(e, (n = reg.next++))
      return n
    }
    const sticky = new Map<Element, boolean>()
    const isSticky = (e: Element | null): boolean => {
      if (!e || e === document.body) return false
      if (sticky.has(e)) return sticky.get(e)!
      const v = getComputedStyle(e).position === 'sticky' || isSticky(e.parentElement)
      sticky.set(e, v)
      return v
    }
    const pos = (e: HTMLElement) => {
      let x = 0
      let y = 0
      for (let n: HTMLElement | null = e; n; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft
        y += n.offsetTop
      }
      return { x, y }
    }
    const out: Snap = {}
    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      if (!(e instanceof HTMLElement) || e.id === 'design-capture-ring') continue
      if (!e.checkVisibility({ checkVisibilityCSS: true })) continue
      if (e.offsetWidth < 1 || e.offsetHeight < 1 || isSticky(e)) continue
      const layer = e.closest('[role="dialog"], [role="menu"], .picker-layer')
      const cls = e.getAttribute('class')
      out[id(e)] = {
        ...pos(e), w: e.offsetWidth, h: e.offsetHeight, layer: layer ? id(layer) : 0,
        desc: `${e.tagName.toLowerCase()}${cls ? `.${cls.trim().split(/\s+/).slice(0, 3).join('.')}` : ''}${e.children.length === 0 && e.textContent?.trim() ? ` "${e.textContent.trim().slice(0, 30)}"` : ''}`,
      }
    }
    return out
  })
}

/** Ids of the target, its ancestors and its descendants: the elements the user touched. */
export function touched(target: Locator): Promise<number[]> {
  return target.evaluate((t) => {
    const w = window as unknown as { __dc?: { ids: WeakMap<Element, number>; next: number } }
    w.__dc ??= { ids: new WeakMap(), next: 1 }
    const reg = w.__dc
    const id = (e: Element) => {
      let n = reg.ids.get(e)
      if (!n) reg.ids.set(e, (n = reg.next++))
      return n
    }
    const out: number[] = []
    for (let n: Element | null = t; n && n !== document.body; n = n.parentElement) out.push(id(n))
    for (const d of t.querySelectorAll('*')) out.push(id(d))
    return out
  })
}

export type Shift = { desc: string; px: number }

/** Largest layout movement between two snapshots, ignoring the touched elements and layers that opened or closed in between. */
export function shifts(a: Snap, b: Snap, ignore: Set<number> = new Set()): Shift[] {
  const layersA = new Set(Object.values(a).map((e) => e.layer))
  const layersB = new Set(Object.values(b).map((e) => e.layer))
  const out: Shift[] = []
  for (const [k, before] of Object.entries(a)) {
    const after = b[Number(k)]
    if (!after || ignore.has(Number(k))) continue
    if (!layersA.has(after.layer) || !layersB.has(before.layer) || before.layer !== after.layer) continue
    const px = Math.max(Math.abs(after.x - before.x), Math.abs(after.y - before.y))
    if (px > 0) out.push({ desc: after.desc, px })
  }
  return out.sort((x, y) => y.px - x.px)
}
