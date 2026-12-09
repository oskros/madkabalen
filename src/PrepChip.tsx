import { Hourglass, Snowflake } from './icons'
import type { Prep } from './prepTime'

export type { Prep }

export const PrepIcon = ({ kind }: Pick<Prep, 'kind'>) => (kind === 'thaw' ? <Snowflake /> : <Hourglass />)

export function PrepChip({ prep }: { prep: Prep }) {
  return (
    <span className={`prep-chip ${prep.kind}${prep.late ? ' late' : ''}`} role="img" title={prep.text} aria-label={prep.text}>
      <PrepIcon kind={prep.kind} />{prep.label}
    </span>
  )
}

export function PrepChips({ preps }: { preps: Prep[] }) {
  if (!preps.length) return null
  return <span className="prep-chips">{preps.map((p) => <PrepChip key={p.kind} prep={p} />)}</span>
}
