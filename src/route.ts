export type Tab = 'madplan' | 'lister' | 'opskrifter' | 'indstillinger'

const tabs: Tab[] = ['madplan', 'lister', 'opskrifter', 'indstillinger']

export type Route = { tab: Tab; list?: string; plan?: string; date?: string; replace?: string }

export const planList = 'indkob'
export const listHash = (id: string) => `#lister/${id}`

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '')
  if (h === 'indkob') return { tab: 'lister', list: planList, replace: listHash(planList) }
  const open = h.match(/^lister\/(.*)$/)
  if (open) return open[1] ? { tab: 'lister', list: decodeURIComponent(open[1]) } : { tab: 'lister' }
  const dinner = h.match(/^madplan\/(\d{4}-\d{2}-\d{2})$/)
  if (dinner) return { tab: 'madplan', date: dinner[1], replace: '#madplan' }
  const plan = h.match(/^madplan\/(.*)$/)
  if (plan) return plan[1] ? { tab: 'madplan', plan: decodeURIComponent(plan[1]) } : { tab: 'madplan' }
  if (h === 'familie') return { tab: 'indstillinger', replace: '#indstillinger' }
  if (h === 'uge') return { tab: 'madplan', replace: '#madplan' }
  return { tab: tabs.includes(h as Tab) ? (h as Tab) : 'madplan' }
}

const remembered: Tab[] = ['madplan', 'lister']
const lastKey = (tab: Tab) => `madplan-last-page:${tab}`

/** Switching to a tab lands on the page last viewed there; tapping the tab already open goes to its start. */
export function tabHref(tab: Tab, current: Tab, last: string | null): string {
  if (tab === current || !remembered.includes(tab) || !last) return `#${tab}`
  const r = parseHash(last)
  return r.tab === tab && !r.replace ? last : `#${tab}`
}

export function lastPage(tab: Tab): string | null {
  try {
    return localStorage.getItem(lastKey(tab))
  } catch {
    return null
  }
}

export function rememberPage(tab: Tab, hash: string) {
  if (!remembered.includes(tab)) return
  try {
    localStorage.setItem(lastKey(tab), hash)
  } catch {
    return
  }
}
