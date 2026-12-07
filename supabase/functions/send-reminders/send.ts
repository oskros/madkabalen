import { bundle, dueReminders, type Input, type Reminder } from './reminders.ts'
import { sendPush, type Vapid } from './webpush.ts'

export type Db = { rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown> }
type Claimed = { user_id: string; kind: string; ref: string }

const key = (r: Claimed) => `${r.user_id}|${r.kind}|${r.ref}`

export async function run(db: Db, vapid: Vapid, now = new Date(), fetchFn: typeof fetch = fetch) {
  const input = (await db.rpc('reminder_inputs', { p_now: now.toISOString() })) as Input
  const due = dueReminders(input, now)
  if (!due.length) return { due: 0, sent: 0, gone: 0 }

  const claimed = (await db.rpc('claim_reminders', {
    p_rows: due.map(({ user_id, kind, ref, upto }) => ({ user_id, kind, ref, upto: upto ?? null })),
  })) as Claimed[]
  const mine = new Set(claimed.map(key))
  const todo: Reminder[] = due.filter((r) => mine.has(key(r)))

  const gone = new Set<string>()
  let sent = 0
  await Promise.all(
    bundle(todo).flatMap((r) =>
      input.subscriptions
        .filter((s) => s.user_id === r.user_id)
        .map(async (s) => {
          try {
            const status = await sendPush(s, { title: r.title, body: r.body, url: r.url, tag: r.tag }, vapid, fetchFn)
            if (status === 404 || status === 410) gone.add(s.endpoint)
            else if (status < 300) sent++
            else console.error('push failed', status, new URL(s.endpoint).host)
          } catch (e) {
            console.error('push failed', e)
          }
        }),
    ),
  )
  if (gone.size) await db.rpc('drop_push_subscriptions', { p_endpoints: [...gone] })
  return { due: todo.length, sent, gone: gone.size }
}
