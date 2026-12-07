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
import { BellButton, NotificationsSheet, newsKey } from './Notifications'
import { NewsSheet, useNews } from './News'
import { Madplan, type DinnerRequest } from './Madplan'
import { useRatingPrompts } from './useRatingPrompts'
import { needsRating } from './ratingPrompt'
import { RateSheet } from './RateSheet'
import { DraftScope } from './Reviews'
import type { Slot } from './types'
import { PlanFeeds } from './PlanFeeds'
import { isOpenPlan } from './plans'
import { dayNo, today as todayIn } from './dates'
import { parseHash, rememberPage, type Route } from './route'
import { Lists } from './Lists'
import { TabBar } from './TabBar'
import { useLists } from './useLists'

function applyHash(): Route {
  const r = parseHash(location.hash)
  if (r.replace) history.replaceState(null, '', r.replace)
  rememberPage(r.tab, r.replace ?? (location.hash || `#${r.tab}`))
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
  return <SignedIn key={session.user.id} userId={session.user.id} />
}

function SignedIn({ userId }: { userId: string }) {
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
  return <Planner household={household} userId={userId} reload={load} />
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

function Planner({ household, userId, reload }: { household: H; userId: string; reload: () => void }) {
  const draftScope = `${household.id}:${userId}`
  const route = useRoute()
  const { tab, list: openList, plan: openPlan } = route
  const state = usePlans(household.id, [household.diet, ...household.avoid_groups, ...household.avoid], weightsKey(household.source_weights))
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
  const [rating, setRating] = useState<Slot | null>(null)
  const openRating = ({ slot }: { slot: Slot }) => {
    setShowNotifs(false)
    setRating(slot)
  }
  const openRecipe = (slot: Slot, side?: boolean) => {
    setOpenDinner({ day: slot.day, tab: side && slot.side ? 'side' : 'main' })
    if (tab !== 'madplan') location.hash = '#madplan'
  }
  const unreadDates = ratings.entries.filter((e) => e.unread).map((e) => e.slot.date)
  const unreadNews = news.notice?.unread ?? false
  const [unreadAtOpen, setUnreadAtOpen] = useState<Set<string>>(new Set())
  const openNotifs = () => {
    setUnreadAtOpen(new Set([...unreadDates, ...(unreadNews ? [newsKey] : [])]))
    if (unreadNews) news.markSeen()
    ratings.markSeen(unreadDates)
    setShowNotifs(true)
  }
  const dinnerOpened = () => {
    setOpenDinner(null)
    setRating(null)
  }
  return (
    <DraftScope.Provider value={draftScope}>
    <main className="app wide">
      <PlanFeeds plans={state.plans.filter((p) => isOpenPlan(p, today))} household={household} onChange={lists.reload} onThaw={setThaw} />
      {tab === 'madplan' && <Madplan state={state} household={household} open={openPlan} pending={ratings.entries.map((e) => e.slot).filter(needsRating)} thaw={thaw} openDinner={openDinner} onOpened={dinnerOpened} />}
      {tab === 'lister' && <Lists state={lists} open={openList} />}
      {tab === 'opskrifter' && <Explore household={household} />}
      {tab === 'indstillinger' && <Household household={household} onChange={reload} onNews={openNews} />}
      <TabBar current={tab} />
      <BellButton count={(unreadNews ? 1 : 0) + unreadDates.length} onClick={openNotifs} />
      {showNotifs && (
        <NotificationsSheet
          news={news.notice?.release ?? null}
          ratings={ratings.entries}
          unread={unreadAtOpen}
          today={ratings.today}
          onNews={openNews}
          onRate={openRating}
          onDismissNews={news.dismiss}
          onDismiss={ratings.dismiss}
          onClose={() => setShowNotifs(false)}
        />
      )}
      {rating && (
        <RateSheet
          slot={rating}
          onClose={() => setRating(null)}
          onSkip={() => {
            ratings.dismiss([rating.date])
            setRating(null)
          }}
          onRecipe={(side) => openRecipe(rating, side)}
        />
      )}
      {showNews && <NewsSheet onClose={() => setShowNews(false)} />}
    </main>
    </DraftScope.Provider>
  )
}
