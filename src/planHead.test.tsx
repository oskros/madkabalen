import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { PlanHead } from './Madplan'
import { planView } from './planView'
import type { Plan } from './api'

vi.mock('./supabase', () => ({ supabase: { auth: { onAuthStateChange: () => {} } } }))

const PLAN = { id: 'p1', status: 'locked', dinners: [{ day: 0, date: '2026-12-14' }, { day: 6, date: '2026-12-20' }] } as unknown as Plan
const TODAY = '2026-12-13'

const head = (param: string | undefined, loaded: boolean, open: Plan[] = [], past?: Plan | null) => {
  const view = planView(open, param, loaded, TODAY, past)
  const shown = view.kind === 'plan' ? view.plan : null
  return renderToStaticMarkup(<PlanHead view={view} param={param} stage={false} titled={shown} closed={false} saved={null} household="Familien Skotte Kaiser" onBack={() => {}} />)
}
const title = (html: string) => html.match(/<h1 class="page-title">(.*?)<\/h1>/)?.[1]

describe('plan header on a plan route', () => {
  it('never shows the overview title while the plans load', () => {
    const html = head('p1', false)
    expect(title(html)).not.toContain('Madplaner')
    expect(html).toContain('Tilbage til Madplaner')
  })
  it('never shows the overview title while a past plan loads', () => {
    const html = head('p9', true, [PLAN], undefined)
    expect(title(html)).not.toContain('Madplaner')
    expect(html).toContain('Tilbage til Madplaner')
  })
  it('shows the date range once the plan is there', () => {
    expect(title(head('p1', true, [PLAN]))).not.toBe(title(head('p1', false)))
    expect(title(head('p1', true, [PLAN]))).not.toContain('Madplaner')
  })
  it('keeps the missing page header when the plan is gone', () => {
    expect(title(head('p9', true, [PLAN], null))).toBe('Madplan')
  })
  it('shows the overview title on the overview, also while loading', () => {
    expect(title(head('planer', false))).toBe('Madplaner')
    expect(title(head('planer', true, [PLAN]))).toBe('Madplaner')
  })
  it('shows no overview title while the default route loads', () => {
    expect(title(head(undefined, false))).not.toContain('Madplaner')
  })
  it('names the household under the title on the overview, a plan and a missing plan', () => {
    const sub = (html: string) => html.match(/<p class="page-sub">(.*?)<\/p>/)?.[1]
    for (const html of [head('planer', true, [PLAN]), head(undefined, true), head('p1', true, [PLAN]), head('p9', true, [PLAN], null), head('p1', false)]) {
      expect(sub(html)).toBe('Familien Skotte Kaiser')
    }
  })
})
