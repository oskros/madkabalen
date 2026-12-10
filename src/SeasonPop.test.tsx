import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const inSeasonNow = vi.fn()
vi.mock('./api', () => ({ inSeasonNow: () => inSeasonNow() }))

const { loadInSeason, SeasonPop, seasonHeading } = await import('./SeasonPop')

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
