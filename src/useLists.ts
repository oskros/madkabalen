import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import { placeOf, readTyped, type Learned, type Past } from './addSearch'
import { getShopCatalog } from './catalog'
import type { Plan } from './api'
import { havePatches, keepApartPatches, mergePatches, newList, planLines, reconcile, releasePending, splitPatches, type GroupBy, type ListItem, type ListKind, type Patch, type PlanLine, type Row, type ShoppingList } from './shoppingLists'
import type { Item } from './grocery'
import { applyBroadcast, applyChange, arrivalOf, asksReload, applyOp, cacheable, EMPTY_DATA, isDuplicate, isNetworkError, readJson, readQueue, store, withQueue, type Data, type Op } from './listSync'
import { supabase } from './supabase'
import { DbError, userMessage } from './errors'
import { itemName } from './text'
import { editPatches, renamePatch, restorePatch, type ItemDraft } from './rename'
import { isReady } from './plans'
import { dinnerDates } from './planFeed'
import { today as todayIn } from './dates'
import { LATE_MS, retryDelay, syncState } from './syncStatus'
import type { ListUndoOp } from './chatUndo'

type Result = { data: unknown; error: { message: string; code?: string } | null }
type Suggestion = { name: string; key: string; category: string }

const LIST_COLS = 'id, name, kind, group_by, position, is_default, private, created_by, deleted_at'

async function send(op: Op): Promise<Result> {
  const t = supabase.from(op.table)
  if (op.type === 'insert') return t.insert(op.row).select().maybeSingle()
  if (op.type === 'update') return t.update(op.patch).eq('id', op.id).select().maybeSingle()
  if (op.type === 'delete') return t.delete().eq('id', op.id)
  return supabase.rpc(op.fn, op.args)
}

const now = () => new Date().toISOString()
const STALL_MS = 20000
const ARRIVAL_MS = 2600

function useLate(on: boolean, ms: number) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!on) {
      setLate(false)
      return
    }
    const t = window.setTimeout(() => setLate(true), ms)
    return () => clearTimeout(t)
  }, [on, ms])
  return on && late
}

export function useLists(householdId: string, userId: string) {
  const cacheKey = `madplan-lists:${householdId}`
  const queueKey = `madplan-list-queue:${householdId}`
  const memberNamesKey = `madplan-people:${householdId}`
  const [server, setServer] = useState<Data>(() => readJson(localStorage, cacheKey, EMPTY_DATA))
  const [queue, setQueueState] = useState<Op[]>(() => readQueue(localStorage, queueKey))
  const queueRef = useRef(queue)
  const [online, setOnline] = useState(navigator.onLine)
  const [loaded, setLoaded] = useState(server.lists.length > 0)
  const [error, setError] = useState<string | null>(null)
  const [memberNames, setMemberNames] = useState<{ me: string | null; names: Record<string, string> }>(() => readJson(localStorage, memberNamesKey, { me: null, names: {} }))
  const meRef = useRef(memberNames.me)
  meRef.current = memberNames.me
  const [arrived, setArrived] = useState<Record<string, string>>({})
  const [past, setPast] = useState<Past[]>([])
  const learnedKey = `madplan-household:${householdId}:learned`
  const [learned, setLearned] = useState<Learned>(() => readJson(localStorage, learnedKey, { household: {}, mine: {} }))
  useEffect(() => {
    store(learnedKey, learned)
  }, [learnedKey, learned])
  const history = useMemo(() => {
    const seen = new Set<string>()
    return past.filter((s) => !seen.has(s.key) && seen.add(s.key)) as Suggestion[]
  }, [past])
  const flushing = useRef(false)
  const [subscribed, setSubscribed] = useState(false)
  const subscribedRef = useRef(false)
  const [channelGen, setChannelGen] = useState(0)
  const missed = useRef(false)
  const attempts = useRef(0)

  const setQueue = useCallback((fn: (q: Op[]) => Op[]) => {
    queueRef.current = fn(queueRef.current)
    store(queueKey, queueRef.current)
    setQueueState(queueRef.current)
  }, [queueKey])

  useEffect(() => {
    store(cacheKey, cacheable(server))
  }, [cacheKey, server])

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const { error: e } = await supabase.rpc('ensure_default_list')
      if (e) throw new DbError(e.message, e.code)
      const lists = await supabase.from('shopping_lists').select(LIST_COLS).is('deleted_at', null).order('position')
      if (lists.error) throw new DbError(lists.error.message, lists.error.code)
      const ids = (lists.data as ShoppingList[]).map((l) => l.id)
      const items = await supabase.from('list_items').select('*').in('list_id', ids).is('cleared_at', null)
      if (items.error) throw new DbError(items.error.message, items.error.code)
      setServer({ lists: lists.data as ShoppingList[], items: items.data as ListItem[] })
      setLoaded(true)
      setError(null)
      setOnline(true)
      return true
    } catch (e) {
      if (!isNetworkError(String(e), navigator.onLine)) setError(userMessage(e))
      return false
    }
  }, [])

  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      while (queueRef.current.length > 0) {
        const op = queueRef.current[0]
        const res = await send(op)
        if (res.error && isNetworkError(res.error.message, navigator.onLine)) {
          setOnline(false)
          return
        }
        setQueue((q) => q.filter((o) => o !== op))
        if (res.error && !isDuplicate(res.error.code)) {
          console.error(res.error)
          setError('En ændring kunne ikke gemmes.')
          load()
          continue
        }
        setOnline(true)
        const row = res.data as Record<string, unknown> | null
        setServer((d) => (op.type !== 'delete' && op.type !== 'rpc' && row?.id ? applyChange(d, op.table, 'UPDATE', row, null) : applyOp(d, op)))
      }
    } finally {
      flushing.current = false
    }
  }, [load, setQueue])

  const run = useCallback((ops: Op[]) => {
    if (ops.length === 0) return
    setQueue((q) => [...q, ...ops])
    flush()
  }, [flush, setQueue])

  useEffect(() => {
    load().then(flush)
    supabase.auth.getSession().then(({ data }) => {
      const me = data.session?.user.id ?? null
      api.householdMembers().then((m) => {
        const next = { me, names: Object.fromEntries(m.map((x) => [x.user_id, x.name])) }
        store(memberNamesKey, next)
        setMemberNames(next)
      }).catch(() => setMemberNames((p) => ({ ...p, me })))
    })
    supabase.from('list_items').select('id, list_id, name, key, category, qty, unit, family, plan_id, created_at, checked_at')
      .order('created_at', { ascending: false }).limit(3000).then(({ data }) => setPast((data ?? []) as Past[]))
    const pairs = (rows: unknown) => Object.fromEntries(((rows ?? []) as { key: string; category: string }[]).map((r) => [r.key, r.category]))
    Promise.all([supabase.from('household_item_categories').select('key, category'), supabase.from('user_item_categories').select('key, category')])
      .then(([h, u]) => !h.error && !u.error && setLearned({ household: pairs(h.data), mine: pairs(u.data) }))
    const back = () => {
      setOnline(true)
      flush().then(load)
    }
    const gone = () => setOnline(false)
    const seen = () => document.visibilityState === 'visible' && load()
    window.addEventListener('online', back)
    window.addEventListener('offline', gone)
    document.addEventListener('visibilitychange', seen)
    const retry = setInterval(() => queueRef.current.length > 0 && flush(), 15000)
    return () => {
      window.removeEventListener('online', back)
      window.removeEventListener('offline', gone)
      document.removeEventListener('visibilitychange', seen)
      clearInterval(retry)
    }
  }, [load, flush, memberNamesKey])

  useEffect(() => {
    let live = true
    let timer: number | undefined
    const renew = (ms: number) => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        attempts.current++
        setChannelGen((g) => g + 1)
      }, ms)
    }
    const mark = (on: boolean) => {
      subscribedRef.current = on
      setSubscribed(on)
    }
    mark(false)
    const channel = supabase
      .channel(`user:${userId}:lists`, { config: { private: true } })
      .on('broadcast', { event: 'change' }, ({ payload }) => {
        if (asksReload(payload)) return load()
        setServer((d) => applyBroadcast(d, payload))
        const arrival = arrivalOf(payload, meRef.current)
        if (!arrival) return
        setArrived((a) => ({ ...a, [arrival.id]: arrival.by }))
        window.setTimeout(() => setArrived(({ [arrival.id]: _, ...rest }) => rest), ARRIVAL_MS)
      })
    supabase.realtime.setAuth().catch(() => {}).then(() => live && channel.subscribe((status) => {
      if (!live) return
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        attempts.current = 0
        mark(true)
        if (missed.current) {
          missed.current = false
          load()
        }
        return
      }
      missed.current = true
      mark(false)
      renew(status === 'CLOSED' ? retryDelay(attempts.current) : STALL_MS)
    }))
    return () => {
      live = false
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [userId, load, channelGen])

  const refresh = useCallback(async () => {
    setOnline(navigator.onLine)
    if (!subscribedRef.current) {
      missed.current = true
      setChannelGen((g) => g + 1)
    }
    await flush()
    return load()
  }, [flush, load])

  const data = useMemo(() => withQueue(server, queue), [server, queue])
  const lists = useMemo(() => data.lists.filter((l) => !l.deleted_at).sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.position - b.position), [data.lists])


  const patchParts = (parts: ListItem[], patch: Partial<ListItem>): Op[] =>
    parts.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch }))

  const actions = {
    add(listId: string, text: string, picked?: Suggestion, amounts = true): string | null {
      const shop = getShopCatalog()
      const parsed = readTyped(text, shop, amounts)
      if (!parsed.name) return null
      const name = itemName(picked ? picked.name : parsed.name)
      const isPrivate = data.lists.find((l) => l.id === listId)?.private ?? false
      const { key, category } = placeOf(name, picked, shop, learned, isPrivate, history)
      const row: ListItem = {
        id: crypto.randomUUID(), list_id: listId, name, qty: parsed.qty, unit: parsed.unit, amount_text: null, note: null,
        key, category, position: Date.now() / 1000,
        checked_at: null, checked_by: null, added_by: memberNames.me, created_at: now(), plan_id: null, plan_date: null,
        recipe_id: null, cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false,
      }
      run([{ type: 'insert', table: 'list_items', id: row.id, row }])
      return row.id
    },
    toggle(row: Row) {
      run(patchParts(row.parts, row.checked ? { checked_at: null, checked_by: null } : { checked_at: now(), checked_by: memberNames.me }))
    },
    uncheck(parts: ListItem[]) {
      run(patchParts(parts, { checked_at: null, checked_by: null }))
    },
    clear(parts: ListItem[]) {
      run(patchParts(parts, { cleared_at: now() }))
    },
    restore(parts: ListItem[]) {
      run(patchParts(parts, { cleared_at: null }))
    },
    edit(row: Row, draft: ItemDraft, before: ItemDraft): { id: string; patch: Partial<ListItem> }[] {
      const isPrivate = data.lists.find((l) => l.id === row.parts[0]?.list_id)?.private ?? false
      const renamed = renamePatch(row, draft.name, getShopCatalog(), learned, isPrivate, history)
      const patches = editPatches(row, draft, before, renamed)
      run(patches.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
      return patches
    },
    unedit(parts: ListItem[]) {
      run(parts.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: restorePatch(p) })))
    },
    remove(row: Row) {
      run(row.parts.map((p) => ({ type: 'delete', table: 'list_items', id: p.id })))
    },
    setCategory(row: Row, category: string) {
      const scope = data.lists.find((l) => l.id === row.parts[0]?.list_id)?.private ? 'mine' : 'household'
      const keys = row.parts.map((p) => p.key).filter(Boolean)
      setLearned((l) => ({ ...l, [scope]: { ...l[scope], ...Object.fromEntries(keys.map((k) => [k, category])) } }))
      run(row.parts.map((p) => ({ type: 'rpc', table: 'list_items', id: p.id, fn: 'set_item_category', args: { p_item: p.id, p_category: category }, patch: { category } })))
    },
    setHave(parts: ListItem[], have: boolean) {
      if (parts.length) run(patchParts(parts, { have_at: have ? now() : null, have_qty: null }))
    },
    setHaveAmount(row: Row, have: number): Patch[] {
      const patches = havePatches(row, have, now())
      run(patches.map((p): Op => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
      return patches
    },
    toggleHave(row: Row) {
      const have = row.parts.every((p) => p.have_at !== null)
      run(patchParts(row.parts, { have_at: have ? null : now(), have_qty: null }))
    },
    merge(rows: Row[], target: Row): Patch[] {
      const patches = mergePatches(rows, target)
      run(patches.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
      return patches
    },
    split(rows: Row[]) {
      run(splitPatches(rows).map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
    },
    keepApart(rows: Row[]): Patch[] {
      const patches = keepApartPatches(rows)
      run(patches.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
      return patches
    },
    patch(patches: Patch[]) {
      run(patches.map((p) => ({ type: 'update', table: 'list_items', id: p.id, patch: p.patch })))
    },
    acceptPending(items: ListItem[], all: boolean) {
      run(patchParts(items.filter((i) => i.pending), all ? { pending: false, have_at: null, have_qty: null } : { pending: false }))
    },
    createList(name: string, kind: ListKind, groupBy: GroupBy, isPrivate = true): string {
      const row = newList(name, kind, groupBy, isPrivate, memberNames.me, crypto.randomUUID(), Date.now())
      run([{ type: 'insert', table: 'shopping_lists', id: row.id, row }])
      return row.id
    },
    updateList(id: string, patch: Partial<Pick<ShoppingList, 'name' | 'kind' | 'group_by' | 'private'>>) {
      run([{ type: 'update', table: 'shopping_lists', id, patch }])
    },
    deleteList(id: string) {
      run([{ type: 'update', table: 'shopping_lists', id, patch: { deleted_at: now() } }])
    },
    insert(rows: ListItem[]) {
      run(rows.map((row): Op => ({ type: 'insert', table: 'list_items', id: row.id, row })))
    },
    drop(ids: string[]) {
      run(ids.map((id): Op => ({ type: 'delete', table: 'list_items', id })))
    },
    undoChat(ops: ListUndoOp[]) {
      run(ops.map((o): Op => (o.patch
        ? { type: 'update', table: 'list_items', id: o.id, patch: o.patch.checked_at ? { ...o.patch, checked_by: memberNames.me } : o.patch }
        : { type: 'delete', table: 'list_items', id: o.id })))
    },
  }

  const who = (userId: string | null) => (userId && userId === memberNames.me ? 'dig' : (userId && memberNames.names[userId]) || 'en anden')
  const savingLate = useLate(queue.length > 0, LATE_MS)
  const reconnectingLate = useLate(loaded && !subscribed, LATE_MS)
  const sync = syncState({ online, savingLate, reconnectingLate })

  return { householdId, lists, items: data.items, me: memberNames.me, names: memberNames.names, arrived, loaded, error, sync, unsent: queue.length, history, past, who, actions, reload: load, refresh }
}

export type ListsState = ReturnType<typeof useLists>

/** What the sheets of the plan's recipes put on the plan's list, for the plan to take over. */
async function addedFromSheets(recipes: string[]): Promise<ListItem[]> {
  if (!recipes.length) return []
  const res = await supabase.from('list_items').select('*').is('plan_id', null).is('menu_id', null).in('recipe_id', recipes).is('cleared_at', null)
  if (res.error) throw new Error(res.error.message)
  const added = res.data as ListItem[]
  if (!added.length) return []
  const list = await supabase.rpc('ensure_default_list')
  if (list.error) throw new Error(list.error.message)
  return added.filter((i) => i.list_id === list.data)
}

async function feed(planId: string, wanted: PlanLine[] | null, staples: Set<string>, recipes: string[]): Promise<boolean> {
  const res = await supabase.from('list_items').select('*').eq('plan_id', planId)
  if (res.error) throw new Error(res.error.message)
  const existing = res.data as ListItem[]
  if (!wanted) {
    const { remove, keep } = releasePending(planId, existing)
    if (remove.length) await supabase.from('list_items').delete().in('id', remove)
    if (keep.length) await supabase.from('list_items').update({ pending: false }).in('id', keep)
    return remove.length + keep.length > 0
  }
  const r = reconcile(planId, wanted, existing, staples, await addedFromSheets(recipes))
  if (r.remove.length) await supabase.from('list_items').delete().in('id', r.remove)
  for (const u of r.update) await supabase.from('list_items').update(u.patch).eq('id', u.id)
  if (r.insert.length > 0) {
    const list = await supabase.rpc('ensure_default_list')
    if (list.error) throw new Error(list.error.message)
    const rows = r.insert.map(({ have, ...l }) => ({ ...l, list_id: list.data as string, pending: true, have_at: have ? now() : null }))
    const all = await supabase.from('list_items').insert(rows)
    if (all.error && isDuplicate(all.error.code)) {
      for (const row of rows) await supabase.from('list_items').insert(row)
    } else if (all.error) throw new Error(all.error.message)
  }
  return r.insert.length + r.update.length + r.remove.length > 0
}

const feeding = new Map<string, Promise<unknown>>()

function feedInTurn(planId: string, wanted: PlanLine[] | null, staples: Set<string>, recipes: string[]): Promise<boolean> {
  const next = (feeding.get(planId) ?? Promise.resolve()).catch(() => {}).then(() => feed(planId, wanted, staples, recipes))
  feeding.set(planId, next)
  return next
}

type FeedSource = { items: Item[]; dishOf: Map<number, string>; frozen: Set<string>; loaded: boolean }

export function usePlanFeed(plan: Plan, { items, dishOf, frozen, loaded }: FeedSource, onChange: () => void) {
  const planId = plan.id ?? null
  const ready = isReady(plan)
  const dinners = plan.dinners
  const dateOf = useMemo(() => dinnerDates(dinners), [dinners])
  const today = todayIn()
  const wanted = useMemo(() => (planId && ready && loaded ? planLines(planId, items, dishOf, dateOf, today, frozen) : null), [planId, ready, loaded, items, dishOf, dateOf, today, frozen])
  const staples = useMemo(() => new Set(items.filter((i) => i.facts?.staple).map((i) => i.key)), [items])
  const recipes = useMemo(() => [...new Set(dinners.flatMap((d) => [d.main?.id, d.side?.id]).filter((id): id is string => Boolean(id)))], [dinners])
  const signature = JSON.stringify(wanted)
  const changed = useRef(onChange)
  changed.current = onChange
  useEffect(() => {
    if (!planId || (ready && !wanted)) return
    feedInTurn(planId, wanted, staples, recipes).then((c) => c && changed.current()).catch((e) => console.error(e))
  }, [planId, ready, signature])
}
