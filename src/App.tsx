import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H } from './api'
import { Grocery } from './Grocery'
import { Household } from './Household'
import { Login, Onboarding, pendingJoinCode } from './Start'
import { supabase } from './supabase'
import { usePlan } from './usePlan'
import { Week } from './Week'
import { isoWeek } from './week'

type Tab = 'uge' | 'indkob' | 'husstand'

function useTab(): Tab {
  const read = () => (['uge', 'indkob', 'husstand'].includes(location.hash.slice(1)) ? (location.hash.slice(1) as Tab) : 'uge')
  const [tab, setTab] = useState<Tab>(read)
  useEffect(() => {
    const on = () => {
      setTab(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return tab
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return null
  if (!session) return <Login />
  return <SignedIn key={session.user.id} />
}

function SignedIn() {
  const [household, setHousehold] = useState<H | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    api.myHousehold().then(setHousehold).catch((e) => setError(e.message))
  }, [])
  useEffect(load, [load])

  if (error) return <main className="app center"><p className="error">{error}</p></main>
  if (household === undefined) return null
  if (!household || pendingJoinCode()) return <Onboarding onDone={load} />
  return <Planner household={household} reload={load} />
}

function Planner({ household, reload }: { household: H; reload: () => void }) {
  const tab = useTab()
  const [week, setWeek] = useState(isoWeek())
  const state = usePlan(household.id, week)
  return (
    <main className="app">
      {tab === 'uge' && <Week state={state} week={week} setWeek={setWeek} household={household} />}
      {tab === 'indkob' && <Grocery plan={state.plan} household={household} />}
      {tab === 'husstand' && <Household household={household} onChange={reload} />}
    </main>
  )
}
