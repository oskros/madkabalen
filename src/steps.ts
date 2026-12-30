import { methodSteps, stepHeadings, type StepKind } from '../supabase/functions/_shared/text.ts'

const SENTENCE_END = /(?<=[.!?])\s+(?=["„«(]?[A-ZÆØÅ])/

export type Step = { text: string; group: string | null; tip: boolean; idx: number }
/** `num` is the step's number, or null for a tip, which is not a step. `marked` is the source step, on the last part of a marked step; `reason`, why the step is done, sits there too. */
export type StepItem = { text: string; num: number | null; marked?: number; reason?: string }
export type StepSection = { heading: string | null; items: StepItem[] }

export function splitSteps(steps: string[], groups?: readonly (string | null)[] | null, kinds?: readonly StepKind[] | null, maxLength = 200): Step[] {
  return methodSteps(steps, groups, kinds).flatMap(({ text: raw, group, tip, idx }) => {
    const text = raw.trim().replace(/\s+/g, ' ')
    if (tip || text.length <= maxLength * 1.2) return text ? [{ text, group, tip, idx }] : []
    const chunks: string[] = []
    for (const sentence of text.split(SENTENCE_END)) {
      const last = chunks.length - 1
      if (last >= 0 && chunks[last].length + 1 + sentence.length <= maxLength) chunks[last] += ` ${sentence}`
      else chunks.push(sentence)
    }
    return chunks.map((chunk) => ({ text: chunk, group, tip, idx }))
  })
}

/** The steps cut where a heading is shown; numbering runs on across sections and skips tips. */
export function stepSections(steps: string[], groups?: readonly (string | null)[] | null, kinds?: readonly StepKind[] | null, marked?: ReadonlySet<number>,
  reasons?: readonly (string | null)[] | null): StepSection[] {
  const split = splitSteps(steps, groups, kinds)
  const heads = stepHeadings(split.map((s) => s.group), split.length)
  const sections: StepSection[] = []
  let num = 0
  split.forEach((step, n) => {
    if (n === 0 || heads[n]) sections.push({ heading: heads[n], items: [] })
    const item: StepItem = { text: step.text, num: step.tip ? null : ++num }
    const last = split[n + 1]?.idx !== step.idx
    if (marked?.has(step.idx) && last) item.marked = step.idx
    const reason = reasons?.length === steps.length ? reasons[step.idx] : null
    if (reason && last && !step.tip) item.reason = reason
    sections[sections.length - 1].items.push(item)
  })
  return sections
}
