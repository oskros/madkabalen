import { formatQty } from './grocery'

export function capitalise(s: string): string {
  return s ? s[0].toLocaleUpperCase('da-DK') + s.slice(1) : s
}

export function listText(items: string[], last = 'og'): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`
}

export function formatAmount(qty: number | null, unit: string | null): string {
  return qty === null ? '' : `${formatQty(qty)}${unit ? ` ${unit}` : ''}`
}
