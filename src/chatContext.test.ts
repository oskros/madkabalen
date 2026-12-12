import { describe, expect, it } from 'vitest'
import { changePlanId, contextNotes, introFor, storedContextFor, placeholderFor, requestContext, suggestionsFor, type ChatPlace } from './chatContext'

const place = (p: Partial<ChatPlace>): ChatPlace => ({ tab: 'madplan', listId: null, listName: null, recipeId: null, recipeName: null, planId: null, ...p })

describe('chat place', () => {
  it('suggests per tab, and the open recipe beats the tab', () => {
    expect(suggestionsFor(place({ tab: 'opskrifter' }))).toContain('Noget med laks')
    expect(suggestionsFor(place({ tab: 'lister', listId: 'l1' }))).toContain('Hvad mangler vi?')
    expect(suggestionsFor(place({ tab: 'indstillinger' }))).toContain('Hvordan deler jeg en liste?')
    expect(suggestionsFor(place({ tab: 'madplan', planId: 'p1' }))).toEqual(['Byt i morgen til noget hurtigt', 'Hvad skal vi have i aften?', 'Mere fisk', 'Noget asiatisk'])
    expect(suggestionsFor(place({ tab: 'madplan' }))).toContain('Hvad skal vi have i aften?')
    expect(suggestionsFor(place({ tab: 'lister' }))).toContain('Hvad mangler jeg til fredag?')
    expect(suggestionsFor(place({ tab: 'opskrifter', recipeId: 'r', recipeName: 'Lasagne' }))).toContain('Til 6 personer?')
  })
  it('adapts the placeholder and intro', () => {
    expect(placeholderFor(place({ tab: 'madplan', planId: 'p1' }))).toBe('Spørg eller byt…')
    expect(placeholderFor(place({ tab: 'madplan' }))).toBe('Spørg Sous…')
    expect(placeholderFor(place({ tab: 'lister' }))).toBe('Tilføj eller spørg…')
    expect(placeholderFor(place({ tab: 'lister', recipeId: 'r' }))).toBe('Spørg om opskriften…')
    expect(introFor(place({ tab: 'madplan', planId: 'p1' })).can.map((c) => c.text)).toEqual(['Byt retter', 'Spørg om ugen', 'Sæt varer på listen'])
    expect(introFor(place({ tab: 'madplan', planId: 'p1' })).note).toBeUndefined()
    expect(introFor(place({ tab: 'madplan', planId: 'p1', planSaved: true })).note).toBe('Hvert byt skal godkendes.')
    expect(introFor(place({ tab: 'lister' })).can).toHaveLength(3)
  })
  it('sends the open list only from Lister, and always the plan and recipe', () => {
    expect(requestContext(place({ tab: 'opskrifter', listId: 'l1', recipeId: 'r', planId: 'p' }))).toEqual({ tab: 'opskrifter', listId: null, recipeId: 'r', planId: 'p' })
    expect(requestContext(place({ tab: 'lister', listId: 'l1' }))).toEqual({ tab: 'lister', listId: 'l1', recipeId: null, planId: null })
  })
  it('labels a message by open recipe, then open list, then tab', () => {
    expect(storedContextFor(place({ tab: 'lister', listName: 'Indkøb' }))).toEqual({ tab: 'lister', label: 'Indkøb' })
    expect(storedContextFor(place({ tab: 'lister', listName: 'Indkøb', recipeId: 'r', recipeName: 'Lasagne' }))).toEqual({ tab: 'lister', label: 'Lasagne' })
    expect(storedContextFor(place({ tab: 'opskrifter', listName: 'Indkøb' }))).toEqual({ tab: 'opskrifter' })
  })
  it('notes the context only when it changes between user messages', () => {
    const notes = contextNotes([
      { role: 'user', context: { tab: 'lister', label: 'Indkøb' } },
      { role: 'assistant', context: { tab: 'lister', label: 'Indkøb' } },
      { role: 'user', context: { tab: 'lister', label: 'Indkøb' } },
      { role: 'user', context: { tab: 'opskrifter' } },
      { role: 'user' },
    ])
    expect(notes).toEqual(['Lister: Indkøb', null, null, 'Opskrifter', null])
  })
})

describe('changePlanId', () => {
  it('uses the plan stored on the message', () => {
    expect(changePlanId({ plan_id: 'A' }, {})).toBe('A')
    expect(changePlanId({ plan_id: 'A' }, { plan_id: 'A' })).toBe('A')
  })
  it('has no plan once the plan behind the message is deleted, even if the change names it', () => {
    expect(changePlanId({ plan_id: null }, { plan_id: 'A' })).toBeNull()
    expect(changePlanId({ plan_id: null }, {})).toBeNull()
  })
  it('falls back to the change for a reply sent in this session', () => {
    expect(changePlanId({}, { plan_id: 'A' })).toBe('A')
    expect(changePlanId({}, {})).toBeNull()
  })
})
