/**
 * A recipe line's amount, read past a leading bullet or dash and the lead words before it ("• 3 fed hvidløg",
 * "evt. 2 fed hvidløg"). The words are the rows of line_lead_words; oar_configs kcal/lines.py after_lead is the same rule.
 */

export type LeadWords = ReadonlySet<string>

export const NO_LEAD_WORDS: LeadWords = new Set()

const LEAD_MARKS = /^[•·*–—-]+ ?/
const AMOUNT_START = /^[0-9½¼¾⅓⅔]/

/** The lead words before the amount and the line from its amount on; none and the line itself when no amount follows. Spaces already collapsed to one. */
export function splitLead(text: string, leads: LeadWords): [string[], string] {
  let rest = text.replace(LEAD_MARKS, '')
  const words: string[] = []
  for (;;) {
    const cut = rest.indexOf(' ')
    const word = (cut < 0 ? rest : rest.slice(0, cut)).replace(/,+$/, '').toLowerCase()
    if (!leads.has(word)) break
    rest = cut < 0 ? '' : rest.slice(cut + 1)
    words.push(word)
  }
  return AMOUNT_START.test(rest) ? [words, rest] : [[], text]
}

export const afterLead = (text: string, leads: LeadWords): string => splitLead(text, leads)[1]
