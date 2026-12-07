import { bundles, dueReminders, merge, type Input, type Reminder } from './reminders.ts'
import { sendPush, type Vapid } from './webpush.ts'

export type Db = { rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown> }
type Leased = { user_id: string; kind: string; ref: string }

const key = (r: Leased) => `${r.user_id}|${r.kind}|${r.ref}`
const row = ({ user_id, kind, ref, upto }: Reminder) => ({ user_id, kind, ref, upto: upto ?? null })

export async function run(db: Db, vapid: Vapid, now = new Date(), fetchFn: typeof fetch = fetch) {
  const input = (await db.rpc('reminder_inputs', { p_now: now.toISOString() })) as Input
  const due = dueReminders(input, now)
  if (!due.length) return { due: 0, sent: 0, retry: 0, gone: 0 }

  const leased = (await db.rpc('lease_reminders', { p_rows: due.map(row) })) as Leased[]
  const mine = new Set(leased.map(key))
  const todo: Reminder[] = due.filter((r) => mine.has(key(r)))

  const gone = new Set<string>()
  const sent: Reminder[] = []
  const retry: Reminder[] = []
  await Promise.all(
    bundles(todo).map(async (group) => {
      const r = merge(group)
      const results = await Promise.all(
        input.subscriptions
          .filter((s) => s.user_id === r.user_id)
          .map(async (s) => {
            try {
              const status = await sendPush(s, { title: r.title, body: r.body, url: r.url, tag: r.tag }, vapid, fetchFn)
              if (status === 404 || status === 410) {
                gone.add(s.endpoint)
                return 'gone'
              }
              if (status < 300) return 'ok'
              console.error('push failed', status, new URL(s.endpoint).host)
              return 'failed'
            } catch (e) {
              console.error('push failed', e)
              return 'failed'
            }
          }),
      )
      // A reminder no live device can receive is done; only a device that may come back is worth a retry.
      if (results.includes('ok') || !results.includes('failed')) sent.push(...group)
      else retry.push(...group)
    }),
  )
  if (todo.length) await db.rpc('finish_reminders', { p_sent: sent.map(row), p_retry: retry.map(row) })
  if (gone.size) await db.rpc('drop_push_subscriptions', { p_endpoints: [...gone] })
  return { due: todo.length, sent: sent.length, retry: retry.length, gone: gone.size }
}
