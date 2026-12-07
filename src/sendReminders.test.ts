import { describe, expect, it } from 'vitest'
import { run, type Db } from '../supabase/functions/send-reminders/send'
import { toB64url } from '../supabase/functions/send-reminders/webpush'
import type { Input } from '../supabase/functions/send-reminders/reminders'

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

describe('run', () => {
  it('sends only claimed reminders and drops gone subscriptions', async () => {
    const k = await keys()
    const input: Input = {
      people: [{ user_id: 'u1', household_id: 'h1', name: 'Signe', off: [], dinner_time: '18:00', frozen_fish: false }],
      subscriptions: [
        { user_id: 'u1', endpoint: 'https://push.example/live', p256dh: k.p256dh, auth: k.auth },
        { user_id: 'u1', endpoint: 'https://push.example/gone', p256dh: k.p256dh, auth: k.auth },
      ],
      dinners: [
        { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-09', dishes: [{ id: 'r1', name: 'Lasagne', side: false, pre_prep_minutes: null, pre_prep_note: null }], done: [] },
        { household_id: 'h1', plan_id: 'p1', status: 'locked', date: '2026-12-08', dishes: [{ id: 'r2', name: 'Suppe', side: false, pre_prep_minutes: null, pre_prep_note: null }], done: [] },
      ],
      plans: [],
      plan_changes: [],
      list_changes: [],
      lines: [],
    }
    const calls: [string, Record<string, unknown> | undefined][] = []
    const db: Db = {
      rpc: async (fn: string, args?: Record<string, unknown>) => {
        calls.push([fn, args])
        if (fn === 'reminder_inputs') return input
        if (fn === 'claim_reminders') return []
        return null
      },
    }
    const posted: string[] = []
    const fake = (async (url: string) => {
      posted.push(url)
      return new Response(null, { status: url.endsWith('gone') ? 410 : 201 })
    }) as unknown as typeof fetch

    const now = new Date('2026-12-09T19:05:00Z')
    expect(await run(db, k.vapid, now, fake)).toEqual({ due: 0, sent: 0, gone: 0 })
    expect(calls[1]).toEqual(['claim_reminders', { p_rows: [{ user_id: 'u1', kind: 'rating', ref: '2026-12-09', upto: null }] }])
    expect(posted).toEqual([])

    db.rpc = async (fn: string, args?: Record<string, unknown>) => {
      calls.push([fn, args])
      if (fn === 'reminder_inputs') return input
      if (fn === 'claim_reminders') return [{ user_id: 'u1', kind: 'rating', ref: '2026-12-09' }]
      return null
    }
    expect(await run(db, k.vapid, now, fake)).toEqual({ due: 1, sent: 1, gone: 1 })
    expect(posted.sort()).toEqual(['https://push.example/gone', 'https://push.example/live'])
    expect(calls.at(-1)).toEqual(['drop_push_subscriptions', { p_endpoints: ['https://push.example/gone'] }])
  })
})
