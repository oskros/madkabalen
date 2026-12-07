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
import { Week } from './Week'
import { isoWeek, type SavedWeek } from './week'
import { parseHash, storedWeek, weekKey, type Route } from './route'
import { Lists } from './Lists'
import { TabBar } from './TabBar'
import { useLists, usePlanFeed } from './useLists'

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
  const { tab, list: openList } = useRoute()
  const [week, setWeekState] = useState(() => storedWeek(sessionStorage.getItem(weekKey), localStorage.getItem(weekKey), isoWeek()))
  const setWeek = (w: string) => {
    sessionStorage.setItem(weekKey, w)
    localStorage.setItem(weekKey, w)
    setWeekState(w)
  }
  const state = usePlan(household.id, week, household.avoid, weightsKey(household.source_weights))
  const grocery = useGrocery(state.plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  const lists = useLists(household.id)
  usePlanFeed(state.plan, grocery.items, grocery.dishOf, grocery.frozen, grocery.loaded, week < isoWeek(), lists.reload)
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
      {tab === 'uge' && <Week state={state} week={week} setWeek={setWeek} household={household} saved={saved} thaw={grocery.thaw} onRated={reloadReviews} />}
      {tab === 'lister' && <Lists state={lists} open={openList} />}
      {tab === 'opskrifter' && <Explore household={household} />}
      {tab === 'indstillinger' && <Household household={household} onChange={reload} onNews={openNews} />}
      <TabBar current={tab} />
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
        <ReviewSheet week={reviewing} onClose={() => {
          setReviewing(null)
          reloadReviews()
          if (reviewing === week) state.reload()
        }} />
      )}
    </main>
  )
}
