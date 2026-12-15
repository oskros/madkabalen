import { noticeReminders, type Notices } from './notices.ts'
import { bundles, dueReminders, merge, type Input, type Reminder } from './reminders.ts'
import { hostOf, isPushService, sendPush, type Vapid } from './webpush.ts'

export type Db = { rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown> }
type Leased = { user_id: string; kind: string; ref: string }

const key = (r: Leased) => `${r.user_id}|${r.kind}|${r.ref}`
const row = ({ user_id, kind, ref, upto }: Reminder) => ({ user_id, kind, ref, upto: upto ?? null })

export const RUN_DEADLINE_MS = 20_000

/** Own-recipe notices are an extra: if they fail, the dinner reminders still go out. */
async function notices(db: Db, now: Date): Promise<Notices> {
  try {
    const n = (await db.rpc('notice_inputs', { p_now: now.toISOString() })) as Notices | null
    return { owner: n?.owner ?? [], family: n?.family ?? [] }
  } catch (e) {
    console.error('notice_inputs failed', e instanceof Error ? e.message : typeof e)
    return { owner: [], family: [] }
  }
}

export async function run(db: Db, vapid: Vapid, now = new Date(), fetchFn: typeof fetch = fetch, deadlineMs = RUN_DEADLINE_MS) {
  const input = (await db.rpc('reminder_inputs', { p_now: now.toISOString() })) as Input
  const due = [...dueReminders(input, now), ...noticeReminders(await notices(db, now))]
  if (!due.length) return { due: 0, sent: 0, retry: 0, gone: 0 }

  const leased = (await db.rpc('lease_reminders', { p_rows: due.map(row) })) as Leased[]
  const mine = new Set(leased.map(key))
  const todo: Reminder[] = due.filter((r) => mine.has(key(r)))

  const gone = new Set<string>()
  const sent: Reminder[] = []
  const retry: Reminder[] = []
  const sending = Promise.all(
    bundles(todo).map(async (group) => {
      const r = merge(group)
      const results = await Promise.all(
        input.subscriptions
          .filter((s) => s.user_id === r.user_id)
          .map(async (s) => {
            if (!isPushService(s.endpoint)) {
              console.error('push skipped', hostOf(s.endpoint))
              return 'skipped'
            }
            try {
              const status = await sendPush(s, { title: r.title, body: r.body, url: r.url, tag: r.tag }, vapid, fetchFn)
              if (status === 404 || status === 410) {
                gone.add(s.endpoint)
                return 'gone'
              }
              if (status < 300) return 'ok'
              console.error('push failed', status, hostOf(s.endpoint))
              return 'failed'
            } catch (e) {
              console.error('push failed', hostOf(s.endpoint), e instanceof Error ? e.name : typeof e)
              return 'failed'
            }
          }),
      )
      // A reminder no live device can receive is done; only a device that may come back is worth a retry.
      if (results.includes('ok') || !results.includes('failed')) sent.push(...group)
      else retry.push(...group)
    }),
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([sending, new Promise<void>((resolve) => (timer = setTimeout(resolve, deadlineMs)))])
  clearTimeout(timer)
  // Bundles still sending stay leased and are picked up again by a later run.
  const done = { sent: [...sent], retry: [...retry], gone: [...gone] }
  if (done.sent.length || done.retry.length) await db.rpc('finish_reminders', { p_sent: done.sent.map(row), p_retry: done.retry.map(row) })
  if (done.gone.length) await db.rpc('drop_push_subscriptions', { p_endpoints: done.gone })
  return { due: todo.length, sent: done.sent.length, retry: done.retry.length, gone: done.gone.length }
}
