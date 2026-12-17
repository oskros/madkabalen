import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const inSeasonNow = vi.fn()
vi.mock('./api', () => ({ inSeasonNow: () => inSeasonNow(), inSeason: () => Promise.resolve([]) }))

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
  it('is a closed Sæsonvarer button that opens a dialog', () => {
    const html = renderToStaticMarkup(<SeasonPop />)
    expect(html).toMatch(/^<button[^>]*type="button"[^>]*class="btn tiny"/)
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toMatch(/<\/svg>Sæsonvarer<\/button>$/)
    expect(html).not.toContain('role="dialog"')
  })

  it('takes the look and label of the link that opens it', () => {
    expect(renderToStaticMarkup(<SeasonPop className="link-btn">Se alt i sæson</SeasonPop>))
      .toBe('<button type="button" class="link-btn" aria-haspopup="dialog" aria-expanded="false">Se alt i sæson</button>')
  })
})

describe('SeasonView', () => {
  it('shows the current month with steps to the months around it', () => {
    const html = view(DECEMBER)
    expect(html).toContain('<h2 tabindex="-1">December</h2>')
    expect(html).toContain('aria-label="Vis november"')
    expect(html).toContain('aria-label="Vis januar"')
    expect(html).not.toContain('season-now')
    expect(html).toContain('aria-label="Luk"')
  })

  it('tabs one kind at a time, the first shown, stored crops under Fra lager', () => {
    const html = view(DECEMBER)
    expect(html.match(/<button type="button" aria-pressed="(true|false)"><span class="seg-label">([^<]+)</g)).toEqual([
      '<button type="button" aria-pressed="true"><span class="seg-label">Grønt<',
      '<button type="button" aria-pressed="false"><span class="seg-label">Frugt<',
      '<button type="button" aria-pressed="false"><span class="seg-label">Fisk<',
    ])
    expect(html).toContain('class="season-kind cat-vegetarian on"><h3>')
    expect(html).toContain('Grønt</h3><ul class="season-items"><li><button type="button" class="season-item">Beder</button></li><li><button type="button" class="season-item">Grønkål</button></li></ul></section>')
    expect(html).toContain('Frugt</h3><p class="season-sub">Fra lager</p><ul class="season-items stored"><li><button type="button" class="season-item">Æble</button></li></ul>')
    expect(html).toContain('class="season-kind cat-fish">')
  })

  it('leaves out the tabs when one kind is in season', () => {
    expect(view({ month: 6, items: [{ name: 'torsk', fresh: true, category: 'fish' }] })).not.toContain('season-tabs')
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
