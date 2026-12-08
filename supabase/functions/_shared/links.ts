/** A dinner a reminder is about: the plan at that day, optionally with one of its dishes or its rating open. */
export type DayLink = { date: string; recipe?: string; rate?: true }

const DAY_LINK = /^#madplan\/dag\/(\d{4}-\d{2}-\d{2})(?:\/(bedoem)|\/opskrift\/([a-z0-9-]+))?$/
const OLD_DAY_LINK = /^#madplan\/(\d{4}-\d{2}-\d{2})$/

export function dayHash({ date, recipe, rate }: DayLink): string {
  return `#madplan/dag/${date}${rate ? '/bedoem' : recipe ? `/opskrift/${recipe}` : ''}`
}

export function parseDayHash(hash: string): DayLink | null {
  const m = hash.match(DAY_LINK)
  if (m) return m[2] ? { date: m[1], rate: true } : m[3] ? { date: m[1], recipe: m[3] } : { date: m[1] }
  const old = hash.match(OLD_DAY_LINK)
  return old ? { date: old[1] } : null
}
