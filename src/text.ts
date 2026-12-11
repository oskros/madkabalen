import { formatQty, unitFor } from './grocery'

export * from '../supabase/functions/_shared/text.ts'

export function formatAmount(qty: number | null, unit: string | null): string {
  return qty === null ? '' : `${formatQty(qty)}${unit ? ` ${unitFor(qty, unit)}` : ''}`
}
