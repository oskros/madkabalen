import { methodSteps, stepHeadings, type StepKind } from '../supabase/functions/_shared/text.ts'

const SENTENCE_END = /(?<=[.!?])\s+(?=["„«(]?[A-ZÆØÅ])/

export type Step = { text: string; group: string | null; tip: boolean }
/** `num` is the step's number, or null for a tip, which is not a step. */
export type StepItem = { text: string; num: number | null }
export type StepSection = { heading: string | null; items: StepItem[] }

export function splitSteps(steps: string[], groups?: readonly (string | null)[] | null, kinds?: readonly StepKind[] | null, maxLength = 200): Step[] {
  return methodSteps(steps, groups, kinds).flatMap(({ text: raw, group, tip }) => {
    const text = raw.trim().replace(/\s+/g, ' ')
    if (tip || text.length <= maxLength * 1.2) return text ? [{ text, group, tip }] : []
    const chunks: string[] = []
    for (const sentence of text.split(SENTENCE_END)) {
      const last = chunks.length - 1
      if (last >= 0 && chunks[last].length + 1 + sentence.length <= maxLength) chunks[last] += ` ${sentence}`
      else chunks.push(sentence)
    }
    return chunks.map((chunk) => ({ text: chunk, group, tip }))
  })
}

/** The steps cut where a heading is shown; numbering runs on across sections and skips tips. */
export function stepSections(steps: string[], groups?: readonly (string | null)[] | null, kinds?: readonly StepKind[] | null): StepSection[] {
  const split = splitSteps(steps, groups, kinds)
  const heads = stepHeadings(split.map((s) => s.group), split.length)
  const sections: StepSection[] = []
  let num = 0
  split.forEach((step, n) => {
    if (n === 0 || heads[n]) sections.push({ heading: heads[n], items: [] })
    sections[sections.length - 1].items.push({ text: step.text, num: step.tip ? null : ++num })
  })
  return sections
}
