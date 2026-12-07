import { useEffect, useState } from 'react'
import type { Household, Plan } from './api'
import { useGrocery } from './Grocery'
import { usePlanFeed } from './useLists'

/** Every open plan keeps the shopping list in step: a ready plan puts its groceries there, a draft takes back what it had put there. */
export function PlanFeeds({ plans, household, onChange, onThaw }: { plans: Plan[]; household: Household; onChange: () => void; onThaw: (thaw: Map<string, string[]>) => void }) {
  const [thaw, setThaw] = useState<Record<string, [string, string[]][]>>({})
  const key = JSON.stringify(Object.entries(thaw).filter(([id]) => plans.some((p) => p.id === id)))
  useEffect(() => {
    onThaw(new Map((JSON.parse(key) as [string, [string, string[]][]][]).flatMap(([, entries]) => entries)))
  }, [key])
  return (
    <>
      {plans.filter((p) => p.id).map((p) => (
        <PlanFeed key={p.id} plan={p} household={household} onChange={onChange} onThaw={(entries) => setThaw((t) => ({ ...t, [p.id!]: entries }))} />
      ))}
    </>
  )
}

function PlanFeed({ plan, household, onChange, onThaw }: { plan: Plan; household: Household; onChange: () => void; onThaw: (thaw: [string, string[]][]) => void }) {
  const grocery = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  usePlanFeed(plan, grocery.items, grocery.dishOf, grocery.frozen, grocery.freezer, grocery.loaded, false, onChange)
  const thawKey = JSON.stringify([...grocery.thaw].sort(([a], [b]) => a.localeCompare(b)))
  useEffect(() => {
    onThaw(JSON.parse(thawKey))
  }, [thawKey])
  return null
}
