import { useEffect } from 'react'
import type { Household, Plan } from './api'
import { useGrocery } from './useGrocery'
import { usePlanFeed } from './useLists'
import type { Freezable } from './haveStages'

export type ThawEntries = [string, string[]][]

/** Every open plan keeps the shopping list in step: a ready plan puts its groceries there, a draft takes back what it had put there. */
export function PlanFeeds({ plans, household, onChange, onThaw, onFreezable }: { plans: Plan[]; household: Household; onChange: () => void; onThaw: (planId: string, thaw: ThawEntries) => void; onFreezable: (planId: string, items: Freezable[]) => void }) {
  return (
    <>
      {plans.filter((p) => p.id).map((p) => (
        <PlanFeed key={p.id} plan={p} household={household} onChange={onChange} onThaw={(entries) => onThaw(p.id!, entries)} onFreezable={(items) => onFreezable(p.id!, items)} />
      ))}
    </>
  )
}

function PlanFeed({ plan, household, onChange, onThaw, onFreezable }: { plan: Plan; household: Household; onChange: () => void; onThaw: (thaw: ThawEntries) => void; onFreezable: (items: Freezable[]) => void }) {
  const grocery = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  usePlanFeed(plan, { ...grocery, loaded: grocery.current }, onChange)
  const thawKey = JSON.stringify([...grocery.thaw].sort(([a], [b]) => a.localeCompare(b)))
  useEffect(() => {
    onThaw(JSON.parse(thawKey))
  }, [thawKey])
  const freezableKey = grocery.current ? JSON.stringify(grocery.freezable) : null
  useEffect(() => {
    if (freezableKey) onFreezable(JSON.parse(freezableKey))
  }, [freezableKey])
  return null
}
