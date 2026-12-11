export function capitalise(s: string): string {
  return s ? s[0].toLocaleUpperCase('da-DK') + s.slice(1) : s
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
