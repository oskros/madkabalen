import { useEffect, useSyncExternalStore } from 'react'
import * as api from './api'
import { setModifierWords } from './grocery'
import { NO_LEAD_WORDS, type LeadWords } from '../supabase/functions/_shared/leadWords'

let words: LeadWords = NO_LEAD_WORDS
let loading: Promise<LeadWords> | null = null
const listeners = new Set<() => void>()

/** The lead words, fetched once with the modifier words the amount parser reads; the words known so far when the fetch fails. */
export function loadLeadWords(): Promise<LeadWords> {
  loading ??= Promise.all([api.leadWords(), api.modifierWords().catch(() => [] as string[])]).then(([list, mods]) => {
    setModifierWords(mods)
    words = new Set(list)
    listeners.forEach((l) => l())
    return words
  }, () => {
    loading = null
    return words
  })
  return loading
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useLeadWords(): LeadWords {
  useEffect(() => {
    loadLeadWords()
  }, [])
  return useSyncExternalStore(subscribe, () => words)
}
