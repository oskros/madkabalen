import { TABS, type Tab } from '../supabase/functions/chat/context'

export type { Tab }

export type Route = { tab: Tab; list?: string; plan?: string; date?: string; replace?: string }

export const PLAN_LIST = 'indkob'
export const listHash = (id: string) => `#lister/${id}`

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '')
  const open = h.match(/^lister(?:\/([\w-]*))?$/)
  if (open) return open[1] ? { tab: 'lister', list: open[1] } : { tab: 'lister' }
  const dinner = h.match(/^madplan\/(\d{4}-\d{2}-\d{2})$/)
  if (dinner) return { tab: 'madplan', date: dinner[1], replace: '#madplan' }
  const plan = h.match(/^madplan(?:\/([\w-]*))?$/)
  if (plan) return plan[1] ? { tab: 'madplan', plan: plan[1] } : { tab: 'madplan' }
  return { tab: TABS.includes(h as Tab) ? (h as Tab) : 'madplan' }
}

const REMEMBERED: Tab[] = ['madplan', 'lister']
const lastKey = (tab: Tab) => `madplan-last-page:${tab}`

/** Switching to a tab lands on the page last viewed there; tapping the tab already open goes to its start. */
export function tabHref(tab: Tab, current: Tab, last: string | null): string {
  if (tab === current || !REMEMBERED.includes(tab) || !last?.startsWith('#')) return `#${tab}`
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
  if (!REMEMBERED.includes(tab)) return
  try {
    localStorage.setItem(lastKey(tab), hash)
  } catch {
    return
  }
}
