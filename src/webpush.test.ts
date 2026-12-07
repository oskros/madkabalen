import { describe, expect, it } from 'vitest'
import { ecJwk, encrypt, sendPush, toB64url, vapidAuthorization } from '../supabase/functions/send-reminders/webpush'
import { fromB64url } from '../supabase/functions/_shared/b64url'

const rfc = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

async function receiver() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const p256dh = toB64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  const auth = toB64url(crypto.getRandomValues(new Uint8Array(16)))
  return { pair, p256dh, auth }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: string | Uint8Array<ArrayBuffer>, n: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const i = typeof info === 'string' ? new TextEncoder().encode(info) : info
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: i }, key, n * 8))
}

async function decrypt(body: Uint8Array<ArrayBuffer>, r: Awaited<ReturnType<typeof receiver>>) {
  const salt = body.slice(0, 16)
  const idlen = body[20]
  const asPublic = body.slice(21, 21 + idlen)
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, r.pair.privateKey, 256))
  const ua = fromB64url(r.p256dh)
  const info = new Uint8Array([...new TextEncoder().encode('WebPush: info\0'), ...ua, ...asPublic])
  const ikm = await hkdf(fromB64url(r.auth), shared, info, 32)
  const cek = await hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16)
  const nonce = await hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, body.slice(21 + idlen)))
  expect(plain[plain.length - 1]).toBe(2)
  return new TextDecoder().decode(plain.slice(0, -1))
}

describe('encrypt', () => {
  it('matches the RFC 8291 example', async () => {
    const privateKey = await crypto.subtle.importKey('jwk', ecJwk(rfc.asPublic, rfc.asPrivate), { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const publicKey = await crypto.subtle.importKey('raw', fromB64url(rfc.asPublic), { name: 'ECDH', namedCurve: 'P-256' }, true, [])
    const body = await encrypt(new TextEncoder().encode(rfc.plaintext), { p256dh: rfc.uaPublic, auth: rfc.auth }, { salt: fromB64url(rfc.salt), local: { privateKey, publicKey } })
    expect(toB64url(body)).toBe(rfc.body)
  })

  it('can be read by the subscriber', async () => {
    const r = await receiver()
    const body = await encrypt(new TextEncoder().encode('{"title":"Tø laks op"}'), r)
    expect(await decrypt(body, r)).toBe('{"title":"Tø laks op"}')
  })
})

describe('vapidAuthorization', () => {
  it('signs a JWT for the push service origin', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const publicKey = toB64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
    const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!
    const now = new Date('2026-12-08T10:00:00Z')
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { publicKey, privateKey, subject: 'mailto:x@example.com' }, now)
    const [, jwt, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!
    expect(k).toBe(publicKey)
    const [h, c, s] = jwt.split('.')
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(c)))
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: now.getTime() / 1000 + 43200, sub: 'mailto:x@example.com' })
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromB64url(s), new TextEncoder().encode(`${h}.${c}`))
    expect(ok).toBe(true)
  })
})

describe('sendPush', () => {
  it('posts an encrypted body with the push headers', async () => {
    const r = await receiver()
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
    const vapid = {
      publicKey: toB64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
      privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!,
      subject: 'mailto:x@example.com',
    }
    let seen: RequestInit | undefined
    const fake = (async (_url: string, init: RequestInit) => {
      seen = init
      return new Response(null, { status: 201 })
    }) as unknown as typeof fetch
    const status = await sendPush({ endpoint: 'https://push.example/x', ...r }, { title: 'Hej' }, vapid, fake)
    expect(status).toBe(201)
    const headers = seen!.headers as Record<string, string>
    expect(headers['Content-Encoding']).toBe('aes128gcm')
    expect(headers.TTL).toBe('43200')
    expect(seen!.redirect).toBe('manual')
    expect(seen!.signal).toBeInstanceOf(AbortSignal)
    expect(await decrypt(seen!.body as Uint8Array<ArrayBuffer>, r)).toBe('{"title":"Hej"}')
  })
})
