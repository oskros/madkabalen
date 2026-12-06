export type Tab = 'uge' | 'lister' | 'opskrifter' | 'indstillinger'

const tabs: Tab[] = ['uge', 'lister', 'opskrifter', 'indstillinger']

export function parseHash(hash: string): { tab: Tab; replace?: string } {
  const h = hash.replace(/^#/, '')
  if (h === 'indkob') return { tab: 'lister', replace: '#lister' }
  if (h === 'familie') return { tab: 'indstillinger', replace: '#indstillinger' }
  return { tab: tabs.includes(h as Tab) ? (h as Tab) : 'uge' }
}

export const weekKey = 'madplan-week'

export function storedWeek(stored: string | null, current: string): string {
  return stored && /^\d{4}-W\d{2}$/.test(stored) ? stored : current
}
