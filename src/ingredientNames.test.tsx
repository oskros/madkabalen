import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./api', () => ({
  ingredientDisplayNames: async () => [{ name: 'karl johan', display_name: 'Karl Johan' }, { name: 'tørrede karl johan', display_name: 'tørrede Karl Johan' }],
}))

const { ingredientLabel, ingredientName, loadIngredientNames } = await import('./ingredientNames')
const { SeasonView } = await import('./SeasonPop')

describe('ingredient names', () => {
  it('capitalise only the first letter until the stored casings have loaded', () => {
    expect(ingredientLabel('karl johan')).toBe('Karl johan')
  })

  it('keep a stored casing in labels and inside sentences', async () => {
    await loadIngredientNames()
    expect(ingredientLabel('karl johan')).toBe('Karl Johan')
    expect(ingredientLabel('tørrede karl johan')).toBe('Tørrede Karl Johan')
    expect(ingredientName('tørrede karl johan')).toBe('tørrede Karl Johan')
    expect(ingredientLabel('kantarel')).toBe('Kantarel')
    expect(ingredientName('kantarel')).toBe('kantarel')
  })

  it('show Karl Johan on the I sæson list', async () => {
    await loadIngredientNames()
    const html = renderToStaticMarkup(<SeasonView data={{ month: 9, items: [{ name: 'karl johan', fresh: true, category: 'vegetable' }] }} onPick={() => {}} onClose={() => {}} />)
    expect(html).toContain('<span>Karl Johan</span>')
  })
})
