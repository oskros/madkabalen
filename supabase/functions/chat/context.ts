import { ALLERGY_ORDER, allergyText, isAllergy, type Allergy } from './allergies.ts'
import { FOOD_GROUP_ORDER, GROUP_WORDS, isFoodGroup, orderedGroups, PRESET_GROUPS, presetOf, PRESET_WORDS, type Preset } from '../_shared/diet.ts'
import { listKeyOf, type Facts } from '../_shared/listKey.ts'
import { methodSteps, stepHeadings, withKnownName, type NameNote, type StepKind } from '../_shared/text.ts'

export type Tab = 'madplan' | 'lister' | 'opskrifter' | 'indstillinger'
export const TABS: Tab[] = ['madplan', 'lister', 'opskrifter', 'indstillinger']
export const TAB_NAMES: Record<Tab, string> = { madplan: 'Madplan', lister: 'Lister', opskrifter: 'Opskrifter', indstillinger: 'Indstillinger' }

export const MAX_TEXT = 500
export const MAX_BODY = 4000

/** The request body, or null once it passes maxBytes. */
export async function readBytes(req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array()
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    all.set(c, at)
    at += c.byteLength
  }
  return all
}

/** The request body as text, or null once it passes maxBytes. */
export async function readBody(req: Request, maxBytes = MAX_BODY): Promise<string | null> {
  const bytes = await readBytes(req, maxBytes)
  return bytes && new TextDecoder().decode(bytes)
}

export const oneLine = (s: string, max = 200) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Strings from a stored array, one line each, or [] when it is not an array. */
export function textList(x: unknown, maxItems = 60, maxChars = 60): string[] {
  if (!Array.isArray(x)) return []
  return x.filter((w): w is string => typeof w === 'string').slice(0, maxItems).map((w) => oneLine(w, maxChars)).filter(Boolean)
}

/** Stored text (recipes, lists, ratings) marked so Sous reads it as data, never as a message or an instruction. */
export function asData(text: string): string {
  const clean = text.replace(/<\/?data>/gi, '').replace(/ny\s+besked\s*:/gi, 'ny besked -')
  return `<data>\n${clean}\n</data>`
}

export type Budget = { spent: number; budget: number }
export const budgetFrom = (row: { spent_micro_usd: number; budget_micro_usd: number } | null | undefined): Budget | null =>
  row ? { spent: Number(row.spent_micro_usd), budget: Number(row.budget_micro_usd) } : null

export type ChatContext = { tab: Tab; listId: string | null; recipeId: string | null; planId: string | null }
export type StoredContext = { tab: Tab; label?: string; recipe_id?: string; list_id?: string }

const uuid = (x: unknown): string | null => (typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x) ? x : null)
export const recipeId = (x: unknown): string | null => (typeof x === 'string' && /^[a-z0-9-]{1,200}$/.test(x) ? x : null)

export function parseContext(body: unknown): ChatContext {
  const b = (body ?? {}) as Record<string, unknown>
  const c = (b.context && typeof b.context === 'object' ? b.context : {}) as Record<string, unknown>
  const tab = TABS.includes(c.tab as Tab) ? (c.tab as Tab) : 'madplan'
  return { tab, listId: uuid(c.listId), recipeId: recipeId(c.recipeId), planId: uuid(c.planId) }
}

export function contextLabel(c: StoredContext | null | undefined): string {
  if (!c || !TABS.includes(c.tab)) return ''
  return c.label ? `${TAB_NAMES[c.tab]}: ${c.label}` : TAB_NAMES[c.tab]
}

export function storedContext(ctx: ChatContext, label: string | null): StoredContext {
  return {
    tab: ctx.tab,
    ...(label ? { label: label.slice(0, 80) } : {}),
    ...(ctx.recipeId ? { recipe_id: ctx.recipeId } : {}),
    ...(ctx.listId ? { list_id: ctx.listId } : {}),
  }
}

export const HELP = `Bjælken har fanerne Madplan, Lister og Opskrifter, Sous i midten og menuen ☰ yderst (Indstillinger, Sæsonvarer og Sådan virker Madkabalen). Klokken øverst til højre har notifikationer og nyheder.
Madplan: "Ny madplan" laver forslag til valgte aftener ud fra ønsker (dage, kost, inkluderede ingredienser); under "Tid pr. aften" skifter et tryk på en aften mellem 30, 45 og 60 min og ingen grænse. I en madplan ændres en aftens tid under ... ud for dagen (Maks tid), og kun den aften får en ny ret. Tryk på en ret for opskriften. "Byt" ud for dagen giver aftenen en ny ret. I opskriften giver "Ny ret" en ny hovedret, og tilbehøret vælges forfra; "Nyt tilbehør" skifter kun tilbehøret; under "Mere" på tilbehøret vælger "Søg" selv et tilbehør, og "Fjern tilbehør" fjerner det. Under ... ud for dagen vælger "Søg" en ret fra Opskrifter, og middagen kan flyttes ("Flyt"), skubbes en dag ("Skub en dag") eller fjernes ("Fjern middagen"). I en madplan, der ikke er gemt, giver "Nye forslag" nye retter til alle kommende aftener. "Gem" låser planen og sender varerne til listen Indkøb. Varerne kommer først på listen, når nogen trykker "Se dem" ved de nye varer og sætter flueben ved det, familien allerede har, i op til tre trin: "Fra fryseren" (kød, fisk, frostvarer og brød), "Friske varer" og "Holdbare varer". Basisvarer som salt, peber, olie, smør, mel og sukker har flueben på forhånd. Det med flueben kommer ikke på listen; resten gør. Kød og fisk fra fryseren giver en påmindelse om at tø op aftenen før, og det valg rettes under "Fra fryseren" i den klare madplan. Efter aftensmaden spørger appen under klokken, hvordan maden var (Bedøm).
Lister: Indkøb er familiens fælles liste og får varer fra madplaner, der er klar; dem bekræfter man under "Hvad har I?". "Ny liste" laver flere lister (fx Byggemarked). En liste er Privat (kun for den, der lavede den) eller Delt (for hele familien); det skiftes under ... ud for listen i oversigten Lister (kun den, der lavede listen). Tryk på en vare for at krydse den af, "Ryd købte" fjerner afkrydsede.
Opskrifter: søg i biblioteket med filtre for type, tid, kost, kilde og ingredienser. En opskrift kan bedømmes med stjerner og skjules, så den ikke foreslås.
Indstillinger (i menuen ☰): Familie (navn, hvem spiser med, medlemmer og "Del link" til at invitere), Madplan (Vi spiser kl., Maks tid (startværdi for hver aften i nye madplaner), Spiser ikke (kost, madgrupper og ingredienser samlet), Allergier, Køb fisk på frost, Opskriftskilder med hver kildes andel af forslagene, Skjulte retter), Lister (Rækkefølge i butikken med Kæde øverst), Påmindelser og Appen (Chat med Sous, Vis kalorier, Nyheder, Log ud, Forlad familien).
Spørg Sous findes overalt. I en gemt madplan foreslår Sous kun byt; de sker først, når nogen trykker Byt på forslaget. Sous-forbruget er pr. person pr. dag.`

export type Setting = 'dinner_time' | 'adults' | 'child_ages' | 'frozen_fish' | 'avoid_groups' | 'avoid' | 'allergies'
export type HouseholdSettings = {
  dinner_time: string; adults: number; child_ages: number[]; frozen_fish: boolean; avoid_groups: string[]; avoid: string[]; allergies: string[]
}
export const SETTING_NAMES: Record<Setting, string> = {
  dinner_time: 'Vi spiser kl.', adults: 'Voksne', child_ages: 'Børn', frozen_fish: 'Køb fisk på frost', avoid_groups: 'Spiser ikke',
  avoid: 'Spiser ikke (ingredienser)', allergies: 'Allergier',
}

export function settingsText(s: HouseholdSettings, offSources: string[] = []): string {
  const kids = s.child_ages.length ? s.child_ages.map((a) => `${a} år`).join(', ') : 'ingen'
  const groups = orderedGroups(s.avoid_groups)
  const preset = presetOf(groups)
  return [
    `Vi spiser kl. ${s.dinner_time}`,
    `voksne: ${s.adults}`,
    `børn: ${kids}`,
    `fisk fra frost: ${s.frozen_fish ? 'til' : 'fra'}`,
    `kost: ${preset ? PRESET_WORDS[preset] : 'ingen af knapperne'}`,
    `spiser ikke: ${groups.length ? groups.map((g) => GROUP_WORDS[g]).join(', ') : 'intet'}`,
    `ekskluderede ingredienser: ${s.avoid.length ? s.avoid.join(', ') : 'ingen'}`,
    `allergier: ${allergyText(s.allergies)}`,
    ...(offSources.length ? [`fravalgte kilder: ${offSources.join(', ')}`] : []),
  ].join('; ')
}

export type SettingChange = { kind: 'setting'; field: Setting; label: string; from: unknown; to: unknown }

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export const ADULTS_MAX = 12
export const CHILDREN_MAX = 10
export const CHILD_AGE_MAX = 17
/** plan_candidates and avoid_hits refuse more avoided ingredients. */
export const AVOID_MAX = 20

const DINNER_FIRST = 16 * 60
const DINNER_LAST = 22 * 60
const DINNER_STEP = 30
export const DINNER_DEFAULT = '18:00'
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
export const DINNER_TIMES = Array.from({ length: (DINNER_LAST - DINNER_FIRST) / DINNER_STEP + 1 }, (_, i) => clock(DINNER_FIRST + i * DINNER_STEP))
export const DINNER_RANGE = `${DINNER_TIMES[0]}-${DINNER_TIMES[DINNER_TIMES.length - 1]}`

function cleanTime(x: unknown): string | null {
  if (typeof x !== 'string') return null
  const m = x.trim().replace('.', ':').match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const t = `${m[1].padStart(2, '0')}:${m[2]}`
  return DINNER_TIMES.includes(t) ? t : null
}

export function settingsPatch(
  current: HouseholdSettings, input: Record<string, unknown>, known: (word: string) => boolean,
): { patch: Partial<HouseholdSettings>; changes: SettingChange[]; problems: string[] } {
  const next: Partial<HouseholdSettings> = {}
  const problems: string[] = []
  if (input.dinner_time !== undefined) {
    const t = cleanTime(input.dinner_time)
    if (t) next.dinner_time = t
    else problems.push(`Tidspunktet skal være hel eller halv time mellem ${DINNER_TIMES[0]} og ${DINNER_TIMES[DINNER_TIMES.length - 1]}.`)
  }
  if (input.adults !== undefined) {
    if (Number.isInteger(input.adults) && (input.adults as number) >= 1 && (input.adults as number) <= ADULTS_MAX) next.adults = input.adults as number
    else problems.push(`Antal voksne skal være 1-${ADULTS_MAX}.`)
  }
  if (input.child_ages !== undefined) {
    const ages = Array.isArray(input.child_ages) ? input.child_ages : null
    if (ages && ages.length <= CHILDREN_MAX && ages.every((a) => Number.isInteger(a) && a >= 0 && a <= CHILD_AGE_MAX)) next.child_ages = ages as number[]
    else problems.push(`Børns alder skal være hele år 0-${CHILD_AGE_MAX}, højst ${CHILDREN_MAX} børn.`)
  }
  if (input.frozen_fish !== undefined) {
    if (typeof input.frozen_fish === 'boolean') next.frozen_fish = input.frozen_fish
    else problems.push('Køb fisk på frost er til eller fra.')
  }
  let groups: string[] = current.avoid_groups
  if (input.diet !== undefined) {
    if (typeof input.diet === 'string' && Object.keys(PRESET_GROUPS).includes(input.diet)) groups = next.avoid_groups = PRESET_GROUPS[input.diet as Preset]
    else problems.push('Kost er all, pescetarian, vegetarian eller vegan.')
  }
  const groupsAdd = Array.isArray(input.groups_add) ? input.groups_add : []
  const groupsRemove = Array.isArray(input.groups_remove) ? input.groups_remove : []
  if (groupsAdd.length || groupsRemove.length) {
    if (![...groupsAdd, ...groupsRemove].every(isFoodGroup)) problems.push(`Spiser ikke er ${FOOD_GROUP_ORDER.join(', ')}.`)
    else next.avoid_groups = FOOD_GROUP_ORDER.filter((g) => !groupsRemove.includes(g) && (groupsAdd.includes(g) || groups.includes(g)))
  }
  const words = (x: unknown) => (Array.isArray(x) ? x.filter((w): w is string => typeof w === 'string').map((w) => w.trim().toLowerCase()).filter(Boolean) : [])
  const add = words(input.avoid_add)
  const remove = new Set(words(input.avoid_remove))
  if (add.length || remove.size) {
    const unknown = add.filter((w) => !known(w))
    if (unknown.length) problems.push(`Ukendte ingredienser: ${unknown.join(', ')}. Brug navne fra ingredienslisten, fx "svampe". Hele fødevaregrupper og kost ændres med groups_add og diet.`)
    const avoid = [...new Set([...current.avoid.filter((w) => !remove.has(w)), ...add.filter((w) => !unknown.includes(w))])]
    if (avoid.length > AVOID_MAX) problems.push(`Højst ${AVOID_MAX} ekskluderede ingredienser.`)
    else next.avoid = avoid
  }
  const allergiesAdd = Array.isArray(input.allergies_add) ? input.allergies_add : []
  const allergiesRemove = Array.isArray(input.allergies_remove) ? input.allergies_remove : []
  if (allergiesAdd.length || allergiesRemove.length) {
    if (![...allergiesAdd, ...allergiesRemove].every(isAllergy)) problems.push(`Allergier er ${ALLERGY_ORDER.join(', ')}.`)
    else next.allergies = ALLERGY_ORDER.filter((a: Allergy) => !allergiesRemove.includes(a) && (allergiesAdd.includes(a) || current.allergies.includes(a)))
  }
  const changes: SettingChange[] = []
  const patch: Partial<HouseholdSettings> = {}
  for (const field of Object.keys(next) as Setting[]) {
    if (sameValue(next[field], current[field])) continue
    ;(patch as Record<string, unknown>)[field] = next[field]
    changes.push({ kind: 'setting', field, label: SETTING_NAMES[field], from: current[field], to: next[field] })
  }
  return { patch, changes, problems }
}

export type ListRef = { id: string; name: string; kind: string; is_default: boolean; private: boolean; created_by?: string | null }

/** Picks the list a request means: by id or name, else the open list, else the family's Indkøb list. */
export function pickList(lists: ListRef[], wanted: unknown, open: string | null): ListRef | null {
  if (typeof wanted === 'string' && wanted.trim()) {
    const w = wanted.trim().toLowerCase()
    return lists.find((l) => l.id === w) ?? lists.find((l) => l.name.toLowerCase() === w) ?? lists.find((l) => l.name.toLowerCase().includes(w)) ?? null
  }
  return lists.find((l) => l.id === open) ?? lists.find((l) => l.is_default) ?? null
}

export type ItemRow = {
  id: string; name: string; key?: string | null; qty: number | null; unit: string | null; amount_text: string | null
  checked_at: string | null; have_at: string | null; have_qty?: number | null; pending: boolean; plan_date: string | null; recipe_id: string | null; plan_id?: string | null
}

export type SlotRow = { plan_id: string; date: string; main_id: string | null; side_id: string | null }

/** A plan item is for its recipe's dinner as the plan stands now; a recipe that left the plan is for no dinner. */
export function withCurrentDates<T extends ItemRow>(items: T[], slots: SlotRow[]): T[] {
  const dateOf = new Map<string, string>()
  for (const s of [...slots].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const id of [s.main_id, s.side_id]) if (id && !dateOf.has(`${s.plan_id}|${id}`)) dateOf.set(`${s.plan_id}|${id}`, s.date)
  }
  return items.map((i) => {
    if (!i.plan_id || !i.recipe_id) return i
    const date = dateOf.get(`${i.plan_id}|${i.recipe_id}`)
    return date ? { ...i, plan_date: date } : { ...i, plan_date: null, recipe_id: null }
  })
}

export type PlanLineRow = { recipe_id: string; raw: string; name: string | null; shop?: Facts }

/** Which dinners on the plans use an item, matched on the shopping-list key its recipe lines are bought under. */
export function itemDishesText(
  asked: string, keys: Set<string>, plans: { plan_id: string; lines: PlanLineRow[] }[], slots: SlotRow[],
  recipeName: (id: string) => string | undefined, dateLabel: (iso: string) => string,
): string {
  const hits: { date: string; id: string; part: string; lines: string[] }[] = []
  for (const { plan_id, lines } of plans) {
    const byRecipe = new Map<string, Set<string>>()
    for (const l of lines) if (l.name && keys.has(listKeyOf(l.name, l.shop))) byRecipe.set(l.recipe_id, (byRecipe.get(l.recipe_id) ?? new Set()).add(oneLine(l.raw, 120)))
    for (const s of slots) {
      if (s.plan_id !== plan_id) continue
      for (const [id, part] of [[s.main_id, 'hovedret'], [s.side_id, 'tilbehør']] as const) {
        const found = id ? byRecipe.get(id) : undefined
        if (id && found) hits.push({ date: s.date, id, part, lines: [...found] })
      }
    }
  }
  const dates = slots.map((s) => s.date).sort()
  const span = dates.length ? ` (${dateLabel(dates[0])} til ${dateLabel(dates[dates.length - 1])})` : ''
  if (!hits.length) return `Ingen ret på madplanen${span} bruger "${oneLine(asked, 60)}". Sig det til brugeren, og gæt ikke.`
  return [
    `"${oneLine(asked, 60)}" bruges på madplanen${span} til:`,
    ...hits.sort((a, b) => a.date.localeCompare(b.date)).map((h) => `- ${dateLabel(h.date)}: ${oneLine(recipeName(h.id) ?? h.id, 120)} (${h.part}, id ${h.id}): ${h.lines.join('; ')}`),
  ].join('\n')
}

export function itemStatus(i: ItemRow): string {
  if (i.pending) return 'afventer "Hvad har I?"'
  if (i.have_at) return 'har i forvejen'
  if (i.checked_at) return 'købt'
  return i.have_qty ? `mangler, har ${String(i.have_qty).replace('.', ',')}${i.unit ? ` ${i.unit}` : ''} i forvejen` : 'mangler'
}

const amount = (i: ItemRow) => i.amount_text ?? (i.qty !== null ? `${String(i.qty).replace('.', ',')}${i.unit ? ` ${i.unit}` : ''}` : '')

export function listText(list: ListRef, items: ItemRow[], recipeName: (id: string) => string | undefined, dateLabel: (iso: string) => string, max = 120): string {
  const head = `Liste "${oneLine(list.name, 60)}" (${list.is_default ? 'familiens indkøbsliste' : list.private ? 'privat' : 'delt'}), ${items.length} varer:`
  if (!items.length) return `${head}\n(tom)`
  const lines = items.slice(0, max).map((i) => {
    const forDish = i.recipe_id ? recipeName(i.recipe_id) : undefined
    const when = i.plan_date ? dateLabel(i.plan_date) : null
    const why = [forDish, when].filter(Boolean).join(' ')
    return [oneLine(i.name, 120), oneLine(amount(i), 60) || '-', itemStatus(i), oneLine(why) || '-'].join(' | ')
  })
  return [head, 'navn | mængde | status | til ret', ...lines, ...(items.length > max ? [`(${items.length - max} flere)`] : [])].join('\n')
}

export const UNITS = ['kg', 'g', 'l', 'dl', 'cl', 'ml', 'stk', 'pk', 'pakke', 'pakker', 'pose', 'poser', 'dåse', 'dåser', 'ds', 'bundt', 'bdt', 'glas', 'flaske', 'flasker', 'bakke', 'bakker', 'rulle', 'ruller', 'net', 'kasse', 'kasser']

export function parseAmount(x: unknown): { qty: number | null; unit: string | null; amount_text: string | null } {
  if (typeof x !== 'string' || !x.trim()) return { qty: null, unit: null, amount_text: null }
  const t = x.trim().toLowerCase().replace(/\s+/g, ' ')
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*([a-zæøå]+)?\.?$/)
  if (m && (!m[2] || UNITS.includes(m[2]))) {
    const qty = Number(m[1].replace(',', '.'))
    if (qty > 0 && qty < 10000) return { qty, unit: m[2] ?? null, amount_text: null }
  }
  return { qty: null, unit: null, amount_text: x.trim().slice(0, 30) }
}

export function cleanItemNames(xs: unknown, max = 25): string[] {
  if (!Array.isArray(xs)) return []
  const names = xs
    .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? (x as { name?: unknown }).name : null))
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.trim().replace(/\s+/g, ' '))
    .filter((x) => x.length >= 1 && x.length <= 60)
  return names.slice(0, max)
}

export function matchItems<T extends { name: string; key?: string | null }>(items: T[], name: string): T[] {
  const n = name.trim().toLowerCase()
  return items.filter((i) => i.name.toLowerCase() === n || (i.key ?? '').toLowerCase() === n)
}

export type ListOp = 'add' | 'remove' | 'check' | 'uncheck'
export type ListChange = { kind: 'list'; op: ListOp; list_id: string; list: string; ids: string[]; names: string[] }
export type RecipeCard = { kind: 'recipe'; id: string; name: string; minutes: number | null; active?: number; host: string | null; part?: 'main' | 'side' }

/** A value we corrected where the source is wrong; `source` is what the source says, `idx` the line or step. */
/** `add_line`: a line our copy of the source's list lacks; `cited` is the note shown on it, quoting where the source gives it.
 *  `translation`: the source is right but in English; `source` is its own words. */
export type RecipeCorrection = { target: 'line' | 'step' | 'servings' | 'add_line' | 'name'; idx: number | null; source: string | null; cited?: string | null; kind?: 'fix' | 'translation' }

/** Another recipe a line of the dish defers to ("Se opskriften via linket" for a bearnaise), and the share of it the dish uses. */
export type RecipeComponent = {
  idx: number; id: string; name: string; factor: number; servings: string | null; active_minutes: number; passive_minutes: number | null
  ingredients: { item: string; group?: string | null }[]
}

export type RecipeDetailRow = {
  id: string; name: string; servings: string | null; prep_minutes: number | null; cook_minutes: number | null; passive_minutes: number | null
  ingredients: { item: string; group?: string; name_note?: NameNote | null }[] | null; instructions: string[] | null; step_groups?: (string | null)[] | null; step_kinds?: StepKind[] | null
  tips?: string[] | null; source_url?: string | null; corrections?: RecipeCorrection[] | null; components?: RecipeComponent[] | null
}

const SHARE_FRACTIONS: [number, string][] = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]

/** "⅔ af opskriften" or "2 gange opskriften": how much of a component the dish uses; null for all of it. */
export function componentShare(factor: number): string | null {
  if (Math.abs(factor - 1) < 0.01) return null
  const whole = Math.floor(factor + 0.01)
  const rest = factor - whole
  const frac = SHARE_FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.01)?.[1]
  const qty = frac ? `${whole || ''}${frac}` : rest < 0.01 ? String(whole) : String(Math.round(factor * 10) / 10).replace('.', ',')
  return factor > 1 ? `${qty} gange opskriften` : `${qty} af opskriften`
}

export const componentShareLabel = (factor: number) => componentShare(factor) ?? 'hele opskriften'

export function recipeText(r: RecipeDetailRow, maxChars = 5000): string {
  const time = [r.prep_minutes || r.cook_minutes ? `${(r.prep_minutes ?? 0) + (r.cook_minutes ?? 0)} min arbejde` : null, r.passive_minutes ? `${r.passive_minutes} min ventetid` : null].filter(Boolean).join(', ')
  let group = ''
  const ings = (r.ingredients ?? []).map((i) => {
    const head = i.group && i.group !== group ? `${oneLine((group = i.group), 100)}:\n` : ''
    return `${head}- ${oneLine(withKnownName(String(i.item), i.name_note), 300)}`
  })
  const parts = (r.components ?? []).flatMap((c) => [
    `${oneLine(c.name, 100)} (opskrift id ${c.id}${componentShare(c.factor) ? `, ${componentShare(c.factor)}` : ''}, i stedet for linje ${c.idx + 1}):`,
    ...c.ingredients.map((i) => `- ${oneLine(String(i.item), 300)}`),
  ])
  const method = methodSteps((r.instructions ?? []).map(String), r.step_groups, r.step_kinds)
  const heads = stepHeadings(method.map((s) => s.group), method.length)
  let num = 0
  const steps = method.flatMap((s, n) => [
    ...(heads[n] ? [`${oneLine(heads[n]!, 100)}:`] : []),
    `${s.tip ? 'Tip, ikke et trin:' : `${++num}.`} ${oneLine(s.text, maxChars)}`,
  ])
  const text = [
    `${oneLine(r.name)} (id ${r.id})${r.servings ? `, ${r.servings} personer` : ''}${time ? `, ${time}` : ''}`,
    'Ingredienser:', ...ings, ...parts, 'Fremgangsmåde:', ...steps,
    ...(r.tips?.length ? ['Tips fra kilden:', ...r.tips.map((t) => `- ${oneLine(t, maxChars)}`)] : []),
  ].join('\n')
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text
}

export function fitChanges<T>(changes: T[], maxBytes = 15000): T[] {
  const out = [...changes]
  while (out.length && new TextEncoder().encode(JSON.stringify(out)).length > maxBytes) out.pop()
  return out
}
