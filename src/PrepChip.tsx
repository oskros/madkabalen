import { Hourglass, Snowflake } from './icons'
import type { Prep } from './prepTime'

export type { Prep }

export const PrepIcon = ({ kind }: Pick<Prep, 'kind'>) => (kind === 'thaw' ? <Snowflake /> : <Hourglass />)

const VERB: Record<Prep['kind'], string> = { thaw: 'Tø op', prep: 'Forbered', made: 'Lav' }

/** `at`: the label is a moment, so the chip says what to do then. */
export function PrepChip({ prep, at = false }: { prep: Prep; at?: boolean }) {
  return (
    <span className={`prep-chip ${prep.kind}${prep.late ? ' late' : ''}`} role="img" title={prep.text} aria-label={prep.text}>
      <PrepIcon kind={prep.kind} />{at ? `${VERB[prep.kind]} ${prep.label.charAt(0).toLowerCase()}${prep.label.slice(1)}` : prep.label}
    </span>
  )
}

export function PrepChips({ preps }: { preps: Prep[] }) {
  if (!preps.length) return null
  return <span className="prep-chips">{preps.map((p) => <PrepChip key={p.kind} prep={p} at />)}</span>
}
