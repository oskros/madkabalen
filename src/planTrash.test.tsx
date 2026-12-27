import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { fn: string; args: unknown }[] = []
let answer: { data: unknown; error: { message: string; code?: string } | null } = { data: null, error: null }
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (fn: string, args?: unknown) => {
      calls.push({ fn, args })
      return answer
    },
  },
}))
import { discardDraft, restorePlan, trashedPlans, trashPlan, type TrashedPlan } from './api'
import { PlanTrash, TrashList } from './PlanTrash'

const TRASHED: TrashedPlan[] = [
  { id: 'p1', deleted_at: '2026-12-10T10:00:00Z', status: 'locked', first: '2026-12-06', last: '2026-12-12', dinners: 7 },
  { id: 'p2', deleted_at: '2026-12-01T10:00:00Z', status: 'draft', first: '2026-11-28', last: '2026-11-28', dinners: 1 },
]

beforeEach(() => {
  calls.length = 0
  answer = { data: null, error: null }
})

describe('plan trash api', () => {
  it('moves a plan to the trash instead of deleting it', async () => {
    await trashPlan('p1')
    expect(calls).toEqual([{ fn: 'trash_plan', args: { p_plan: 'p1' } }])
  })

  it('discards a never-saved draft for good, without the trash', async () => {
    await discardDraft('p2')
    expect(calls).toEqual([{ fn: 'discard_draft', args: { p_plan: 'p2' } }])
  })

  it('passes a refused discard on', async () => {
    answer = { data: null, error: { message: 'plan not found', code: 'P0001' } }
    await expect(discardDraft('p1')).rejects.toThrow('plan not found')
  })

  it('restores a plan', async () => {
    await restorePlan('p1')
    expect(calls).toEqual([{ fn: 'restore_plan', args: { p_plan: 'p1' } }])
  })

  it('says a date is taken when another plan holds one of its dinners', async () => {
    answer = { data: null, error: { message: 'date_taken', code: 'MP409' } }
    await expect(restorePlan('p1')).rejects.toThrow('En af dagene er optaget.')
  })

  it('passes other restore errors on', async () => {
    answer = { data: null, error: { message: 'plan not found', code: 'P0001' } }
    await expect(restorePlan('p1')).rejects.toThrow('plan not found')
  })

  it('lists the trashed plans', async () => {
    answer = { data: TRASHED, error: null }
    expect(await trashedPlans()).toEqual(TRASHED)
    expect(calls).toEqual([{ fn: 'trashed_plans', args: undefined }])
  })
})

describe('PlanTrash', () => {
  it('shows nothing while the trash is empty', () => {
    expect(renderToStaticMarkup(<PlanTrash plans={[]} busy={false} onRestore={() => {}} />)).toBe('')
  })

  it('starts as a closed entry', () => {
    const html = renderToStaticMarkup(<PlanTrash plans={TRASHED} busy={false} onRestore={() => {}} />)
    expect(html).toContain('Slettede madplaner (2)')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toMatch(/<div class="collapse" inert="">[\s\S]*Gendan/)
  })

  it('lists each plan by its dates and dinners with a restore button', () => {
    const html = renderToStaticMarkup(<TrashList plans={TRASHED} busy={false} onRestore={() => {}} />)
    expect(html).toContain('<strong>6.-12. dec.</strong><small>7 middage</small>')
    expect(html).toContain('<small>1 middag</small>')
    expect(html).toContain('aria-label="Gendan 6.-12. dec."')
    expect(html.match(/>Gendan</g)).toHaveLength(2)
  })

  it('disables restore while the plans are busy', () => {
    const html = renderToStaticMarkup(<TrashList plans={TRASHED.slice(0, 1)} busy onRestore={() => {}} />)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Gendan/)
  })
})
