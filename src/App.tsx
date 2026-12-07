import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H } from './api'
import { Explore } from './Explore'
import { Household } from './Household'
import { Login, Onboarding, pendingJoinCode } from './Start'
import { supabase } from './supabase'
import { usePlans } from './usePlan'
import { weightsKey } from './sources'
import { BellButton, NotificationsSheet } from './Notifications'
import { NewsSheet, useNews } from './News'
import { Madplan, type DinnerRequest } from './Madplan'
import { ratingTab } from './ratingPrompt'
import { useRatingPrompts } from './useRatingPrompts'
import type { Slot } from './types'
import { PlanFeeds } from './PlanFeeds'
import { isOpenPlan } from './plans'
import { dayNo, today as todayIn } from './dates'
import { parseHash, type Route } from './route'
import { Lists } from './Lists'
import { TabBar } from './TabBar'
import { useLists } from './useLists'

function applyHash(): Route {
  const r = parseHash(location.hash)
  if (r.replace) history.replaceState(null, '', r.replace)
  return r
}

function useRoute() {
  const [route, setRoute] = useState<Route>(applyHash)
  useEffect(() => {
    const on = () => {
      setRoute(applyHash())
      window.scrollTo(0, 0)
      document.body.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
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

  if (error) return <main className="app center"><p className="error">Kunne ikke hente familien. Prøv igen.</p></main>
  if (household === undefined) return null
  if (!household) return <Onboarding onDone={load} />
  if (pendingJoinCode()) return <AlreadyMember household={household} onDone={load} />
  return <Planner household={household} reload={load} />
}

function AlreadyMember({ household, onDone }: { household: H; onDone: () => void }) {
  return (
    <main className="app center">
      <h1 className="brand">Madplan</h1>
      <p className="brand-sub">Du er allerede med i {household.name}. Forlad den under Indstillinger for at skifte.</p>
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
  const route = useRoute()
  const { tab, list: openList } = route
  const state = usePlans(household.id, household.avoid, weightsKey(household.source_weights))
  const lists = useLists(household.id)
  const today = todayIn()
  const [thaw, setThaw] = useState<Set<string>>(new Set())
  const [showNotifs, setShowNotifs] = useState(false)
  const news = useNews()
  const [showNews, setShowNews] = useState(false)
  const openNews = () => {
    setShowNotifs(false)
    setShowNews(true)
    news.markSeen()
  }
  const ratings = useRatingPrompts(household.dinner_time, state.plans)
  const [openDinner, setOpenDinner] = useState<DinnerRequest | null>(null)
  useEffect(() => {
    if (route.date) setOpenDinner({ day: dayNo(route.date), tab: 'main' })
  }, [route])
  const openRating = (slot: Slot) => {
    setShowNotifs(false)
    setOpenDinner({ day: slot.day, tab: ratingTab(slot) })
    if (tab !== 'madplan') location.hash = '#madplan'
  }
  return (
    <main className="app wide">
      <PlanFeeds plans={state.plans.filter((p) => isOpenPlan(p, today))} household={household} onChange={lists.reload} onThaw={setThaw} />
      {tab === 'madplan' && <Madplan state={state} household={household} thaw={thaw} openDinner={openDinner} onOpened={() => setOpenDinner(null)} />}
      {tab === 'lister' && <Lists state={lists} open={openList} />}
      {tab === 'opskrifter' && <Explore household={household} />}
      {tab === 'indstillinger' && <Household household={household} onChange={reload} onNews={openNews} />}
      <TabBar current={tab} />
      <BellButton count={(news.fresh ? 1 : 0) + ratings.pending.length} onClick={() => setShowNotifs(true)} />
      {showNotifs && (
        <NotificationsSheet
          news={news.fresh}
          ratings={ratings.pending}
          today={ratings.today}
          onNews={openNews}
          onRate={openRating}
          onSkip={ratings.skip}
          onClose={() => setShowNotifs(false)}
        />
      )}
      {showNews && <NewsSheet onClose={() => setShowNews(false)} />}
    </main>
  )
}
