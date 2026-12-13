import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const inSeasonNow = vi.fn()
vi.mock('./api', () => ({ inSeasonNow: () => inSeasonNow() }))

const { loadInSeason, SeasonPop, SeasonView, seasonHeading } = await import('./SeasonPop')

const DECEMBER = {
  month: 12,
  items: [
    { name: 'grønkål', fresh: true, category: 'vegetable' },
    { name: 'beder', fresh: true, category: 'vegetable', members: ['beder', 'rødbede'] },
    { name: 'torsk', fresh: true, category: 'fish' },
    { name: 'æble', fresh: false, category: 'fruit' },
  ],
}
const view = (data: Parameters<typeof SeasonView>[0]['data'], onPick = () => {}) =>
  renderToStaticMarkup(<SeasonView data={data} onPick={onPick} onClose={() => {}} />)

describe('seasonHeading', () => {
  it('names the month in Danish', () => {
    expect(seasonHeading(12)).toBe('I sæson i december')
    expect(seasonHeading(5)).toBe('I sæson i maj')
  })
})

describe('SeasonPop', () => {
  it('is a closed button that opens a dialog', () => {
    const html = renderToStaticMarkup(<SeasonPop text="Rødkål, grønkål" />)
    expect(html).toMatch(/^<button[^>]*type="button"/)
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('<span class="season-btn-lead">Rødkål, </span>grønkål</span><svg')
    expect(html).not.toContain('role="dialog"')
  })
})

describe('SeasonView', () => {
  it('shows every item as a chip by kind, stored crops under Fra lager', () => {
    const html = view(DECEMBER)
    expect(html).toContain('<h2 tabindex="-1">I sæson i december</h2>')
    expect(html).toContain('aria-label="Luk"')
    expect(html).not.toContain('aria-pressed')
    expect(html).toContain('<h3>Grønt</h3><ul class="season-chips"><li><button type="button" class="chip small">Beder</button></li><li><button type="button" class="chip small">Grønkål</button></li></ul></section>')
    expect(html).toContain('<h3>Frugt</h3><p class="season-sub">Fra lager</p><ul class="season-chips"><li><button type="button" class="chip small">Æble</button></li></ul>')
    expect(html).toContain('<h3>Fisk og skaldyr</h3><ul class="season-chips"><li><button type="button" class="chip small">Torsk</button></li></ul>')
  })

  it('waits and reports a failure', () => {
    expect(view(null)).toContain('season-wait')
    expect(view('failed')).toContain('class="hint"')
  })
})

describe('loadInSeason', () => {
  it('asks the database once a day and again after a failure', async () => {
    inSeasonNow.mockRejectedValueOnce(new Error('offline'))
    await expect(loadInSeason('a')).rejects.toThrow('offline')
    inSeasonNow.mockResolvedValue({ month: 12, items: [{ name: 'grønkål' }, { name: 'rødkål' }] })
    expect(await loadInSeason('a')).toEqual({ month: 12, items: [{ name: 'grønkål' }, { name: 'rødkål' }] })
    await loadInSeason('a')
    expect(inSeasonNow).toHaveBeenCalledTimes(2)
    await loadInSeason('b')
    expect(inSeasonNow).toHaveBeenCalledTimes(3)
  })
})
