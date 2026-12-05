import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H } from './api'
import { Explore } from './Explore'
import { Grocery } from './Grocery'
import { Household } from './Household'
import { Login, Onboarding, pendingJoinCode } from './Start'
import { supabase } from './supabase'
import { usePlan } from './usePlan'
import { BellButton, isOpen, NotificationsSheet, ReviewSheet, useReviews } from './Notifications'
import { Week, type SavedWeek } from './Week'
import { isoWeek } from './week'

type Tab = 'uge' | 'opskrifter' | 'indkob' | 'familie'

function useTab(): Tab {
  const read = () => (['uge', 'opskrifter', 'indkob', 'familie'].includes(location.hash.slice(1)) ? (location.hash.slice(1) as Tab) : 'uge')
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
    api.myHousehold().then(setHousehold).catch((e) => {
      console.error(e)
      setError(String(e))
    })
  }, [])
  useEffect(load, [load])

  if (error) return <main className="app center"><p className="error">Kunne ikke hente din familie. Tjek forbindelsen og prøv igen.</p></main>
  if (household === undefined) return null
  if (!household) return <Onboarding onDone={load} />
  if (pendingJoinCode()) return <AlreadyMember household={household} onDone={load} />
  return <Planner household={household} reload={load} />
}

function AlreadyMember({ household, onDone }: { household: H; onDone: () => void }) {
  return (
    <main className="app center">
      <h1 className="brand">Madplan</h1>
      <p className="brand-sub">Du er allerede med i {household.name}. Vil du skifte, så forlad familien under Familie først.</p>
      <button
        className="btn primary"
        style={{ marginTop: 16 }}
        onClick={() => {
          history.replaceState(null, '', location.pathname)
          onDone()
        }}
      >
        Fortsæt
      </button>
    </main>
  )
}

function Planner({ household, reload }: { household: H; reload: () => void }) {
  const tab = useTab()
  const [week, setWeek] = useState(isoWeek())
  const state = usePlan(household.id, week)
  const [saved, setSaved] = useState<SavedWeek[]>([])
  const planKey = `${state.plan?.id}/${state.plan?.status}`
  useEffect(() => {
    api.savedWeeks().then(setSaved).catch(() => {})
  }, [planKey])
  const { reviews, reload: reloadReviews, dismiss } = useReviews(household, saved)
  const [showNotifs, setShowNotifs] = useState(false)
  const [reviewing, setReviewing] = useState<string | null>(null)
  return (
    <main className={`app${tab !== 'familie' ? ' wide' : ''}`}>
      {tab === 'uge' && <Week state={state} week={week} setWeek={setWeek} household={household} saved={saved} onRated={reloadReviews} />}
      {tab === 'opskrifter' && <Explore household={household} />}
      {tab === 'indkob' && <Grocery plan={state.plan} household={household} week={week} setWeek={setWeek} saved={saved} />}
      {tab === 'familie' && <Household household={household} onChange={reload} />}
      <BellButton count={reviews.filter(isOpen).length} onClick={() => setShowNotifs(true)} />
      {showNotifs && (
        <NotificationsSheet
          reviews={reviews}
          onReview={(w) => {
            setShowNotifs(false)
            setReviewing(w)
          }}
          onDismiss={dismiss}
          onClose={() => setShowNotifs(false)}
        />
      )}
      {reviewing && (
        <ReviewSheet week={reviewing} household={household} onClose={() => {
          setReviewing(null)
          reloadReviews()
          if (reviewing === week) state.reload()
        }} />
      )}
    </main>
  )
}
