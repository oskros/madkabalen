export function capitalise(s: string): string {
  return s ? s[0].toLocaleUpperCase('da-DK') + s.slice(1) : s
}

/**
 * Where a recipe line writes a less-known word for its product (`at`, `len` in the line) and the known name to show.
 * `replace`: the known name stands alone; otherwise the line's own word follows it in brackets.
 */
export type NameNote = { at: number; len: number; shown: string; mode?: 'brackets' | 'replace' }

/**
 * "2 spsk engelsk sauce" reads "2 spsk worcestershiresauce (engelsk sauce)"; "1 dåse smørbønner" reads "1 dåse butterbeans".
 * The known name takes a capital only where the written word had one.
 */
export function withKnownName(item: string, note: NameNote | null | undefined): string {
  if (!note || note.at < 0 || note.len <= 0 || note.at + note.len > item.length) return item
  const written = item.slice(note.at, note.at + note.len)
  const capital = written[0] !== written[0].toLocaleLowerCase('da-DK')
  const shown = (capital ? note.shown[0].toLocaleUpperCase('da-DK') : note.shown[0].toLocaleLowerCase('da-DK')) + note.shown.slice(1)
  const known = note.mode === 'replace' ? shown : `${shown} (${written.toLocaleLowerCase('da-DK')})`
  return `${item.slice(0, note.at)}${known}${item.slice(note.at + note.len)}`
}

/** List items are written lowercase like the suggestions; capitals inside a name ("Earl Grey", "PH") mark a proper name or an abbreviation and stay. */
export function itemName(s: string): string {
  const rest = s.slice(1)
  return rest === rest.toLocaleLowerCase('da-DK') ? s.slice(0, 1).toLocaleLowerCase('da-DK') + rest : s
}

export function listText(items: string[], last = 'og'): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`
}

/** "1 middag", "3 middage" */
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The section heading to show above each step: where the source starts a new section, but none when the whole method is one section. */
export function stepHeadings(groups: readonly (string | null)[] | null | undefined, count: number): (string | null)[] {
  if (!groups || groups.length !== count) return Array(count).fill(null)
  const heads = groups.map((g, n) => (g && g !== groups[n - 1] ? g : null))
  const starts = heads.filter(Boolean).length
  return starts === 1 && heads[0] ? Array(count).fill(null) : heads
}

/** null: a step; tip: a tip the source put among the steps; tip_label: a bare label ("TIP:") whose tip is the next step. */
export type StepKind = 'tip' | 'tip_label' | null
/** `idx`: the source step it shows (a tip label joined to its tip counts as the tip's step). */
export type MethodStep = { text: string; group: string | null; tip: boolean; idx: number }

/** The method as shown: a bare tip label is joined to its tip, and tips are marked so they are not counted as steps. */
export function methodSteps(steps: readonly string[], groups?: readonly (string | null)[] | null, kinds?: readonly StepKind[] | null): MethodStep[] {
  const groupOf = (n: number) => (groups?.length === steps.length ? groups[n] ?? null : null)
  const kindOf = (n: number) => (kinds?.length === steps.length ? kinds[n] ?? null : null)
  const out: MethodStep[] = []
  let label = ''
  steps.forEach((step, n) => {
    const kind = kindOf(n)
    if (kind === 'tip_label' && n < steps.length - 1) {
      label += `${step.trim()} `
      return
    }
    out.push({ text: label + step, group: groupOf(n), tip: kind !== null || label !== '', idx: n })
    label = ''
  })
  return out
}
