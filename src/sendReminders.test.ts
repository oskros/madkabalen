import { describe, expect, it } from 'vitest'
import { run, type Db } from '../supabase/functions/send-reminders/send'
import { isPushService, toB64url } from '../supabase/functions/send-reminders/webpush'
import type { Dinner, Input } from '../supabase/functions/send-reminders/reminders'
import type { Notices } from '../supabase/functions/send-reminders/notices'

async function keys() {
  const ecdh = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const sign = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
  return {
    p256dh: toB64url(new Uint8Array(await crypto.subtle.exportKey('raw', ecdh.publicKey))),
    auth: toB64url(crypto.getRandomValues(new Uint8Array(16))),
    vapid: {
      publicKey: toB64url(new Uint8Array(await crypto.subtle.exportKey('raw', sign.publicKey))),
      privateKey: (await crypto.subtle.exportKey('jwk', sign.privateKey)).d!,
      subject: 'mailto:x@example.com',
    },
  }
}

const now = new Date('2026-12-09T19:05:00Z')
const rating = { user_id: 'u1', kind: 'rating', ref: '2026-12-09', upto: null }

type Row = { user_id: string; kind: string; ref: string }

type Answer = number | Error | 'hang'

async function setup(dinners: Dinner[], endpoints: string[], status: (url: string) => Answer, lease: (rows: Row[]) => Row[] = (rows) => rows, deadlineMs?: number, notices: Notices | Error = { owner: [], family: [] }) {
  const k = await keys()
  const input: Input = {
    people: [{ user_id: 'u1', household_id: 'h1', name: 'Signe', off: [], dinner_time: '18:00', frozen_fish: false }],
    subscriptions: endpoints.map((endpoint) => ({ user_id: 'u1', endpoint, p256dh: k.p256dh, auth: k.auth })),
    dinners,
    plans: [],
    plan_changes: [],
    list_changes: [],
    lines: [],
  }
  const calls: [string, Record<string, unknown> | undefined][] = []
  const db: Db = {
    rpc: async (fn, args) => {
      calls.push([fn, args])
      if (fn === 'reminder_inputs') return input
      if (fn === 'notice_inputs') {
        if (notices instanceof Error) throw notices
        return notices
      }
      if (fn === 'lease_reminders') return lease(args!.p_rows as Row[])
      return null
    },
  }
  const posted: string[] = []
  const fake = (async (url: string) => {
    posted.push(url)
    const s = status(url)
    if (s === 'hang') return new Promise<Response>(() => {})
    if (s instanceof Error) throw s
    return new Response(null, { status: s })
  }) as unknown as typeof fetch
  return { result: await run(db, k.vapid, now, fake, deadlineMs), calls, posted }
}

const dish = (id: string, name: string, side = false, pre_prep_minutes: number | null = null) => ({ id, name, side, pre_prep_minutes, pre_prep_note: null })
const rated: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-09', dishes: [dish('r1', 'Lasagne')], done: [] }

describe('run', () => {
  it('sends nothing another run already leased', async () => {
    const { result, calls, posted } = await setup([rated], ['https://fcm.googleapis.com/fcm/send/live'], () => 201, () => [])
    expect(result).toEqual({ due: 0, sent: 0, retry: 0, gone: 0 })
    expect(calls[2]).toEqual(['lease_reminders', { p_rows: [rating] }])
    expect(calls.map((c) => c[0])).toEqual(['reminder_inputs', 'notice_inputs', 'lease_reminders'])
    expect(posted).toEqual([])
  })

  it('marks a reminder sent once one device got it and drops gone devices', async () => {
    const { result, calls, posted } = await setup([rated], ['https://fcm.googleapis.com/fcm/send/live', 'https://fcm.googleapis.com/fcm/send/gone', 'https://fcm.googleapis.com/fcm/send/down'], (url) =>
      url.endsWith('gone') ? 410 : url.endsWith('down') ? 503 : 201,
    )
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 1 })
    expect(posted.sort()).toEqual(['https://fcm.googleapis.com/fcm/send/down', 'https://fcm.googleapis.com/fcm/send/gone', 'https://fcm.googleapis.com/fcm/send/live'])
    expect(calls.slice(3)).toEqual([
      ['finish_reminders', { p_sent: [rating], p_retry: [] }],
      ['drop_push_subscriptions', { p_endpoints: ['https://fcm.googleapis.com/fcm/send/gone'] }],
    ])
  })

  it('frees a reminder for retry when no device got it', async () => {
    const { result, calls } = await setup([rated], ['https://fcm.googleapis.com/fcm/send/down', 'https://fcm.googleapis.com/fcm/send/offline'], (url) => (url.endsWith('down') ? 500 : new Error('timeout')))
    expect(result).toEqual({ due: 1, sent: 0, retry: 1, gone: 0 })
    expect(calls.slice(3)).toEqual([['finish_reminders', { p_sent: [], p_retry: [rating] }]])
  })

  it('marks a reminder done when every device is gone, so it is not retried', async () => {
    const { result, calls } = await setup([rated], ['https://fcm.googleapis.com/fcm/send/gone'], () => 410)
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 1 })
    expect(calls[3]).toEqual(['finish_reminders', { p_sent: [rating], p_retry: [] }])
  })

  it('sends reminders for the same dinner as one push and marks them all sent', async () => {
    const tomorrow: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-10', dishes: [dish('r2', 'Gryde', false, 720), dish('r3', 'Brød', true, 720)], done: [] }
    const { result, calls, posted } = await setup([tomorrow], ['https://fcm.googleapis.com/fcm/send/live'], () => 201)
    expect(result).toEqual({ due: 2, sent: 2, retry: 0, gone: 0 })
    expect(posted).toEqual(['https://fcm.googleapis.com/fcm/send/live'])
    expect(calls.slice(3)).toEqual([
      [
        'finish_reminders',
        {
          p_sent: [
            { user_id: 'u1', kind: 'prep', ref: '2026-12-10/r2', upto: null },
            { user_id: 'u1', kind: 'prep', ref: '2026-12-10/r3', upto: null },
          ],
          p_retry: [],
        },
      ],
    ])
  })

  it('skips endpoints outside the browser push services without posting or dropping them', async () => {
    const odd = [
      'https://169.254.169.254/latest/meta-data/', 'https://localhost:5432/', 'https://fcm.googleapis.com:8443/fcm/send/x', 'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.example.com/x', 'https://example.com/fcm.googleapis.com', 'not a url',
    ]
    const { result, calls, posted } = await setup([rated], odd, () => 201)
    expect(posted).toEqual([])
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 0 })
    expect(calls.map((c) => c[0])).toEqual(['reminder_inputs', 'notice_inputs', 'lease_reminders', 'finish_reminders'])
  })

  it('finishes the reminders that settled when another push never answers', async () => {
    const tomorrow: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-10', dishes: [dish('r2', 'Gryde', false, 720)], done: [] }
    let pushes = 0
    const { result, calls } = await setup([rated, tomorrow], ['https://fcm.googleapis.com/fcm/send/live'], () => (pushes++ === 0 ? 'hang' : 201), undefined, 50)
    expect(pushes).toBe(2)
    expect(result).toEqual({ due: 2, sent: 1, retry: 0, gone: 0 })
    expect(calls.map((c) => c[0])).toEqual(['reminder_inputs', 'notice_inputs', 'lease_reminders', 'finish_reminders'])
    expect((calls[3][1]!.p_sent as unknown[]).length).toBe(1)
  })
})

describe('isPushService', () => {
  it('still sends the dinner reminders when the own-recipe notices fail', async () => {
    const { result } = await setup([rated], ['https://fcm.googleapis.com/fcm/send/live'], () => 201, undefined, undefined, new Error('no such function'))
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 0 })
  })

  it('sends the owner one push for several requests and leases each request on its own', async () => {
    const owner = (what: Notices['owner'][number]['what'], id: string, name: string) => ({ user_id: 'u1', what, id, name, family: 'Larsen', at: '2026-12-09T18:00:00Z' })
    const { result, calls } = await setup([], ['https://fcm.googleapis.com/fcm/send/live'], () => 201, undefined, undefined,
      { owner: [owner('ingredient', 'q1', 'tahin'), owner('change_delete', 'c1', 'Dal')], family: [] })
    expect(result).toEqual({ due: 2, sent: 2, retry: 0, gone: 0 })
    expect(calls[2]).toEqual(['lease_reminders', { p_rows: [
      { user_id: 'u1', kind: 'owner', ref: 'ingredient/q1', upto: null },
      { user_id: 'u1', kind: 'owner', ref: 'change_delete/c1', upto: null },
    ] }])
  })

  it('accepts the browser push services only', () => {
    for (const ok of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-db5p.notify.windows.com/w/?token=a']) {
      expect(isPushService(ok)).toBe(true)
    }
    for (const bad of ['https://push.apple.com.example.com/a', 'https://evilnotify.windows.com/a', 'https://169.254.169.254/', 'https://fcm.googleapis.com:443x/a', 'ftp://fcm.googleapis.com/a', '']) {
      expect(isPushService(bad)).toBe(false)
    }
  })
})

