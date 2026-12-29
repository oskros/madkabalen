type HintDb = { from(table: string): any; rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> }

export const TRANSCRIBE_CONTEXT = 'Madplan og indkøbsliste på dansk.'
export const BASE_KEYWORDS = [
  'Madkabalen', 'Sous', 'aftensmad', 'madplan', 'opskrift', 'indkøbsliste', 'kartofler', 'brunede kartofler', 'gulerødder', 'løg', 'rødløg', 'hvidløg',
  'porrer', 'squash', 'rødkål', 'hvidkål', 'broccoli', 'agurk', 'peberfrugt', 'hakkede tomater', 'hakket oksekød', 'hakket svinekød',
  'kyllingebryst', 'laks', 'torsk', 'flæsk', 'flæskesteg', 'medisterpølse', 'leverpostej', 'rugbrød', 'havregryn', 'skyr', 'ymer',
  'letmælk', 'piskefløde', 'madlavningsfløde', 'creme fraiche', 'smør', 'mayonnaise', 'remoulade', 'ketchup', 'sennep', 'kardemomme',
  'kanel', 'gær', 'hvedemel', 'ris', 'pasta', 'frikadeller', 'lasagne', 'boller i karry', 'stegt flæsk', 'tarteletter', 'risotto',
  'risalamande', 'æbleskiver', 'pebernødder', 'peberrod', 'gløgg', 'dåser', 'kilo', 'gram', 'liter', 'bæger', 'pakke',
]
export const KEYWORDS_MAX = 150
export const KEYWORDS_CHARS_MAX = 2500
const KEYWORD_CHARS_MAX = 60
const HINT_LIST_ITEMS = 400
const HINT_PLAN_SLOTS = 40

type Named = { name?: unknown }
type SlotIds = { main_id?: unknown; side_id?: unknown }

export function keywords(...groups: unknown[][]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  let chars = 0
  for (const group of groups) {
    for (const raw of group) {
      if (typeof raw !== 'string') continue
      const word = raw.trim().replace(/\s+/g, ' ')
      const key = word.toLowerCase()
      if (!word || word.length > KEYWORD_CHARS_MAX || seen.has(key)) continue
      if (out.length >= KEYWORDS_MAX || chars + word.length > KEYWORDS_CHARS_MAX) return out
      seen.add(key)
      out.push(word)
      chars += word.length
    }
  }
  return out
}

/** The household's own words: what it puts on its lists and the dishes in its latest plans. */
export async function householdKeywords(db: HintDb): Promise<string[]> {
  const [items, slots] = await Promise.all([
    db.from('list_items').select('name').order('created_at', { ascending: false }).limit(HINT_LIST_ITEMS),
    db.from('plan_slots').select('main_id, side_id').order('date', { ascending: false }).limit(HINT_PLAN_SLOTS),
  ])
  if (items.error) throw items.error
  if (slots.error) throw slots.error
  const ids = [...new Set(((slots.data ?? []) as SlotIds[]).flatMap((s) => [s.main_id, s.side_id]).filter((id): id is string => typeof id === 'string'))]
  let recipes: Named[] = []
  if (ids.length) {
    const { data, error } = await db.rpc('recipe_cards', { p_ids: ids })
    if (error) throw error
    recipes = (data as Named[] | null) ?? []
  }
  return keywords(recipes.map((r) => r.name), ((items.data ?? []) as Named[]).map((i) => i.name))
}
