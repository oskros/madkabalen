import { supabase } from './supabase'
import { defaultOff, type Kind } from '../supabase/functions/send-reminders/reminders'

export { defaultOff, type Kind }

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export type PushState = 'off' | 'on' | 'blocked' | 'unsupported' | 'install'

export const isIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export const pushConfigured = () => Boolean(vapidKey)
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '='))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function subscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return isIphone() && !isStandalone() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  const sub = await subscription()
  if (!sub) return 'off'
  const mine = check(await supabase.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint).limit(1)) as { endpoint: string }[]
  return mine.length ? 'on' : 'off'
}

export async function enablePush(): Promise<PushState> {
  if (!vapidKey) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }))
  const json = sub.toJSON()
  check(await supabase.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '' }))
  return 'on'
}

export async function disablePush(): Promise<void> {
  if (!supported()) return
  const sub = await subscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function pushOff(): Promise<Kind[]> {
  const rows = check(await supabase.from('push_prefs').select('off').limit(1)) as { off: Kind[] }[]
  return rows[0]?.off ?? defaultOff
}

export async function savePushOff(off: Kind[]) {
  check(await supabase.from('push_prefs').upsert({ off, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }))
}
