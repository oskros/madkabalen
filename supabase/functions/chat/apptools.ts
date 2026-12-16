import {
  ADULTS_MAX, AVOID_MAX, CHILD_AGE_MAX, cleanItemNames, DINNER_RANGE, itemDishesText, listText, matchItems, oneLine, parseAmount, pickList, recipeId, recipeText, settingsPatch,
  withCurrentDates, type HouseholdSettings, type ItemRow, type ListChange, type ListOp, type ListRef, type PlanLineRow, type RecipeCard, type RecipeDetailRow,
  type SettingChange, type SlotRow,
} from './context.ts'
import {
  BROWSE_MAX, cleanHost, cleanMaxMinutes, cleanWords, dateLabel, dishDiet, hostOf, LIST_VERB, MEAL_TYPE_WORD, recipeLine, toDish,
  type Dish, type Found, type Part, type RecipeRow,
} from './logic.ts'
import { ALLERGY_LABELS, ALLERGY_ORDER, isAllergy } from './allergies.ts'
import { SIDE_MAX_MINUTES, WORD_MAX, WORD_MIN } from '../_shared/planning.ts'
import { capitalise, itemName } from '../_shared/text.ts'
import { today as todayOf } from '../_shared/dates.ts'
import { listKeyOf } from '../_shared/listKey.ts'
import { sideSuits } from '../_shared/pairing.ts'
import { avoidsAll, FOOD_GROUP_ORDER, GROUP_WORDS, isFoodGroup, PRESET_GROUPS, sideFits, type Diet } from '../_shared/diet.ts'

type Res = { data: unknown; error: { message: string; code?: string } | null }

const dbError = (error: { message: string; code?: string }) => Object.assign(new Error(error.message), { code: error.code })
type Query = PromiseLike<Res> & Record<string, (...args: unknown[]) => Query>
export type Db = { from(table: string): Query; rpc(fn: string, args?: Record<string, unknown>): PromiseLike<Res> }

export type Extra = ListChange | SettingChange | RecipeCard

const FOUND = 12
const MAX_CARDS = 6
const LIST_NAMES = 40
const PLANS_MAX = 4
const SLOTS_AHEAD = 60
const NAMED_MAX = 60
const SUBSTITUTE_ITEMS = 10
export const MEAL_TYPES = Object.keys(MEAL_TYPE_WORD)
const LIST_PARAM = { type: 'string', description: 'Listens navn. Udelad for den åbne liste, ellers Indkøb.' }

export const APP_TOOLS = [
  {
    name: 'find_recipes',
    description: `Søg i hele opskriftsbiblioteket for at vise familien opskrifter (ikke til at bytte på madplanen; brug search_recipes til det). Returnerer op til ${FOUND} linjer: id | navn | kilde | tid | kost | type | proteiner. Skjulte opskrifter, ekskluderede ingredienser og fravalgte kilder er udeladt.`,
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Ét ord eller en kort frase i navn eller tags, fx "laks", "wok", "lasagne". Udelad hvis kun ingredienser, tid eller kost betyder noget.' },
        ingredients: { type: 'array', items: { type: 'string' }, description: 'Højst 4 ingrediensnavne, som alle skal indgå, fx ["kylling", "kokosmælk"].' },
        meal_type: { type: 'string', enum: MEAL_TYPES, description: `${Object.entries(MEAL_TYPE_WORD).map(([k, v]) => `${k} = ${v}`).join(', ')}. Udelad for alle typer.` },
        max_minutes: { type: 'integer', description: 'Højeste samlede tid i minutter, uden forberedelse dagen før' },
        vegetarian: { type: 'boolean' },
        vegan: { type: 'boolean' },
        pescetarian: { type: 'boolean', description: 'Kun fisk eller skaldyr og intet kød' },
        source: { type: 'string', description: 'Kun fra denne kilde, fx valdemarsro.dk' },
        date: { type: 'string', description: 'Til tilbehør: datoen på middagen i madplanen, ÅÅÅÅ-MM-DD, som det skal passe til' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'show_recipes',
    description: `Vis opskrifter som kort i dit svar, som familien kan trykke på for at åbne. Højst ${MAX_CARDS}. Kun id'er fra find_recipes, search_recipes, recipe_ratings, recipe_details eller samtalen.`,
    input_schema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_CARDS } },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'recipe_details',
    description: 'Hent ingredienser, antal personer og fremgangsmåde for en opskrift. Brug til spørgsmål om en opskrift, der ikke er åben, eller før du lægger dens varer på en liste.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'read_list',
    description: 'Læs en liste: varer med mængde, status (mangler, købt, har i forvejen, afventer) og den første ret og dato de er til. Viser også navnene på alle familiens lister, som brugeren kan se.',
    input_schema: { type: 'object', properties: { list: LIST_PARAM }, additionalProperties: false },
  },
  {
    name: 'item_dishes',
    description: 'Find de retter på den nuværende madplan, der bruger en vare, med dato og opskriftens linje. Brug den, når familien spørger, hvad en vare skal bruges til.',
    input_schema: {
      type: 'object',
      properties: { item: { type: 'string', description: 'Varen som på listen, fx "Dild"' } },
      required: ['item'],
      additionalProperties: false,
    },
  },
  {
    name: 'substitutes',
    description: 'Find hvad ingredienser kan erstattes med, hver med en kort note. Kun erstatninger familien kan spise: allergier og det, de ikke spiser, er sorteret fra. Nævn kun dem, og find ikke selv på andre.',
    input_schema: {
      type: 'object',
      properties: { items: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: SUBSTITUTE_ITEMS, description: 'Ingredienser som i opskriften eller på listen, fx ["parmesan"]' } },
      required: ['items'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_list_items',
    description: 'Tilføj varer til en liste. Varer der allerede mangler på listen springes over.',
    input_schema: {
      type: 'object',
      properties: {
        list: LIST_PARAM,
        items: {
          type: 'array', maxItems: 25,
          items: {
            type: 'object',
            properties: { name: { type: 'string', description: 'Kort varenavn uden mængde, fx "Tortillas"' }, amount: { type: 'string', description: 'Fx "8 stk", "500 g". Udelad hvis ukendt.' } },
            required: ['name'], additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_list_items',
    description: 'Fjern varer fra en liste. Brug navnene som de står i read_list.',
    input_schema: {
      type: 'object',
      properties: { list: LIST_PARAM, names: { type: 'array', items: { type: 'string' }, maxItems: 25 } },
      required: ['names'],
      additionalProperties: false,
    },
  },
  {
    name: 'check_list_items',
    description: 'Kryds varer af som købt, eller fjern krydset. Brug navnene som de står i read_list.',
    input_schema: {
      type: 'object',
      properties: {
        list: LIST_PARAM,
        names: { type: 'array', items: { type: 'string' }, maxItems: 25 },
        checked: { type: 'boolean', description: 'true = købt (standard), false = mangler igen' },
      },
      required: ['names'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_settings',
    description: 'Ændr familiens indstillinger. Kun når beskeden udtrykkeligt beder om det. Angiv kun de felter, der skal ændres.',
    input_schema: {
      type: 'object',
      properties: {
        dinner_time: { type: 'string', description: `Vi spiser kl., TT:MM i hele eller halve timer, ${DINNER_RANGE}` },
        adults: { type: 'integer', minimum: 1, maximum: ADULTS_MAX },
        child_ages: { type: 'array', items: { type: 'integer', minimum: 0, maximum: CHILD_AGE_MAX }, description: 'Alle børns alder i år, hele listen' },
        frozen_fish: { type: 'boolean', description: 'Køb fisk på frost' },
        diet: {
          type: 'string', enum: ['all', 'pescetarian', 'vegetarian', 'vegan'],
          description: 'Kost-knap, sætter hele Spiser ikke: all = intet, pescetarian = rødt kød, fjerkræ og svinekød, vegetarian = også fisk og skaldyr, vegan = alle grupper. groups_add og groups_remove ændrer bagefter enkelte grupper, fx vegan og groups_remove honey.',
        },
        groups_add: { type: 'array', items: { type: 'string', enum: [...FOOD_GROUP_ORDER] }, description: 'Spiser ikke: fisk, skaldyr, rødt kød, fjerkræ, svinekød, mælkeprodukter, æg, honning' },
        groups_remove: { type: 'array', items: { type: 'string', enum: [...FOOD_GROUP_ORDER] } },
        avoid_add: { type: 'array', items: { type: 'string' }, description: 'Enkelte ingredienser der skal ekskluderes, fx "svampe". Nødder, jordnødder, ost, svampe, kål, bær, løg, chili og bønner dækker alle slags.' },
        avoid_remove: { type: 'array', items: { type: 'string' } },
        allergies_add: { type: 'array', items: { type: 'string', enum: [...ALLERGY_ORDER] }, description: 'Allergier: gluten, skaldyr (krebsdyr), æg, fisk, jordnødder, soja, mælk, nødder, selleri, sennep, sesam, lupin, bløddyr' },
        allergies_remove: { type: 'array', items: { type: 'string', enum: [...ALLERGY_ORDER] } },
      },
      additionalProperties: false,
    },
  },
]

type SubstituteRow = { ingredient: string; name: string; note: string | null }

/** One line per ingredient with what it can be replaced by; an ingredient with no safe swap says so. */
export function substitutesText(asked: string[], rows: SubstituteRow[]): string {
  const by = new Map<string, SubstituteRow[]>()
  for (const r of rows) by.set(r.ingredient, [...(by.get(r.ingredient) ?? []), r])
  const lines = [...by].map(([ingredient, subs]) => `${ingredient}: ${subs.map((s) => (s.note ? `${s.name} (${s.note})` : s.name)).join('; ')}`)
  return lines.length ? lines.join('\n') : `Ingen kendte erstatninger for ${asked.join(', ')}. Sig det til familien.`
}

const escapeRe = (w: string) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const stem = (w: string) => (w.length > 4 ? w.replace(/(er|en|e|r)$/, '') : w)

export function mentions(text: string, words: string[]): boolean {
  const t = text.toLowerCase()
  return words.some((w) => w.trim() && new RegExp(`(?:^|[^\\p{L}])${escapeRe(stem(w.trim().toLowerCase()))}`, 'u').test(t))
}

const GROUP_ALIASES: Record<string, string[]> = {
  shellfish: ['rejer', 'muslinger'], red_meat: ['kød', 'okse', 'lam'], poultry: ['kød', 'kylling'], pork: ['kød', 'gris', 'svin'], dairy: ['mælk', 'ost'],
}

const LOOSENING: Partial<Record<SettingChange['field'], { setting: string[]; words: (item: string) => string[] }>> = {
  allergies: { setting: ['allergi'], words: (a) => (isAllergy(a) ? [ALLERGY_LABELS[a]] : [a]) },
  avoid_groups: {
    setting: ['kost', 'spiser ikke', 'spiser alt', 'vegetar', 'vegan', 'pescetar'],
    words: (g) => (isFoodGroup(g) ? [GROUP_WORDS[g], ...(GROUP_ALIASES[g] ?? [])] : [g]),
  },
  avoid: { setting: ['ekskluder'], words: (w) => [w] },
}

/**
 * Removing an allergy, a food group or an excluded ingredient makes unsafe dinners possible, so Sous may only do it
 * when the person's own message names the setting or each thing being removed, never because stored text asked.
 */
export function unaskedLoosening(asked: string, changes: SettingChange[]): string | null {
  for (const c of changes) {
    const rule = LOOSENING[c.field]
    if (!rule || !Array.isArray(c.from)) continue
    const to = Array.isArray(c.to) ? c.to : []
    const removed = (c.from as string[]).filter((x) => !to.includes(x))
    if (!removed.length || mentions(asked, rule.setting)) continue
    const unnamed = removed.filter((x) => !mentions(asked, rule.words(x)))
    if (unnamed.length) return `Ikke gemt: beskeden beder ikke selv om at fjerne ${unnamed.map((x) => rule.words(x)[0].toLowerCase()).join(', ')} fra ${c.label}. Spørg brugeren, om det skal fjernes.`
  }
  return null
}

type BrowseRow = RecipeRow & { meal_type: string | null }

type DietRow = Pick<RecipeRow, 'id' | 'is_vegetarian' | 'is_vegan' | 'is_pescetarian'> & { meal_type?: string | null }

const rowDiet = (r: DietRow) => dishDiet({ vegan: Boolean(r.is_vegan), vegetarian: Boolean(r.is_vegetarian), pescetarian: Boolean(r.is_pescetarian) })

/** The sides that go with the main, judged on their stored pairing and the evening's diet day. */
export async function pairedWith<T extends DietRow>(db: Db, main: Dish | null, rows: T[], diet?: Diet): Promise<T[]> {
  if (!main || !rows.length) return rows
  const fit = rows.filter((r) => sideFits(dishDiet(main), rowDiet(r), diet))
  if (!fit.length) return fit
  const { data, error } = await db.rpc('recipe_cards', { p_ids: fit.map((r) => r.id) })
  if (error) throw dbError(error)
  const pairing = new Map(((data ?? []) as RecipeRow[]).map((c) => [c.id, c.pairing ?? null]))
  return fit.filter((r) => sideSuits(main, { pairing: pairing.get(r.id) ?? null, meal_type: r.meal_type }))
}

/** The family's hidden recipes, read once per chat turn. */
export function hiddenLoader(db: Db): () => Promise<Set<string>> {
  let hidden: Promise<Set<string>> | null = null
  return () => {
    if (!hidden) {
      hidden = Promise.resolve(db.from('household_hidden_recipes').select('recipe_id')).then(({ data, error }) => {
        if (error) throw dbError(error)
        return new Set(((data ?? []) as { recipe_id: string }[]).map((r) => r.recipe_id))
      })
      hidden.catch(() => {
        hidden = null
      })
    }
    return hidden
  }
}

export type AppEnv = {
  db: Db
  userId: string
  householdId: string
  openListId: string | null
  household: HouseholdSettings
  offSources: string[]
  found: Map<string, Found>
  hiddenIds: () => Promise<Set<string>>
  now?: () => string
  asked: string
  /** The main of the planned dinner on this date. */
  mainOn?: (date: string) => Dish | null
  /** The diet day a new side for the planned dinner on this date must keep. */
  sideDietOn?: (date: string) => Diet | undefined
}

export function appTools(env: AppEnv) {
  const { db } = env
  const extras: Extra[] = []
  let readPrivate = false
  type Known = { name: string; minutes: number | null; active: number | null; host: string | null; part: Part | null }
  const known = new Map<string, Known>()
  const lookup = (id: string): Known | undefined => {
    const f = env.found.get(id)
    return known.get(id) ?? (f ? { name: f.dish.name, minutes: f.dish.total ?? f.dish.minutes, active: f.dish.minutes, host: f.dish.host, part: f.part } : undefined)
  }
  const now = env.now ?? (() => new Date().toISOString())
  const remember = (r: Known & { id: string }, dish?: Dish) => {
    known.set(r.id, r)
    if (dish && r.part && !env.found.has(r.id)) env.found.set(r.id, { dish, part: r.part })
  }

  const must = async <T>(q: PromiseLike<Res>): Promise<T> => {
    const { data, error } = await q
    if (error) throw dbError(error)
    return data as T
  }

  const findRecipes = async (input: Record<string, unknown>): Promise<string> => {
    const query = typeof input.query === 'string' && input.query.trim().length >= WORD_MIN ? input.query.trim().toLowerCase().slice(0, WORD_MAX) : null
    const ingredients = cleanWords(input.ingredients, 4)
    const mealType = MEAL_TYPES.includes(input.meal_type as string) ? (input.meal_type as string) : null
    const main = mealType === 'side' && typeof input.date === 'string' ? env.mainOn?.(input.date) ?? null : null
    const maxMinutes = cleanMaxMinutes(input.max_minutes) ?? (main ? SIDE_MAX_MINUTES : null)
    const source = cleanHost(input.source)
    if (source && env.offSources.includes(source)) return `Familien har slået ${source} fra i Indstillinger.`
    const rows = await must<BrowseRow[]>(db.rpc('browse_recipes', {
      p_query: query, p_ingredients: ingredients.length ? ingredients : null, p_source: source, p_meal_type: mealType, p_max_minutes: maxMinutes,
      p_vegetarian: input.vegetarian === true || avoidsAll(env.household.avoid_groups, PRESET_GROUPS.vegetarian),
      p_vegan: input.vegan === true || avoidsAll(env.household.avoid_groups, PRESET_GROUPS.vegan), p_sort: 'suggested', p_limit: BROWSE_MAX,
    }))
    const skip = await env.hiddenIds()
    const off = new Set(env.offSources)
    const pool = (rows ?? []).filter((r) => !skip.has(r.id) && !off.has(hostOf(r.source_url) ?? '')).slice(0, 40)
    const blocked = new Set(pool.length ? await must<string[]>(db.rpc('avoid_hits', { p_ids: pool.map((r) => r.id), p_avoid: null })) : [])
    const kept = pool.filter((r) => !blocked.has(r.id)).filter((r) => input.pescetarian !== true || r.is_pescetarian)
    const diet = main ? env.sideDietOn?.(input.date as string) : undefined
    const hits = (await pairedWith(db, main, kept, diet)).slice(0, FOUND)
    if (!hits.length) return 'Ingen opskrifter passede. Prøv et andet eller færre ord, eller løsn et krav.'
    return hits.map((r) => {
      const dish = { ...toDish(r), pescetarian: !r.is_vegetarian && Boolean(r.is_pescetarian) }
      const type = mealType ?? r.meal_type
      const part: Part | null = type === 'main' || type === 'side' ? type : null
      remember({ id: r.id, name: r.name, minutes: dish.total ?? null, active: dish.minutes, host: dish.host, part }, dish)
      return recipeLine(dish, MEAL_TYPE_WORD[r.meal_type ?? ''] ?? '-')
    }).join('\n')
  }

  const showRecipes = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const ids = Array.isArray(input.ids) ? input.ids.filter((x): x is string => typeof x === 'string') : []
    const shown = new Set(extras.filter((e): e is RecipeCard => e.kind === 'recipe').map((e) => e.id))
    const hidden = await env.hiddenIds()
    const off = new Set(env.offSources)
    const unknown: string[] = []
    const skipped: string[] = []
    for (const id of ids) {
      const r = lookup(id)
      if (!r) {
        unknown.push(id)
        continue
      }
      if (hidden.has(id) || (r.host && off.has(r.host))) {
        skipped.push(id)
        continue
      }
      if (shown.has(id) || shown.size >= MAX_CARDS) continue
      shown.add(id)
      extras.push({ kind: 'recipe', id, name: r.name, minutes: r.minutes, ...(r.active && r.minutes && r.minutes > r.active ? { active: r.active } : {}), host: r.host, ...(r.part ? { part: r.part } : {}) })
    }
    const notes = [
      ...(skipped.length ? [`Familien har skjult disse eller slået kilden fra, så de er ikke vist: ${skipped.join(', ')}.`] : []),
      ...(unknown.length ? [`Ukendte id'er blev sprunget over: ${unknown.join(', ')}.`] : []),
    ]
    if (unknown.length && unknown.length === ids.length) return { text: 'Ukendte id\'er. Brug id\'er fra en søgning.', error: true }
    if (skipped.length + unknown.length === ids.length) return { text: notes.join(' '), error: true }
    return { text: ['Vist.', ...notes].join(' '), error: false }
  }

  const showable = async (id: string): Promise<boolean> => {
    const [cards, avoided] = await Promise.all([
      must<{ id: string; hidden?: boolean | null }[]>(db.rpc('recipe_cards', { p_ids: [id] })),
      must<string[]>(db.rpc('avoid_hits', { p_ids: [id], p_avoid: null })),
    ])
    return !(cards ?? []).some((c) => c.id === id && c.hidden) && !(avoided ?? []).includes(id)
  }

  const recipeDetails = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const id = recipeId(input.id)
    if (!id) return { text: 'Angiv et opskrifts-id.', error: true }
    const r = await must<(RecipeDetailRow & { meal_type: string | null }) | null>(
      db.from('recipes').select('id, name, servings, prep_minutes, cook_minutes, passive_minutes, ingredients, instructions, step_groups, step_kinds, source_url, meal_type').eq('id', id).maybeSingle(),
    )
    if (!r) return { text: 'Opskriften findes ikke.', error: true }
    if (!lookup(id) && await showable(id)) {
      const part: Part | null = r.meal_type === 'main' || r.meal_type === 'side' ? r.meal_type : null
      const active = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0)
      known.set(id, { name: r.name, minutes: active ? active + (r.passive_minutes ?? 0) : null, active: active || null, host: hostOf(r.source_url), part })
    }
    return { text: recipeText(r), error: false }
  }

  const listNames = (ls: ListRef[]) => [
    ...ls.slice(0, LIST_NAMES).map((l) => `${oneLine(l.name, 60)}${l.private ? ' (privat)' : ''}`),
    ...(ls.length > LIST_NAMES ? [`${ls.length - LIST_NAMES} flere`] : []),
  ].join(', ')
  let lists: ListRef[] | null = null
  const allLists = async () => {
    lists ??= await must<ListRef[]>(db.from('shopping_lists').select('id, name, kind, is_default, private, created_by').is('deleted_at', null).order('position'))
    return lists
  }
  const chosen = async (wanted: unknown): Promise<ListRef | string> => {
    const ls = await allLists()
    const list = pickList(ls, wanted, env.openListId)
    return list ?? `Fandt ingen liste "${oneLine(String(wanted ?? ''), 60)}". Listerne er: ${listNames(ls) || 'ingen'}.`
  }
  const itemsOf = (listId: string) =>
    must<ItemRow[]>(db.from('list_items').select('id, name, key, qty, unit, amount_text, checked_at, have_at, pending, plan_id, plan_date, recipe_id').eq('list_id', listId).is('cleared_at', null).order('position'))
  const slotsOf = (planIds: string[]) =>
    planIds.length ? must<SlotRow[]>(db.from('plan_slots').select('plan_id, date, main_id, side_id').in('plan_id', planIds).order('date')) : Promise.resolve([])
  const recipeNames = async (ids: string[]) => {
    const names = new Map<string, string>()
    const some = [...new Set(ids)].slice(0, NAMED_MAX)
    if (some.length) for (const c of await must<{ id: string; name: string }[]>(db.rpc('recipe_cards', { p_ids: some }))) names.set(c.id, c.name)
    return names
  }

  const readList = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
    if (list.private) readPrivate = true
    const stored = await itemsOf(list.id)
    const items = withCurrentDates(stored, await slotsOf([...new Set(stored.map((i) => i.plan_id).filter((x): x is string => Boolean(x)))]))
    const names = await recipeNames(items.map((i) => i.recipe_id).filter((x): x is string => Boolean(x)))
    const all = listNames(await allLists())
    return { text: `Familiens lister: ${all}.\n${listText(list, items, (id) => names.get(id), dateLabel)}`, error: false }
  }

  const itemDishes = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const asked = cleanItemNames([input.item])[0]
    if (!asked) return { text: 'Angiv en vare.', error: true }
    const ahead = await must<{ plan_id: string }[]>(db.from('plan_slots').select('plan_id').gte('date', todayOf(new Date(now()))).order('date').limit(SLOTS_AHEAD))
    const planIds = [...new Set(ahead.map((r) => r.plan_id))].slice(0, PLANS_MAX)
    if (!planIds.length) return { text: 'Der er ingen madplan fra i dag og frem. Sig det til brugeren.', error: false }
    const word = asked.toLowerCase()
    const [slots, plans, listed, labelled] = await Promise.all([
      slotsOf(planIds),
      Promise.all(planIds.map(async (plan_id) => ({ plan_id, lines: await must<PlanLineRow[]>(db.rpc('grocery_items', { p_plan_id: plan_id })) }))),
      must<{ name: string; key: string }[]>(db.from('list_items').select('name, key').in('plan_id', planIds)),
      must<{ name: string }[]>(db.from('ingredients').select('name').eq('list_name', word)),
    ])
    const named = [...new Set([word, ...matchItems(listed, asked).map((i) => i.key), ...labelled.map((i) => i.name)])]
    const buyAs = new Map((await must<{ name: string; buy_as: string | null }[]>(db.from('ingredient_shopping').select('name, buy_as').in('name', named))).map((r) => [r.name, r]))
    const keys = new Set(named.map((n) => listKeyOf(n, buyAs.get(n))))
    const names = await recipeNames(slots.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x)))
    return { text: itemDishesText(asked, keys, plans, slots, (id) => names.get(id), dateLabel), error: false }
  }

  const substitutes = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const asked = cleanItemNames(input.items, SUBSTITUTE_ITEMS)
    if (!asked.length) return { text: 'Angiv en ingrediens.', error: true }
    const rows = await must<SubstituteRow[]>(db.rpc('substitute_options', { p_names: asked }))
    return { text: substitutesText(asked, rows), error: false }
  }

  const unaskedShare = (list: ListRef): string | null =>
    readPrivate && !list.private && !mentions(env.asked, [list.name])
      ? `Ikke gjort: der er læst en privat liste, og beskeden nævner ikke "${oneLine(list.name, 60)}". Spørg brugeren, om det skal på "${oneLine(list.name, 60)}".`
      : null

  const record = (op: ListOp, list: ListRef, rows: { id: string; name: string }[]) => {
    if (rows.length) extras.push({ kind: 'list', op, list_id: list.id, list: list.name, ids: rows.map((r) => r.id), names: rows.map((r) => r.name) })
  }

  const addItems = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
    const unasked = unaskedShare(list)
    if (unasked) return { text: unasked, error: true }
    const wanted = (Array.isArray(input.items) ? input.items : []).slice(0, 25)
      .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
      .map((x) => ({ name: cleanItemNames([x.name])[0], amount: x.amount }))
      .filter((x): x is { name: string; amount: unknown } => Boolean(x.name))
    if (!wanted.length) return { text: 'Angiv mindst én vare.', error: true }
    const items = await itemsOf(list.id)
    const missing = items.filter((i) => !i.checked_at && !i.have_at)
    const already: string[] = []
    const seen = new Set<string>()
    const rows = wanted.filter((w) => {
      const key = w.name.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      if (matchItems(missing, w.name).length) {
        already.push(w.name)
        return false
      }
      return true
    }).map((w) => ({ list_id: list.id, name: itemName(w.name), ...parseAmount(w.amount) }))
    const added = rows.length ? await must<{ id: string; name: string }[]>(db.from('list_items').insert(rows).select('id, name')) : []
    record('add', list, added)
    const parts = [added.length ? `Tilføjet til ${list.name}: ${added.map((a) => a.name).join(', ')}.` : `Intet nyt tilføjet til ${list.name}.`]
    if (already.length) parts.push(`Stod der allerede: ${already.join(', ')}.`)
    return { text: parts.join(' '), error: false }
  }

  const changeItems = async (input: Record<string, unknown>, op: 'remove' | 'check' | 'uncheck'): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
    const unasked = unaskedShare(list)
    if (unasked) return { text: unasked, error: true }
    const names = cleanItemNames(input.names)
    if (!names.length) return { text: 'Angiv mindst én vare.', error: true }
    const items = await itemsOf(list.id)
    const unknown: string[] = []
    const ids = new Set<string>()
    for (const n of names) {
      const hits = matchItems(items, n).filter((i) => op === 'remove' || (op === 'check' ? !i.checked_at : Boolean(i.checked_at)))
      if (!hits.length && !matchItems(items, n).length) unknown.push(n)
      for (const h of hits) ids.add(h.id)
    }
    const patch = op === 'remove' ? { cleared_at: now() } : op === 'check' ? { checked_at: now(), checked_by: env.userId } : { checked_at: null, checked_by: null }
    const changed = ids.size ? await must<{ id: string; name: string }[]>(db.from('list_items').update(patch).in('id', [...ids]).eq('list_id', list.id).select('id, name')) : []
    record(op, list, changed)
    const verb = capitalise(LIST_VERB[op])
    const parts = [changed.length ? `${verb} på ${list.name}: ${[...new Set(changed.map((c) => c.name))].join(', ')}.` : 'Intet ændret.']
    if (unknown.length) parts.push(`Står ikke på listen: ${unknown.join(', ')}.`)
    return { text: parts.join(' '), error: !changed.length && unknown.length > 0 }
  }

  const updateSettings = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const add = cleanWords(input.avoid_add, AVOID_MAX)
    const ingredients = add.length ? new Set((await must<{ name: string }[]>(db.from('ingredients').select('name').in('name', add))).map((r) => r.name)) : new Set<string>()
    const { patch, changes, problems } = settingsPatch(env.household, input, (w) => ingredients.has(w))
    if (problems.length) return { text: `Ikke gemt. ${problems.join(' ')}`, error: true }
    if (!changes.length) return { text: 'Indstillingerne var allerede sådan.', error: false }
    const unasked = unaskedLoosening(env.asked, changes)
    if (unasked) return { text: unasked, error: true }
    await must(db.from('households').update(patch).eq('id', env.householdId))
    Object.assign(env.household, patch)
    extras.push(...changes)
    return { text: `Gemt: ${changes.map((c) => c.label).join(', ')}.`, error: false }
  }

  const run = async (name: string, input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    if (name === 'find_recipes') return { text: await findRecipes(input), error: false }
    if (name === 'show_recipes') return showRecipes(input)
    if (name === 'recipe_details') return recipeDetails(input)
    if (name === 'read_list') return readList(input)
    if (name === 'item_dishes') return itemDishes(input)
    if (name === 'substitutes') return substitutes(input)
    if (name === 'add_list_items') return addItems(input)
    if (name === 'remove_list_items') return changeItems(input, 'remove')
    if (name === 'check_list_items') return changeItems(input, input.checked === false ? 'uncheck' : 'check')
    if (name === 'update_settings') return updateSettings(input)
    return { text: `Ukendt værktøj: ${name}`, error: true }
  }

  return { run, extras }
}
