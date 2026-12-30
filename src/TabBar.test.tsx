import type { MouseEvent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeSous } from './chatBus'
import { leaveSous, leaveWith, TabBar } from './TabBar'

vi.mock('./media', () => ({ useRail: () => false }))
vi.mock('./chatBus', () => ({ closeSous: vi.fn() }))

const sousTab = (html: string) => html.match(/<button[^>]*class="tab sous-tab"[\s\S]*?<\/button>/)?.[0] ?? ''

describe('Sous tab', () => {
  it('reads Sous while closed and Luk with an X while open', () => {
    const closed = sousTab(renderToStaticMarkup(<TabBar current="madplan" onSous={() => {}} sousOpen={false} onMenu={() => {}} />))
    expect(closed).toContain('aria-expanded="false"')
    expect(closed).toContain('title="Spørg Sous"')
    expect(closed).toMatch(/>Sous<\/span>/)
    const open = sousTab(renderToStaticMarkup(<TabBar current="madplan" onSous={() => {}} sousOpen onMenu={() => {}} />))
    expect(open).toContain('aria-label="Spørg Sous"')
    expect(open).toContain('aria-expanded="true"')
    expect(open).toContain('title="Luk Sous"')
    expect(open).toMatch(/>Luk<\/span>/)
  })
})

describe('bar order', () => {
  it('has Madplan, Lister, Sous, Opskrifter, then the menu, and no settings tab', () => {
    const html = renderToStaticMarkup(<TabBar current="indstillinger" onSous={() => {}} onMenu={() => {}} />)
    const names = [...html.matchAll(/class="tab( [^"]*)?"[^>]*aria-label="([^"]+)"/g)].map((m) => m[2])
    expect(names).toEqual(['Madplan', 'Lister', 'Spørg Sous', 'Opskrifter', 'Menu'])
    expect(html).not.toContain('aria-current')
    expect(html).not.toContain('#indstillinger')
  })
})

describe('another tab while Sous is open', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.mocked(closeSous).mockClear()
  })

  const click = (extra: Partial<MouseEvent<HTMLAnchorElement>> = {}) => {
    const replace = vi.fn()
    vi.stubGlobal('location', { replace })
    const preventDefault = vi.fn()
    const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault, currentTarget: { href: 'https://x.dk/madplan/#lister' }, ...extra }
    leaveSous(e as unknown as MouseEvent<HTMLAnchorElement>)
    return { replace, preventDefault }
  }

  it('closes the chat and replaces its history step with the tab', () => {
    const { replace, preventDefault } = click()
    expect(closeSous).toHaveBeenCalledOnce()
    expect(preventDefault).toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('https://x.dk/madplan/#lister')
  })

  it('leaves a modified click to the browser', () => {
    const { replace, preventDefault } = click({ metaKey: true })
    expect(closeSous).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('another tab while the menu is open', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('closes the menu and replaces its history step with the tab', () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { replace })
    const close = vi.fn()
    const preventDefault = vi.fn()
    const e = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault, currentTarget: { href: 'https://x.dk/madplan/#opskrifter' } }
    leaveWith(close)(e as unknown as MouseEvent<HTMLAnchorElement>)
    expect(close).toHaveBeenCalledOnce()
    expect(preventDefault).toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('https://x.dk/madplan/#opskrifter')
  })

  it('marks ☰ as expanded and lifts the bar above the menu', () => {
    const html = renderToStaticMarkup(<TabBar current="madplan" onMenu={() => {}} menuOpen />)
    expect(html).toContain('class="bar menu-open"')
    expect(html).toMatch(/class="tab menu-tab"[^>]*aria-expanded="true"/)
  })
})
