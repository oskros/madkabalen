export type Tab = 'uge' | 'lister' | 'opskrifter' | 'indstillinger'

const tabs: Tab[] = ['uge', 'lister', 'opskrifter', 'indstillinger']

export type Route = { tab: Tab; list?: string; replace?: string }

export const planList = 'indkob'
export const listHash = (id: string) => `#lister/${id}`

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '')
  if (h === 'indkob') return { tab: 'lister', list: planList, replace: listHash(planList) }
  const open = h.match(/^lister\/(.*)$/)
  if (open) return open[1] ? { tab: 'lister', list: decodeURIComponent(open[1]) } : { tab: 'lister' }
  if (h === 'familie') return { tab: 'indstillinger', replace: '#indstillinger' }
  return { tab: tabs.includes(h as Tab) ? (h as Tab) : 'uge' }
}

export const weekKey = 'madplan-week'

const isWeek = (w: string | null): w is string => !!w && /^\d{4}-W\d{2}$/.test(w)

export function storedWeek(session: string | null, last: string | null, current: string): string {
  if (isWeek(session)) return session
  return isWeek(last) && last > current ? last : current
}
