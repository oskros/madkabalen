import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TabBar } from './TabBar'

const sousButton = (html: string) => html.match(/<button[^>]*class="sous-btn"[\s\S]*?<\/button>/)?.[0] ?? ''

describe('Sous button', () => {
  it('only opens Sous: the same label and title whether Sous is open or not', () => {
    for (const sousOpen of [false, true]) {
      const button = sousButton(renderToStaticMarkup(<TabBar current="madplan" onSous={() => {}} sousOpen={sousOpen} />))
      expect(button).toContain('aria-label="Spørg Sous"')
      expect(button).toContain('title="Spørg Sous"')
      expect(button).toContain(`aria-expanded="${sousOpen}"`)
      expect(button).toMatch(/>Sous<\/span>/)
    }
  })

  it('sits between Lister and Opskrifter', () => {
    const html = renderToStaticMarkup(<TabBar current="madplan" onSous={() => {}} />)
    const order = ['aria-label="Lister"', 'class="sous-btn"', 'aria-label="Opskrifter"'].map((s) => html.indexOf(s))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('is left out when Sous is off', () => {
    expect(sousButton(renderToStaticMarkup(<TabBar current="madplan" />))).toBe('')
  })
})
