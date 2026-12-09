import { Hourglass } from './icons'

export type Prep = { label: string; text: string }

export function PrepChip({ prep }: { prep: Prep }) {
  return <span className="prep-chip" role="img" title={prep.text} aria-label={prep.text}><Hourglass />{prep.label}</span>
}
