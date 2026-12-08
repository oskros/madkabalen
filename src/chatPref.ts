import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

let chatOff = false
let changes = 0
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function loadChatPref() {
  const at = changes
  loaded ??= Promise.resolve(supabase.from('person_prefs').select('chat_off').limit(1)).then(({ data }) => {
    if (changes !== at) return
    chatOff = Boolean((data as { chat_off: boolean }[] | null)?.[0]?.chat_off)
    emit()
  }, () => {
    loaded = null
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  loadChatPref()
  return () => listeners.delete(l)
}

export const chatOffNow = () => chatOff
export const useChatOff = () => useSyncExternalStore(subscribe, chatOffNow)

export async function setChatOff(off: boolean) {
  const before = chatOff
  const mine = ++changes
  chatOff = off
  emit()
  const { error } = await supabase.from('person_prefs').upsert({ chat_off: off, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error && mine === changes) {
    chatOff = before
    emit()
  }
  if (error) throw new Error(error.message)
}

export function resetChatPref() {
  changes++
  chatOff = false
  loaded = null
  emit()
}
