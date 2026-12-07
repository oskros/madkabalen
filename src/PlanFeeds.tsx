import { useEffect } from 'react'
import type { Household, Plan } from './api'
import { useGrocery } from './useGrocery'
import { usePlanFeed } from './useLists'

export type ThawEntries = [string, string[]][]

/** Every open plan keeps the shopping list in step: a ready plan puts its groceries there, a draft takes back what it had put there. */
export function PlanFeeds({ plans, household, onChange, onThaw }: { plans: Plan[]; household: Household; onChange: () => void; onThaw: (planId: string, thaw: ThawEntries) => void }) {
  return (
    <>
      {plans.filter((p) => p.id).map((p) => (
        <PlanFeed key={p.id} plan={p} household={household} onChange={onChange} onThaw={(entries) => onThaw(p.id!, entries)} />
      ))}
    </>
  )
}

function PlanFeed({ plan, household, onChange, onThaw }: { plan: Plan; household: Household; onChange: () => void; onThaw: (thaw: ThawEntries) => void }) {
  const grocery = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  usePlanFeed(plan, grocery, onChange)
  const thawKey = JSON.stringify([...grocery.thaw].sort(([a], [b]) => a.localeCompare(b)))
  useEffect(() => {
    onThaw(JSON.parse(thawKey))
  }, [thawKey])
  return null
}
