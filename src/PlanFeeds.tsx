import { useEffect, useState } from 'react'
import type { Household, Plan } from './api'
import { useGrocery } from './Grocery'
import { usePlanFeed } from './useLists'

/** Every open plan keeps the shopping list in step: a ready plan puts its groceries there, a draft takes back what it had put there. */
export function PlanFeeds({ plans, household, onChange, onThaw }: { plans: Plan[]; household: Household; onChange: () => void; onThaw: (thaw: Set<string>) => void }) {
  const [thaw, setThaw] = useState<Record<string, string[]>>({})
  const key = JSON.stringify(Object.entries(thaw).filter(([id]) => plans.some((p) => p.id === id)))
  useEffect(() => {
    onThaw(new Set((JSON.parse(key) as [string, string[]][]).flatMap(([, ids]) => ids)))
  }, [key])
  return (
    <>
      {plans.filter((p) => p.id).map((p) => (
        <PlanFeed key={p.id} plan={p} household={household} onChange={onChange} onThaw={(ids) => setThaw((t) => ({ ...t, [p.id!]: ids }))} />
      ))}
    </>
  )
}

function PlanFeed({ plan, household, onChange, onThaw }: { plan: Plan; household: Household; onChange: () => void; onThaw: (ids: string[]) => void }) {
  const grocery = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  usePlanFeed(plan, grocery.items, grocery.dishOf, grocery.frozen, grocery.loaded, false, onChange)
  const thawKey = [...grocery.thaw].sort().join(',')
  useEffect(() => {
    onThaw(thawKey ? thawKey.split(',') : [])
  }, [thawKey])
  return null
}
