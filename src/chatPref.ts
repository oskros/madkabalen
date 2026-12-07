import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

let chatOff = false
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function load() {
  loaded ??= Promise.resolve(supabase.from('person_prefs').select('chat_off').limit(1)).then(({ data }) => {
    chatOff = Boolean((data as { chat_off: boolean }[] | null)?.[0]?.chat_off)
    emit()
  }, () => {
    loaded = null
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  load()
  return () => listeners.delete(l)
}

export const useChatOff = () => useSyncExternalStore(subscribe, () => chatOff)

export async function setChatOff(off: boolean) {
  const before = chatOff
  chatOff = off
  emit()
  const { error } = await supabase.from('person_prefs').upsert({ chat_off: off, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) {
    chatOff = before
    emit()
    throw new Error(error.message)
  }
}

export function resetChatPref() {
  chatOff = false
  loaded = null
  emit()
}
