import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DateStrip } from './DateStrip'
import { datesFrom } from './dates'

const strip = (days: number, more = true) => renderToStaticMarkup(
  <DateStrip
    label="Dage"
    today="2026-12-09"
    choices={datesFrom('2026-12-09', days).map((date) => ({ date }))}
    day={() => ({ on: false, className: '', label: 'dag', disabled: false, note: null })}
    onPick={() => {}}
    onMore={more ? () => {} : undefined}
  />,
)

const rows = (html: string) => html.split('<div class="strip-week">').slice(1)

describe('Flere dage', () => {
  it('takes the cell after the last shown day', () => {
    const all = rows(strip(14))
    expect(all).toHaveLength(3)
    expect(all[2]).toContain('<strong>22</strong></button><button type="button" class="strip-more" aria-label="Flere dage">')
  })

  it('takes Monday of a row of its own after a Sunday', () => {
    const all = rows(strip(12))
    expect(all).toHaveLength(3)
    expect(all[1]).toContain('>20<')
    expect(all[2]).toContain('aria-label="Flere dage"')
    expect(all[2]).not.toContain('<strong>')
    expect(all[2]).not.toContain('strip-blank')
  })

  it('is gone once every day is shown', () => {
    expect(strip(14, false)).not.toContain('Flere dage')
  })
})
