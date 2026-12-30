import { Logo } from './Logo'
import type { Session } from '@supabase/supabase-js'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import type { Household } from './api'
import { Explore } from './Explore'
import { SettingsPage } from './SettingsPage'
import { Login, Onboarding } from './Start'
import { clearJoinCode, pendingJoinCode } from './invite'
import { supabase } from './supabase'
import { usePlans } from './usePlans'
import { weightsKey } from './sources'
import { BellButton, NotificationsSheet, NEWS_KEY } from './Notifications'
import { NavMenu, type MenuItem } from './NavMenu'
import { SeasonSheet } from './SeasonPop'
import { Explainer } from './Explainer'
import { FestPage } from './FestMenus'
import { showInExplore } from './exploreLink'
import { createPortal } from 'react-dom'
import { TAB_NAMES } from '../supabase/functions/chat/context'
import { NewsSheet, useNews } from './News'
import { Madplan, type ChatPlanReport, type MarkSous, type ShowDay } from './Madplan'
import { Chat } from './Chat'
import { SousFab } from './SousFab'
import { askClaude, closeSous, useOpenRecipe, useSousOpen } from './chatBus'
import { ListsContext } from './ToList'
import { RecipeSheet } from './RecipeSheet'
import { dayTarget, planHash, type DinnerRequest } from './planView'
import type { Recipe } from './types'
import { useRatingPrompts } from './useRatingPrompts'
import { useHeld } from './useHeld'
import { needsRating } from './ratingPrompt'
import { RateSheet } from './RateSheet'
import { DraftScope } from './Reviews'
import type { Dinner } from './types'
import { freezerHave, type Freezable, type FreezableByPlan } from './haveStages'
import { PlanFeeds, type ThawEntries } from './PlanFeeds'
import { firstDate, isOpenPlan, isReady } from './plans'
import { dayNo, today as todayIn } from './dates'
import { forgetAdminFrom, forgetSettingsFrom, listHash, markAdminFrom, markSettingsFrom, parseHash, PLAN_LIST, rememberPage, settingsHash, settleRecall, type Route } from './route'
import { settingSection } from './settingsSummary'
import { Lists } from './Lists'
import { TabBar } from './TabBar'
import { useLists } from './useLists'
import { useChatOff } from './chatPref'
import { adminKey, cachedOrFetch, householdKey } from './offlineStart'
import { Setup } from './Setup'
import { pendingSetup, type SetupRole } from './onboarding'

const AdminPage = lazy(() => import('./AdminPage').then((m) => ({ default: m.AdminPage })))

function applyHash(): Route {
  const r = parseHash(location.hash)
  if (r.replace) history.replaceState(null, '', r.replace)
  settleRecall(location.hash)
  if (!r.day && r.fest === undefined) rememberPage(r.tab, r.replace ?? (location.hash || `#${r.tab}`))
  return r
}

function useRoute() {
  const [route, setRoute] = useState<Route>(applyHash)
  useEffect(() => {
    const on = () => {
      const r = applyHash()
      setRoute(r)
      if (r.day) return
      window.scrollTo(0, 0)
      document.body.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const replace = useCallback((hash: string) => {
    history.replaceState(history.state, '', hash)
    setRoute(applyHash())
  }, [])
  return { route, replace }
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
  const [household, setHousehold] = useState<Household | null | undefined>(undefined)
  const [setup, setSetup] = useState<SetupRole | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const onboarded = useMemo(() => api.onboardedAt().then((at) => at !== null, () => true), [userId])
  const load = useCallback(() => {
    cachedOrFetch(householdKey(userId), api.myHousehold).then((h) => {
      setHousehold(h)
      setError(null)
    }).catch((e) => {
      console.error(e)
      setError(String(e))
    })
  }, [userId])
  useEffect(() => {
    load()
    window.addEventListener('online', load)
    return () => window.removeEventListener('online', load)
  }, [load])

  useEffect(() => {
    if (!household || setup !== undefined) return
    let live = true
    onboarded
      .then(async (done) => pendingSetup(done, done ? [] : await api.householdMembers()))
      .catch(() => null)
      .then((role) => live && setSetup((s) => (s === undefined ? role : s)))
    return () => {
      live = false
    }
  }, [household, setup, onboarded])

  if (error) return <main className="app center"><p className="error">Kunne ikke hente familien. Prøv igen.</p></main>
  if (household === undefined) return null
  if (!household) {
    return (
      <Onboarding
        onDone={(role) => {
          setSetup(role)
          load()
        }}
      />
    )
  }
  if (setup === undefined) return null
  if (setup) {
    return (
      <Setup
        household={household}
        role={setup}
        onChange={load}
        onDone={async () => {
          await api.markOnboarded().catch(() => {})
          setSetup(null)
        }}
      />
    )
  }
  if (pendingJoinCode()) return <AlreadyMember household={household} onDone={load} />
  return <HouseholdApp household={household} userId={userId} reload={load} />
}

function AlreadyMember({ household, onDone }: { household: Household; onDone: () => void }) {
  return (
    <main className="app center">
      <Logo className="brand-logo" />
      <h1 className="brand">Madkabalen</h1>
      <p className="brand-sub">Du er allerede med i {household.name}. Forlad den under Indstillinger for at skifte.</p>
      <button
        className="btn primary"
        style={{ marginTop: 16 }}
        onClick={() => {
          clearJoinCode()
          history.replaceState(null, '', location.pathname)
          onDone()
        }}
      >
        Fortsæt
      </button>
    </main>
  )
}

function HouseholdApp({ household, userId, reload }: { household: Household; userId: string; reload: () => void }) {
  const chatOff = useChatOff()
  const draftScope = `${household.id}:${userId}`
  const { route, replace: replaceRoute } = useRoute()
  const { tab, list: openList } = route
  const state = usePlans(userId, [...household.avoid_groups, ...household.avoid, ...household.allergies.map((a) => `allergy:${a}`)], weightsKey(household.source_weights), household.avoid_groups)
  const lists = useLists(household.id, userId)
  const today = todayIn()
  const [reviewAsked, setReviewAsked] = useState(false)
  useEffect(() => {
    if (tab !== 'lister') setReviewAsked(false)
    if (tab !== 'indstillinger') forgetSettingsFrom()
  }, [tab])
  useEffect(() => {
    if (!route.admin) forgetAdminFrom()
  }, [route.admin])
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuItem, setMenuItem] = useState<MenuItem | null>(null)
  const [admin, setAdmin] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    cachedOrFetch(adminKey(userId), api.isAdminOrThrow).then((a) => live && setAdmin(a), () => live && setAdmin(false))
    return () => {
      live = false
    }
  }, [userId])
  const fest = route.fest
  const pickMenu = (item: MenuItem) => {
    setMenuOpen(false)
    if (item === 'indstillinger') markSettingsFrom(tab)
    else if (item === 'admin') markAdminFrom(tab)
    else if (item !== 'festmenuer') setMenuItem(item)
  }
  const closeMenuItem = useCallback(() => setMenuItem(null), [])
  const [thawByPlan, setThawByPlan] = useState<Record<string, ThawEntries>>({})
  const openPlans = state.plans.filter((p) => isOpenPlan(p, today))
  const openIds = openPlans.map((p) => p.id).join(',')
  const thaw = useMemo(() => new Map(openPlans.flatMap((p) => (p.id ? thawByPlan[p.id] ?? [] : []))), [thawByPlan, openIds])
  const onThaw = useCallback((planId: string, entries: ThawEntries) => setThawByPlan((t) => ({ ...t, [planId]: entries })), [])
  const [freezable, setFreezable] = useState<FreezableByPlan>({})
  const onFreezable = useCallback((planId: string, items: Freezable[]) => setFreezable((f) => ({ ...f, [planId]: items })), [])
  const changeFreezer = (planId: string, keys: string[]) => {
    const { have, need } = freezerHave(lists.items, planId, state.plans.find((p) => p.id === planId)?.freezer ?? [], keys)
    state.setFreezer(planId, keys)
    lists.actions.setHave(have, true)
    lists.actions.setHave(need, false)
  }
  const [showNotifs, setShowNotifs] = useState(false)
  const news = useNews()
  const [showNews, setShowNews] = useState(false)
  const openNews = () => {
    setShowNotifs(false)
    setShowNews(true)
    news.markSeen()
  }
  const ratings = useRatingPrompts(household.dinner_time, useHeld(state.plans, state.stage !== null))
  const [openDinner, setOpenDinner] = useState<DinnerRequest | null>(null)
  const landing = route.day && state.loaded ? dayTarget(state.plans, route.day) : null
  const openPlan = route.day ? landing?.plan : route.plan
  useEffect(() => {
    if (!landing) return
    setShowNotifs(false)
    setOpenDinner(landing.request)
    replaceRoute(landing.hash)
  }, [route, state.loaded])
  const [rating, setRating] = useState<Dinner | null>(null)
  const openRating = ({ dinner }: { dinner: Dinner }) => {
    setShowNotifs(false)
    setRating(dinner)
  }
  const openRecipe = (dinner: Dinner, side?: boolean) => {
    setOpenDinner({ day: dinner.day, tab: side && dinner.side ? 'side' : 'main' })
    if (tab !== 'madplan') location.hash = '#madplan'
  }
  const unreadDates = ratings.entries.filter((e) => e.unread).map((e) => e.dinner.date)
  const unreadNews = news.notice?.unread ?? false
  const [unreadAtOpen, setUnreadAtOpen] = useState<Set<string>>(new Set())
  const openNotifs = () => {
    setUnreadAtOpen(new Set([...unreadDates, ...(unreadNews ? [NEWS_KEY] : [])]))
    if (unreadNews) news.markSeen()
    ratings.markSeen(unreadDates)
    setShowNotifs(true)
  }
  const dinnerOpened = () => {
    setOpenDinner(null)
    setRating(null)
  }
  const [madplanChat, setMadplanChat] = useState<string | null>(null)
  const showDayRef = useRef<ShowDay | null>(null)
  const markSousRef = useRef<MarkSous | null>(null)
  const sousDay = useRef<number | null>(null)
  const onChatPlan = useCallback<ChatPlanReport>((id, show, mark) => {
    setMadplanChat(id)
    showDayRef.current = show
    markSousRef.current = mark ?? null
  }, [])
  const firstDraft = state.plans.find((p) => p.status === 'draft' && p.id && isOpenPlan(p, today))
  const current = state.plans.find((p) => p.id && isOpenPlan(p, today) && firstDate(p) <= today)
  const chatPlan = madplanChat === 'none' ? undefined : madplanChat ? state.plans.find((p) => p.id === madplanChat) : firstDraft ?? current
  const sheetRecipe = useOpenRecipe()
  const chatList = tab === 'lister' && openList ? lists.lists.find((l) => (openList === PLAN_LIST ? l.is_default : l.id === openList)) : undefined
  const [chatRecipe, setChatRecipe] = useState<Recipe | null>(null)
  const sous = household.llm_enabled && !chatOff
  const openSous = () => {
    setShowNotifs(false)
    setMenuOpen(false)
    askClaude()
  }
  const sousOpen = useSousOpen()
  useEffect(() => {
    if (!sous) closeSous()
  }, [sous])
  useEffect(() => {
    if (sousOpen || sousDay.current === null) return
    const day = sousDay.current
    sousDay.current = null
    showDayRef.current?.(day)
  }, [sousOpen])
  const showSousChange = (day: number) => {
    showDayRef.current?.(day, true)
    sousDay.current = day
  }
  return (
    <DraftScope.Provider value={draftScope}>
    <ListsContext.Provider value={{ state: lists, frozenFish: household.frozen_fish }}>
    <main className="app">
      <TabBar current={fest === undefined ? tab : null} page={fest === undefined ? undefined : 'Festmenuer'} onSous={sous ? openSous : undefined} sousOpen={sousOpen} onMenu={() => setMenuOpen(!menuOpen)} menuOpen={menuOpen} />
      {sous && <SousFab open={sousOpen} onOpen={openSous} />}
      <BellButton count={(unreadNews ? 1 : 0) + unreadDates.length} onClick={openNotifs} />
      <PlanFeeds plans={openPlans} household={household} onChange={lists.reload} onThaw={onThaw} onFreezable={onFreezable} />
      {fest !== undefined && <FestPage household={household} id={fest} admin={admin} onOpenList={async (id) => {
        await lists.reload()
        location.hash = listHash(id)
      }} />}
      {fest === undefined && tab === 'madplan' && <Madplan state={state} household={household} open={openPlan} shopping={lists.items.filter((i) => i.list_id === lists.lists.find((l) => l.is_default)?.id)} unratedDinners={ratings.entries.map((e) => e.dinner).filter(needsRating)} thaw={thaw} onFreezer={changeFreezer} openDinner={openDinner} onOpened={dinnerOpened} onChatPlan={onChatPlan} onReview={() => {
        setReviewAsked(true)
        location.hash = listHash(PLAN_LIST)
      }} />}
      {tab === 'lister' && <Lists state={lists} open={openList} freezer={{ plans: openPlans, freezable, setFreezer: state.setFreezer }} storeOrder={household.store_order} reviewAsked={reviewAsked} onReviewTaken={() => setReviewAsked(false)} festmenus={admin === true} />}
      {tab === 'opskrifter' && <Explore household={household} openRecipe={route.recipe} />}
      {tab === 'indstillinger' && !route.admin && <SettingsPage household={household} section={route.section} onChange={reload} onNews={openNews} newsUnread={unreadNews} />}
      {tab === 'indstillinger' && route.admin && <Suspense fallback={null}><AdminPage /></Suspense>}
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
          dinner={rating}
          onClose={() => setRating(null)}
          onSkip={() => {
            ratings.dismiss([rating.date])
            setRating(null)
          }}
          onRecipe={(side) => openRecipe(rating, side)}
        />
      )}
      {showNews && <NewsSheet onClose={() => setShowNews(false)} />}
      {menuOpen && <NavMenu admin={admin === true} onPick={pickMenu} onClose={() => setMenuOpen(false)} />}
      {menuItem === 'saeson' && createPortal(<SeasonSheet onClose={closeMenuItem} onPick={(name) => {
        setMenuItem(null)
        showInExplore(name)
      }} />, document.body)}
      {menuItem === 'explainer' && createPortal(<Explainer back={TAB_NAMES[tab]} onClose={closeMenuItem} />, document.body)}
      {sous && (
        <Chat
          place={{
            tab,
            listId: chatList?.id ?? null,
            listName: chatList?.name ?? null,
            recipeId: sheetRecipe?.id ?? null,
            recipeName: sheetRecipe?.name ?? null,
            planId: chatPlan?.id ?? null,
            planSaved: chatPlan ? isReady(chatPlan) : false,
          }}
          dinners={chatPlan?.dinners ?? []}
          items={lists.items}
          household={household}
          busy={state.busy}
          onChanged={async (changes) => {
            const made = chatPlan?.id === madplanChat ? changes.filter(api.isPlanChange).filter((c) => !c.proposed && c.date) : []
            markSousRef.current?.(made.flatMap((c) => (c.date && c.from_id ? [{ day: dayNo(c.date), part: c.part, from: c.from_id, to: c.recipe_id }] : [])))
            if (chatPlan?.id) await state.afterChat(chatPlan.id, changes)
            if (made[0]?.date) showSousChange(dayNo(made[0].date))
            if (changes.some((c) => c.kind === 'list')) lists.reload()
            if (changes.some((c) => c.kind === 'setting')) reload()
          }}
          onUndoPlan={(day, part, recipeId) => state.putBack(day, part, recipeId)}
          onAcceptPlan={async (day, part, recipeId, fromId) => {
            const recipe = (await api.recipeCards([recipeId])).get(recipeId)
            if (!recipe) throw new Error('Fandt ikke retten.')
            const here = chatPlan?.id === madplanChat
            if (here && fromId) markSousRef.current?.([{ day, part, from: fromId, to: recipeId }])
            await (part === 'main' ? state.setMain(day, recipe) : state.setSide(day, recipe))
            if (here) showSousChange(day)
          }}
          onUndoList={lists.actions.undoChat}
          onUndoSetting={async (c) => {
            await api.updateHousehold(household.id, { [c.field]: c.from })
            reload()
          }}
          onShowPlan={(planId, day) => {
            if (planId && planId === madplanChat && day !== null) showDayRef.current?.(day)
            else if (planId) location.hash = planHash(planId)
          }}
          onShowList={(id) => {
            location.hash = listHash(id)
          }}
          onShowSettings={(change) => {
            markSettingsFrom(tab)
            location.hash = settingsHash(settingSection(change.field))
          }}
          onOpenRecipe={(card) => {
            api.recipeCards([card.id]).then((m) => setChatRecipe(m.get(card.id) ?? null)).catch(() => {})
          }}
        />
      )}
      {chatRecipe && <RecipeSheet recipe={chatRecipe} household={household} browse onClose={() => setChatRecipe(null)} />}
    </main>
    </ListsContext.Provider>
    </DraftScope.Provider>
  )
}
