import { fromB64url } from '../_shared/b64url.ts'

export type Vapid = { publicKey: string; privateKey: string; subject: string }
export type PushTarget = { endpoint: string; p256dh: string; auth: string }

type Bytes = Uint8Array<ArrayBuffer>

export function toB64url(b: Uint8Array): string {
  let bin = ''
  for (const x of b) bin += String.fromCharCode(x)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

const text = (s: string) => new TextEncoder().encode(s)

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

export function ecJwk(publicKey: string, privateKey?: string): JsonWebKey {
  const pub = fromB64url(publicKey)
  return { kty: 'EC', crv: 'P-256', x: toB64url(pub.slice(1, 33)), y: toB64url(pub.slice(33, 65)), ...(privateKey ? { d: privateKey } : {}), ext: true }
}

export async function encrypt(payload: Uint8Array, target: Pick<PushTarget, 'p256dh' | 'auth'>, fixed?: { salt: Bytes; local: CryptoKeyPair }): Promise<Bytes> {
  const uaPublic = fromB64url(target.p256dh)
  const secret = fromB64url(target.auth)
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const local = fixed?.local ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair)
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const ikm = await hkdf(secret, shared, concat(text('WebPush: info\0'), uaPublic, asPublic), 32)
  const cek = await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12)

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))))
  const header = new Uint8Array(21)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  return concat(header, asPublic, sealed)
}

export async function vapidAuthorization(endpoint: string, vapid: Vapid, now = new Date()): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', ecJwk(vapid.publicKey, vapid.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const part = (o: object) => toB64url(text(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1000) + 12 * 3600, sub: vapid.subject })}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(unsigned)))
  return `vapid t=${unsigned}.${toB64url(sig)}, k=${vapid.publicKey}`
}

/** Browser push services: Chrome and Android, Firefox, Safari, Edge on Windows. */
export function isPushService(endpoint: string): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.port !== '') return false
  const host = url.hostname
  return host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com')
}

export const hostOf = (endpoint: string): string => {
  try {
    return new URL(endpoint).host
  } catch {
    return '(invalid)'
  }
}

export const PUSH_TIMEOUT_MS = 10_000

export async function sendPush(target: PushTarget, message: object, vapid: Vapid, fetchFn: typeof fetch = fetch, ttl = 12 * 3600): Promise<number> {
  const body = await encrypt(text(JSON.stringify(message)), target)
  const res = await fetchFn(target.endpoint, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'normal',
    },
    body,
  })
  await res.body?.cancel()
  return res.status
}
