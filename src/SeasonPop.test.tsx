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

  it('lists every kind with its heading, stored crops last and muted, and no tabs', () => {
    const html = view(DECEMBER)
    expect(html).not.toContain('aria-pressed')
    expect(html.match(/<h3><span class="season-dot"><\/span>([^<]+)<\/h3>/g)?.map((h) => h.replace(/<[^>]+>/g, ''))).toEqual(['Grønt', 'Frugt', 'Fisk og skaldyr'])
    expect(html).toContain('class="season-kind cat-vegetarian"><h3>')
    expect(html).toMatch(/Grønt<\/h3><ul class="season-items"><li><button type="button" class="season-item"><span>Beder<\/span><svg[^]*?<\/svg><\/button><\/li><li><button type="button" class="season-item"><span>Grønkål<\/span>/)
    expect(html).toContain('Frugt</h3><p class="season-sub">Kun fra lager.</p><ul class="season-items"><li><button type="button" class="season-item stored" aria-label="Æble, fra lager"><span>Æble<span class="season-mark" aria-hidden="true"> · lager</span></span>')
    expect(html).toContain('class="season-kind cat-fish">')
  })

  it('marks imported produce after the Danish harvest, before stored crops', () => {
    const html = view({ month: 12, items: [
      { name: 'æble', fresh: false, category: 'fruit' },
      { name: 'clementin', fresh: true, category: 'fruit', imported: true },
      { name: 'aronia', fresh: true, category: 'fruit' },
    ] })
    expect(html).not.toContain('Kun fra lager.')
    expect(html).toMatch(/<span>Aronia<\/span>.*<button type="button" class="season-item" aria-label="Clementin, importeret"><span>Clementin<span class="season-mark below" aria-hidden="true">importeret<\/span><\/span>.*class="season-item stored" aria-label="Æble, fra lager"/)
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
