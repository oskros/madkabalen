import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H } from './api'
import { Explore } from './Explore'
import { useGrocery } from './Grocery'
import { Household } from './Household'
import { Login, Onboarding, pendingJoinCode } from './Start'
import { supabase } from './supabase'
import { usePlan } from './usePlan'
import { weightsKey } from './sources'
import { BellButton, isOpen, NotificationsSheet, ReviewSheet, useReviews } from './Notifications'
import { NewsSheet, useNews } from './News'
import { Week, type SavedWeek } from './Week'
import { isoWeek } from './week'
import { parseHash, storedView, storedWeek, weekKey, type Tab, type WeekView } from './route'

const viewKey = 'week-view'

function applyHash(): Tab {
  const r = parseHash(location.hash)
  if (r.view) localStorage.setItem(viewKey, r.view)
  if (r.replace) history.replaceState(null, '', r.replace)
  return r.tab
}

function useRoute() {
  const [tab, setTab] = useState<Tab>(applyHash)
  const [view, setViewState] = useState<WeekView>(() => storedView(localStorage.getItem(viewKey)))
  useEffect(() => {
    const on = () => {
      setTab(applyHash())
      setViewState(storedView(localStorage.getItem(viewKey)))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const setView = useCallback((v: WeekView) => {
    localStorage.setItem(viewKey, v)
    setViewState(v)
  }, [])
  return { tab, view, setView }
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
      <p className="brand-sub">Du er allerede med i {household.name}. Vil du skifte, så forlad familien under Indstillinger først.</p>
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
  const { tab, view, setView } = useRoute()
  const [week, setWeekState] = useState(() => storedWeek(sessionStorage.getItem(weekKey), isoWeek()))
  const setWeek = (w: string) => {
    sessionStorage.setItem(weekKey, w)
    setWeekState(w)
  }
  const state = usePlan(household.id, week, household.avoid, weightsKey(household.source_weights))
  const grocery = useGrocery(state.plan, household.servings, household.adults + household.child_ages.length)
  const [saved, setSaved] = useState<SavedWeek[]>([])
  const planKey = `${state.plan?.id}/${state.plan?.status}`
  useEffect(() => {
    api.savedWeeks().then(setSaved).catch(() => {})
  }, [planKey])
  const { reviews, reload: reloadReviews, dismiss } = useReviews(household, saved)
  const [showNotifs, setShowNotifs] = useState(false)
  const news = useNews()
  const [showNews, setShowNews] = useState(false)
  const openNews = () => {
    setShowNotifs(false)
    setShowNews(true)
    news.markSeen()
  }
  const [reviewing, setReviewing] = useState<string | null>(null)
  return (
    <main className="app wide">
      {tab === 'uge' && <Week state={state} week={week} setWeek={setWeek} household={household} saved={saved} onRated={reloadReviews} view={view} setView={setView} grocery={grocery} />}
      {tab === 'opskrifter' && <Explore household={household} />}
      {tab === 'indstillinger' && <Household household={household} onChange={reload} onNews={openNews} />}
      <BellButton count={reviews.filter(isOpen).length + (news.fresh ? 1 : 0)} onClick={() => setShowNotifs(true)} />
      {showNotifs && (
        <NotificationsSheet
          reviews={reviews}
          news={news.fresh}
          onNews={openNews}
          onReview={(w) => {
            setShowNotifs(false)
            setReviewing(w)
          }}
          onDismiss={dismiss}
          onClose={() => setShowNotifs(false)}
        />
      )}
      {showNews && <NewsSheet onClose={() => setShowNews(false)} />}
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
