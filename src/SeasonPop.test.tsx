import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const inSeasonNow = vi.fn()
vi.mock('./api', () => ({ inSeasonNow: () => inSeasonNow() }))

const { loadInSeason, SeasonPop, SeasonView, seasonHeading } = await import('./SeasonPop')

const DECEMBER = {
  month: 12,
  items: [
    { name: 'grønkål', fresh: true, category: 'vegetable' },
    { name: 'beder', fresh: true, category: 'vegetable', varieties: ['bolsje', 'gul', 'rød'] },
    { name: 'torsk', fresh: true, category: 'fish' },
    { name: 'æble', fresh: false, category: 'fruit' },
  ],
}
const view = (data: Parameters<typeof SeasonView>[0]['data'], pick = 0) =>
  renderToStaticMarkup(<SeasonView data={data} pick={pick} onPick={() => {}} onClose={() => {}} />)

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
  it('shows the picked group by kind, with varieties inline and no counts', () => {
    const html = view(DECEMBER)
    expect(html).toContain('<h2 tabindex="-1">I sæson i december</h2>')
    expect(html).toContain('aria-label="Luk"')
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*><span class="seg-check"[^>]*>.*?<\/span><span class="seg-label">Høstet nu<\/span><\/button><button[^>]*aria-pressed="false"[^>]*><span class="seg-label">Fra lager<\/span><\/button>/)
    expect(html).toContain('<h3>Grønt</h3><ul class="season-grid"><li>beder<span class="season-varieties"> · bolsje, gul, rød</span></li><li>grønkål</li></ul>')
    expect(html).toContain('<h3>Fisk og skaldyr</h3>')
    expect(html).not.toContain('æble')
    expect(html).not.toMatch(/· \d/)
  })

  it('switches to stored crops', () => {
    const html = view(DECEMBER, 1)
    expect(html).toContain('<h3>Frugt</h3><ul class="season-grid"><li>æble</li></ul>')
    expect(html).not.toContain('torsk')
  })

  it('hides the toggle when the month has one group', () => {
    const html = view({ month: 7, items: [{ name: 'jordbær', fresh: true, category: 'fruit' }] })
    expect(html).toContain('<h2 tabindex="-1">I sæson i juli</h2>')
    expect(html).not.toContain('aria-pressed')
    expect(html).toContain('<li>jordbær</li>')
  })

  it('lists rows without fresh flat, waits, and reports a failure', () => {
    expect(view({ month: 12, items: [{ name: 'grønkål' }] })).toContain('<ul class="season-grid"><li>grønkål</li></ul>')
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
