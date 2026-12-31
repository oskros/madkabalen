import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ServingsControl } from './ServingsControl'

const render = (value: number, own: number, home: number, pieces = false, house = false) =>
  renderToStaticMarkup(<ServingsControl heading={<h3>Ingredienser</h3>} value={value} own={own} home={home} pieces={pieces} house={house} onChange={() => {}} />)

describe('ServingsControl', () => {
  it('offers the recipe’s own count while scaled', () => {
    const html = render(3, 4, 3)
    expect(html).toContain('value="3"')
    expect(html).toContain('Vis original (4)')
    expect(html).toContain('personer')
  })
  it('offers the way back to the household on the original', () => {
    const html = render(4, 4, 3)
    expect(html).toContain('Til 3 personer')
    expect(html).not.toContain('Vis original')
  })
  it('counts pieces for festmenu snacks', () => {
    const html = render(4, 12, 20, true)
    expect(html).toContain('stk.')
    expect(html).toContain('Vis original (12)')
  })
  it('stops at one and at the cap', () => {
    expect(render(1, 4, 3)).toMatch(/aria-label="Færre personer" disabled/)
    expect(render(12, 4, 3)).toMatch(/aria-label="Flere personer" disabled/)
    expect(render(12, 4, 3, false)).toContain('Vis original (4)')
  })
  it('offers no original on Madkabalen’s own recipes, only the way back to the household', () => {
    expect(render(4, 1, 4, false, true)).not.toContain('Vis original')
    expect(render(4, 1, 4, false, true)).not.toContain('Til 4')
    expect(render(6, 1, 4, false, true)).toContain('Til 4 personer')
    expect(render(1, 1, 4, false, true)).toContain('Til 4 personer')
  })
})
