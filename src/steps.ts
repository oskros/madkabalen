import { stepHeadings } from '../supabase/functions/_shared/text.ts'

const SENTENCE_END = /(?<=[.!?])\s+(?=["„«(]?[A-ZÆØÅ])/

export type Step = { text: string; group: string | null }
export type StepSection = { heading: string | null; start: number; steps: string[] }

export function splitSteps(steps: string[], groups?: readonly (string | null)[] | null, maxLength = 200): Step[] {
  const groupOf = (n: number) => (groups?.length === steps.length ? groups[n] ?? null : null)
  return steps.flatMap((step, n) => {
    const group = groupOf(n)
    const text = step.trim().replace(/\s+/g, ' ')
    if (text.length <= maxLength * 1.2) return text ? [{ text, group }] : []
    const chunks: string[] = []
    for (const sentence of text.split(SENTENCE_END)) {
      const last = chunks.length - 1
      if (last >= 0 && chunks[last].length + 1 + sentence.length <= maxLength) chunks[last] += ` ${sentence}`
      else chunks.push(sentence)
    }
    return chunks.map((chunk) => ({ text: chunk, group }))
  })
}

/** The steps cut where a heading is shown; numbering runs on across sections, so start is the first step's index. */
export function stepSections(steps: string[], groups?: readonly (string | null)[] | null): StepSection[] {
  const split = splitSteps(steps, groups)
  const heads = stepHeadings(split.map((s) => s.group), split.length)
  const sections: StepSection[] = []
  split.forEach((step, n) => {
    if (n === 0 || heads[n]) sections.push({ heading: heads[n], start: n, steps: [] })
    sections[sections.length - 1].steps.push(step.text)
  })
  return sections
}
