import type { ChatContext, StoredContext, Tab } from '../supabase/functions/chat/context'
import { contextLabel } from '../supabase/functions/chat/context'

export type ChatPlace = { tab: Tab; listId: string | null; listName: string | null; recipeId: string | null; recipeName: string | null; planId: string | null; planSaved?: boolean }

export function requestContext(p: ChatPlace): ChatContext {
  return { tab: p.tab, listId: p.tab === 'lister' ? p.listId : null, recipeId: p.recipeId, planId: p.planId }
}

export function storedContextFor(p: ChatPlace): StoredContext {
  const label = p.recipeId ? p.recipeName : p.tab === 'lister' ? p.listName : null
  return { tab: p.tab, ...(label ? { label } : {}) }
}

export function suggestionsFor(p: ChatPlace): string[] {
  if (p.recipeId) return ['Kan jeg erstatte fløde?', 'Til 6 personer?', 'Sæt varerne på Indkøb']
  if (p.tab === 'lister') return p.listId ? ['Hvad mangler vi?', 'Tilføj til tacos', 'Kryds mælk af'] : ['Hvad mangler jeg til fredag?', 'Tilføj til tacos', 'Hvad står på Indkøb?']
  if (p.tab === 'opskrifter') return ['Noget med grønkål', 'Hurtig aftensmad', 'Noget med laks', 'Vegetar under 30 min']
  if (p.tab === 'indstillinger') return ['Hvordan inviterer jeg?', 'Vi spiser kl. 18.30', 'Hvordan deler jeg en liste?']
  return p.planId
    ? ['Byt i morgen til noget hurtigt', 'Hvad skal vi have i aften?', 'Mere fisk', 'Noget asiatisk']
    : ['Hvad skal vi have i aften?', 'Hurtig aftensmad', 'Hvordan laver jeg en madplan?']
}

export function placeholderFor(p: ChatPlace): string {
  if (p.recipeId) return 'Spørg om opskriften…'
  if (p.tab === 'lister') return 'Tilføj eller spørg…'
  if (p.tab === 'opskrifter') return 'Hvad har I lyst til?'
  if (p.tab === 'indstillinger') return 'Spørg om appen…'
  return p.planId ? 'Spørg eller byt…' : 'Spørg Sous…'
}

export type Capability = { icon: 'swap' | 'week' | 'list' | 'recipe' | 'find' | 'add' | 'check' | 'app' | 'settings'; text: string }

/** What Sous can do on the screen it opens over; a saved plan only changes once the family approves each swap. */
export function introFor(p: ChatPlace): { can: Capability[]; note?: string } {
  if (p.recipeId) return { can: [{ icon: 'recipe', text: 'Spørg om opskriften' }, { icon: 'swap', text: 'Find erstatninger' }, { icon: 'list', text: 'Sæt varerne på listen' }] }
  if (p.tab === 'lister') return { can: [{ icon: 'add', text: 'Tilføj og fjern varer' }, { icon: 'check', text: 'Kryds varer af' }, { icon: 'find', text: 'Spørg, hvad I mangler' }] }
  if (p.tab === 'opskrifter') return { can: [{ icon: 'find', text: 'Find opskrifter' }, { icon: 'recipe', text: 'Spørg om en ret' }] }
  if (p.tab === 'indstillinger') return { can: [{ icon: 'app', text: 'Spørg om appen' }, { icon: 'settings', text: 'Ret indstillinger' }] }
  if (!p.planId) return { can: [{ icon: 'week', text: 'Spørg om madplanen' }, { icon: 'find', text: 'Find opskrifter' }, { icon: 'list', text: 'Sæt varer på listen' }] }
  const can: Capability[] = [{ icon: 'swap', text: 'Byt retter' }, { icon: 'week', text: 'Spørg om ugen' }, { icon: 'list', text: 'Sæt varer på listen' }]
  return p.planSaved ? { can, note: 'Hvert byt skal godkendes.' } : { can }
}

/** A user message shows where it was asked whenever that differs from the message before. */
export function contextNotes(messages: { role: string; context?: StoredContext | null }[]): (string | null)[] {
  let last = ''
  return messages.map((m) => {
    if (m.role !== 'user' || !m.context) return null
    const label = contextLabel(m.context)
    if (!label || label === last) return null
    last = label
    return label
  })
}

/** A stored message's plan is cleared when that plan is deleted, so it wins over the plan named in the change; only messages sent in this session have none. */
export function changePlanId(message: { plan_id?: string | null }, change: { plan_id?: string | null }): string | null {
  if (message.plan_id === null) return null
  return message.plan_id ?? change.plan_id ?? null
}
