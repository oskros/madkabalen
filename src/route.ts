import { TABS, type Tab } from '../supabase/functions/chat/context'
import { parseDayHash, type DayLink } from '../supabase/functions/_shared/links'
import { OVERVIEW_HASH } from './planView'

export type { Tab }

/** `fest`: the Festmenuer page, '' for the list of menus or a menu's id. */
export type Route = { tab: Tab; list?: string; plan?: string; recipe?: string; section?: SettingsSection; admin?: boolean; day?: DayLink; fest?: string; replace?: string }

export const SETTINGS_SECTIONS = ['familie', 'madplan', 'lister', 'paamindelser', 'appen'] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]
export const settingsHash = (section?: SettingsSection) => (section ? `#indstillinger/${section}` : '#indstillinger')
export const ADMIN_HASH = '#indstillinger/admin'

/** Admin opens from the menu: its back button returns to the tab it was opened from, or Madplan after a deep link. */
let adminFrom: Tab | null = null
export const markAdminFrom = (tab: Tab) => {
  adminFrom = tab
}
export const forgetAdminFrom = () => {
  adminFrom = null
}
export const adminReturn = (): Tab => adminFrom ?? 'madplan'
export function leaveAdmin() {
  if (adminFrom) history.back()
  else location.replace('#madplan')
  adminFrom = null
}

/** Settings is a page, not a tab: its back button returns to the tab it was opened from, or Madplan after a deep link. */
let settingsFrom: Tab | null = null
export const markSettingsFrom = (tab: Tab) => {
  settingsFrom = tab === 'indstillinger' ? settingsFrom : tab
}
export const forgetSettingsFrom = () => {
  settingsFrom = null
}
export const settingsReturn = (): Tab => settingsFrom ?? 'madplan'
export function leaveSettings() {
  if (settingsFrom) history.back()
  else location.replace('#madplan')
  settingsFrom = null
}

export const PLAN_LIST = 'indkob'
export const ALL_LISTS = 'alle'
export const listHash = (id: string) => `#lister/${id}`
export const festHash = (id?: string) => (id ? `#festmenuer/${id}` : '#festmenuer')

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '')
  const open = h.match(/^lister(?:\/([\w-]*))?$/)
  if (open) return open[1] ? { tab: 'lister', list: open[1] } : { tab: 'lister' }
  const fest = h.match(/^festmenuer(?:\/([\w-]*))?$/)
  if (fest) return { tab: 'madplan', fest: fest[1] ?? '' }
  const day = parseDayHash(`#${h}`)
  if (day) return { tab: 'madplan', day }
  const plan = h.match(/^madplan(?:\/([\w-]*))?$/)
  if (plan) return plan[1] ? { tab: 'madplan', plan: plan[1] } : { tab: 'madplan' }
  const recipe = h.match(/^opskrifter\/([\w-]+)$/)
  if (recipe) return { tab: 'opskrifter', recipe: recipe[1] }
  if (`#${h}` === ADMIN_HASH) return { tab: 'indstillinger', admin: true }
  const settings = h.match(/^indstillinger\/([\w-]*)$/)
  if (settings) return SETTINGS_SECTIONS.includes(settings[1] as SettingsSection) ? { tab: 'indstillinger', section: settings[1] as SettingsSection } : { tab: 'indstillinger' }
  return { tab: TABS.includes(h as Tab) ? (h as Tab) : 'madplan' }
}

const REMEMBERED: Tab[] = ['madplan', 'lister']
const lastKey = (tab: Tab) => `madplan-last-page:${tab}`

const OVERVIEW: Record<Tab, string> = { madplan: OVERVIEW_HASH, lister: listHash(ALL_LISTS), opskrifter: '#opskrifter', indstillinger: settingsHash() }

/** Switching to a tab lands on the page last viewed there; tapping the tab already open goes to its overview. */
export function tabHref(tab: Tab, current: Tab | null, last: string | null): string {
  if (tab === current) return OVERVIEW[tab]
  if (!REMEMBERED.includes(tab) || !last?.startsWith('#')) return `#${tab}`
  const r = parseHash(last)
  return r.tab === tab && !r.replace && !r.day ? last : `#${tab}`
}

export function lastPage(tab: Tab): string | null {
  try {
    return localStorage.getItem(lastKey(tab))
  } catch {
    return null
  }
}

let recalled: string | null = null

export function markRecalled(href: string, last: string | null) {
  recalled = href === last ? href : null
}

export function settleRecall(hash: string) {
  if (recalled !== hash) recalled = null
}

/** A remembered page that is gone (deleted, or another account's) falls back to the tab's start; a gone page opened from a link says so. */
export const isRecalled = (hash: string) => recalled !== null && recalled === hash

export function leaveRecalled(tab: Tab) {
  recalled = null
  location.replace(`#${tab}`)
}

export function rememberPage(tab: Tab, hash: string) {
  if (!REMEMBERED.includes(tab)) return
  try {
    localStorage.setItem(lastKey(tab), hash)
  } catch {
    return
  }
}
