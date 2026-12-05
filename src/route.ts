export type Tab = 'uge' | 'opskrifter' | 'indstillinger'
export type WeekView = 'plan' | 'liste'

const tabs: Tab[] = ['uge', 'opskrifter', 'indstillinger']

export function parseHash(hash: string): { tab: Tab; view?: WeekView; replace?: string } {
  const h = hash.replace(/^#/, '')
  if (h === 'indkob') return { tab: 'uge', view: 'liste', replace: '#uge' }
  if (h === 'familie') return { tab: 'indstillinger', replace: '#indstillinger' }
  return { tab: tabs.includes(h as Tab) ? (h as Tab) : 'uge' }
}

export function storedView(value: string | null): WeekView {
  return value === 'liste' ? 'liste' : 'plan'
}

export const weekKey = 'madplan-week'

export function storedWeek(stored: string | null, current: string): string {
  return stored && /^\d{4}-W\d{2}$/.test(stored) ? stored : current
}
