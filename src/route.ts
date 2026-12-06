export type Tab = 'uge' | 'lister' | 'opskrifter' | 'indstillinger'

const tabs: Tab[] = ['uge', 'lister', 'opskrifter', 'indstillinger']

export function parseHash(hash: string): { tab: Tab; replace?: string } {
  const h = hash.replace(/^#/, '')
  if (h === 'indkob') return { tab: 'lister', replace: '#lister' }
  if (h === 'familie') return { tab: 'indstillinger', replace: '#indstillinger' }
  return { tab: tabs.includes(h as Tab) ? (h as Tab) : 'uge' }
}

export const weekKey = 'madplan-week'

const isWeek = (w: string | null): w is string => !!w && /^\d{4}-W\d{2}$/.test(w)

export function storedWeek(session: string | null, last: string | null, current: string): string {
  if (isWeek(session)) return session
  return isWeek(last) && last > current ? last : current
}
