import { describe, expect, it } from 'vitest'
import { run, type Db } from '../supabase/functions/send-reminders/send'
import { toB64url } from '../supabase/functions/send-reminders/webpush'
import type { Dinner, Input } from '../supabase/functions/send-reminders/reminders'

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

async function setup(dinners: Dinner[], endpoints: string[], status: (url: string) => number | Error, lease: (rows: Row[]) => Row[] = (rows) => rows) {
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
      if (fn === 'lease_reminders') return lease(args!.p_rows as Row[])
      return null
    },
  }
  const posted: string[] = []
  const fake = (async (url: string) => {
    posted.push(url)
    const s = status(url)
    if (s instanceof Error) throw s
    return new Response(null, { status: s })
  }) as unknown as typeof fetch
  return { result: await run(db, k.vapid, now, fake), calls, posted }
}

const dish = (id: string, name: string, side = false, pre_prep_minutes: number | null = null) => ({ id, name, side, pre_prep_minutes, pre_prep_note: null })
const rated: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-09', dishes: [dish('r1', 'Lasagne')], done: [] }

describe('run', () => {
  it('sends nothing another run already leased', async () => {
    const { result, calls, posted } = await setup([rated], ['https://push.example/live'], () => 201, () => [])
    expect(result).toEqual({ due: 0, sent: 0, retry: 0, gone: 0 })
    expect(calls[1]).toEqual(['lease_reminders', { p_rows: [rating] }])
    expect(calls.map((c) => c[0])).toEqual(['reminder_inputs', 'lease_reminders'])
    expect(posted).toEqual([])
  })

  it('marks a reminder sent once one device got it and drops gone devices', async () => {
    const { result, calls, posted } = await setup([rated], ['https://push.example/live', 'https://push.example/gone', 'https://push.example/down'], (url) =>
      url.endsWith('gone') ? 410 : url.endsWith('down') ? 503 : 201,
    )
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 1 })
    expect(posted.sort()).toEqual(['https://push.example/down', 'https://push.example/gone', 'https://push.example/live'])
    expect(calls.slice(2)).toEqual([
      ['finish_reminders', { p_sent: [rating], p_retry: [] }],
      ['drop_push_subscriptions', { p_endpoints: ['https://push.example/gone'] }],
    ])
  })

  it('frees a reminder for retry when no device got it', async () => {
    const { result, calls } = await setup([rated], ['https://push.example/down', 'https://push.example/offline'], (url) => (url.endsWith('down') ? 500 : new Error('timeout')))
    expect(result).toEqual({ due: 1, sent: 0, retry: 1, gone: 0 })
    expect(calls.slice(2)).toEqual([['finish_reminders', { p_sent: [], p_retry: [rating] }]])
  })

  it('marks a reminder done when every device is gone, so it is not retried', async () => {
    const { result, calls } = await setup([rated], ['https://push.example/gone'], () => 410)
    expect(result).toEqual({ due: 1, sent: 1, retry: 0, gone: 1 })
    expect(calls[2]).toEqual(['finish_reminders', { p_sent: [rating], p_retry: [] }])
  })

  it('sends reminders for the same dinner as one push and marks them all sent', async () => {
    const tomorrow: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-10', dishes: [dish('r2', 'Gryde', false, 720), dish('r3', 'Brød', true, 720)], done: [] }
    const { result, calls, posted } = await setup([tomorrow], ['https://push.example/live'], () => 201)
    expect(result).toEqual({ due: 2, sent: 2, retry: 0, gone: 0 })
    expect(posted).toEqual(['https://push.example/live'])
    expect(calls.slice(2)).toEqual([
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
})
