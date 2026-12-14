import { dateLabel, dayHeading } from './dates'
import { InfoTitle, infoTitleId } from './InfoTitle'
import { nextLimit } from './planner'
import type { DayLimit } from './types'

export const limitText = (limit: DayLimit) => (limit ? `${limit} min` : 'Ingen')

/** A clock face filled to the share of an hour the evening allows. */
export function LimitDial({ limit }: { limit: DayLimit }) {
  return <span className={`limit-dial${limit ? '' : ' open'}`} style={limit ? { '--fill': Math.min(limit / 60, 1) } as React.CSSProperties : undefined} aria-hidden="true" />
}

export function DayLimits({ dates, limitOf, onChange }: { dates: string[]; limitOf: (date: string) => DayLimit; onChange: (date: string, limit: DayLimit) => void }) {
  return (
    <div className="field day-limits">
      <div className="field-label">
        <InfoTitle id="day-limits" title="Tid pr. aften" info="Tid i alt, uden forberedelse dagen før." />
      </div>
      <div className="limit-row" role="group" aria-labelledby={infoTitleId('day-limits')}>
        {dates.map((d) => {
          const limit = limitOf(d)
          return (
            <button key={d} type="button" className={`limit-day${limit ? ' set' : ''}`} aria-label={`${dateLabel(d)}: ${limit ? `højst ${limit} min` : 'ingen grænse'}`} onClick={() => onChange(d, nextLimit(limit))}>
              <span className="limit-when">{dayHeading(d)}</span>
              <LimitDial limit={limit} />
              <span className="limit-value">{limitText(limit)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
