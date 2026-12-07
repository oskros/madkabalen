import {
  capitalise, cleanItemNames, listText, matchItems, parseAmount, pickList, recipeText, settingsPatch,
  type HouseholdSettings, type ItemRow, type ListChange, type ListOp, type ListRef, type RecipeCard, type RecipeDetailRow, type SettingChange,
} from './context.ts'
import { cleanHost, cleanWords, dateLabel, hostOf, timeFact, type Dish, type Found, type Part } from './logic.ts'
import { allergyOrder } from './allergies.ts'
import { avoidsAll, foodGroupOrder, presetGroups } from './diet.ts'

type Res = { data: unknown; error: { message: string } | null }
type Query = PromiseLike<Res> & Record<string, (...args: unknown[]) => Query>
export type Db = { from(table: string): Query; rpc(fn: string, args?: Record<string, unknown>): PromiseLike<Res> }

export type Extra = ListChange | SettingChange | RecipeCard

const FOUND = 12
const MAX_CARDS = 6
const FISH = /fisk|laks|torsk|rejer|reje|tun\b|makrel|sild|rødspætte|muslinger|skaldyr|krabbe|ansjos|hummer|kulmule|sej\b|rogn|blæksprutte/
const MEAT = /kylling|kalkun|\band\b|svin|gris|flæsk|bacon|skinke|pølse|chorizo|okse|kalv|\blam\b|lamme|kød(?!fri)/
const MEAL_TYPES = ['main', 'side', 'dessert', 'appetizer', 'other']
const listParam = { type: 'string', description: 'Listens navn. Udelad for den åbne liste, ellers Indkøb.' }

export const APP_TOOLS = [
  {
    name: 'find_recipes',
    description: `Søg i hele opskriftsbiblioteket for at vise familien opskrifter (ikke til at bytte på madplanen; brug search_recipes til det). Returnerer op til ${FOUND} linjer: id | navn | kilde | tid | kost | type | proteiner. Skjulte opskrifter, ekskluderede ingredienser og fravalgte kilder er udeladt.`,
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Ét ord eller en kort frase i navn eller tags, fx "laks", "wok", "lasagne". Udelad hvis kun ingredienser, tid eller kost betyder noget.' },
        ingredients: { type: 'array', items: { type: 'string' }, description: 'Højst 4 ingrediensnavne, som alle skal indgå, fx ["kylling", "kokosmælk"].' },
        meal_type: { type: 'string', enum: MEAL_TYPES, description: 'main = hovedret (standard), side = tilbehør, dessert, appetizer = forret, other = andet' },
        max_minutes: { type: 'integer', description: 'Højeste samlede tid i minutter, uden forberedelse dagen før' },
        vegetarian: { type: 'boolean' },
        vegan: { type: 'boolean' },
        pescetarian: { type: 'boolean', description: 'Kun fisk eller skaldyr og intet kød' },
        source: { type: 'string', description: 'Kun fra denne kilde, fx valdemarsro.dk' },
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
    description: 'Læs en liste: varer med mængde, status (mangler, købt, har i forvejen, afventer) og hvilken ret og dato de er til. Viser også navnene på alle familiens lister, som brugeren kan se.',
    input_schema: { type: 'object', properties: { list: listParam }, additionalProperties: false },
  },
  {
    name: 'add_list_items',
    description: 'Tilføj varer til en liste. Varer der allerede mangler på listen springes over.',
    input_schema: {
      type: 'object',
      properties: {
        list: listParam,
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
      properties: { list: listParam, names: { type: 'array', items: { type: 'string' }, maxItems: 25 } },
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
        list: listParam,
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
        dinner_time: { type: 'string', description: 'Vi spiser kl., TT:MM i hele eller halve timer, 15:00-22:00' },
        adults: { type: 'integer', minimum: 1, maximum: 12 },
        child_ages: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 17 }, description: 'Alle børns alder i år, hele listen' },
        frozen_fish: { type: 'boolean', description: 'Fisk fra frost' },
        diet: {
          type: 'string', enum: ['all', 'pescetarian', 'vegetarian', 'vegan'],
          description: 'Kost-knap, sætter hele Spiser ikke: all = intet, pescetarian = rødt kød, fjerkræ og svinekød, vegetarian = også fisk og skaldyr, vegan = alle grupper. groups_add og groups_remove ændrer bagefter enkelte grupper, fx vegan og groups_remove honey.',
        },
        groups_add: { type: 'array', items: { type: 'string', enum: [...foodGroupOrder] }, description: 'Spiser ikke: fisk, skaldyr, rødt kød, fjerkræ, svinekød, mælkeprodukter, æg, honning' },
        groups_remove: { type: 'array', items: { type: 'string', enum: [...foodGroupOrder] } },
        avoid_add: { type: 'array', items: { type: 'string' }, description: 'Enkelte ingredienser der skal ekskluderes, fx "svampe". Nødder, jordnødder, ost, svampe, kål, bær, løg, chili og bønner dækker alle slags.' },
        avoid_remove: { type: 'array', items: { type: 'string' } },
        allergies_add: { type: 'array', items: { type: 'string', enum: [...allergyOrder] }, description: 'Allergier: gluten, skaldyr (krebsdyr), æg, fisk, jordnødder, soja, mælk, nødder, selleri, sennep, sesam, lupin, bløddyr' },
        allergies_remove: { type: 'array', items: { type: 'string', enum: [...allergyOrder] } },
      },
      additionalProperties: false,
    },
  },
]

export const APP_TOOL_NAMES = new Set(APP_TOOLS.map((t) => t.name))

type BrowseRow = {
  id: string; name: string; source_url: string | null; active_minutes: number | null; passive_minutes?: number | null; proteins: string[] | null; heroes?: string[] | null
  is_vegetarian: boolean | null; is_vegan: boolean | null; meal_type: string | null
}

function pescetarian(r: BrowseRow): boolean {
  const text = `${r.name} ${(r.proteins ?? []).join(' ')}`.toLowerCase()
  return FISH.test(text) && !MEAT.test(text)
}

export type AppEnv = {
  db: Db
  userId: string
  householdId: string
  openListId: string | null
  household: HouseholdSettings
  offSources: string[]
  found: Map<string, Found>
  now?: () => string
}

export function appTools(env: AppEnv) {
  const { db } = env
  const extras: Extra[] = []
  type Known = { name: string; minutes: number | null; host: string | null; part: Part | null }
  const known = new Map<string, Known>()
  const lookup = (id: string): Known | undefined => {
    const f = env.found.get(id)
    return known.get(id) ?? (f ? { name: f.dish.name, minutes: f.dish.total ?? f.dish.minutes, host: f.dish.host, part: f.part } : undefined)
  }
  const now = env.now ?? (() => new Date().toISOString())
  const remember = (r: Known & { id: string }, dish?: Dish) => {
    known.set(r.id, r)
    if (dish && r.part && !env.found.has(r.id)) env.found.set(r.id, { dish, part: r.part })
  }

  const must = async <T>(q: PromiseLike<Res>): Promise<T> => {
    const { data, error } = await q
    if (error) throw new Error(error.message)
    return data as T
  }

  let hidden: Set<string> | null = null
  const hiddenIds = async () => {
    hidden ??= new Set((await must<{ recipe_id: string }[]>(db.from('household_hidden_recipes').select('recipe_id'))).map((r) => r.recipe_id))
    return hidden
  }

  const findRecipes = async (input: Record<string, unknown>): Promise<string> => {
    const query = typeof input.query === 'string' && input.query.trim().length >= 2 ? input.query.trim().toLowerCase().slice(0, 40) : null
    const ingredients = cleanWords(input.ingredients, 4)
    const mealType = MEAL_TYPES.includes(input.meal_type as string) ? (input.meal_type as string) : 'main'
    const maxMinutes = Number.isInteger(input.max_minutes) && (input.max_minutes as number) >= 5 ? Math.min(input.max_minutes as number, 600) : null
    const source = cleanHost(input.source)
    if (source && env.offSources.includes(source)) return `Familien har slået ${source} fra i Indstillinger.`
    const rows = await must<BrowseRow[]>(db.rpc('browse_recipes', {
      p_query: query, p_ingredients: ingredients.length ? ingredients : null, p_source: source, p_meal_type: mealType, p_max_minutes: maxMinutes,
      p_vegetarian: input.vegetarian === true || avoidsAll(env.household.avoid_groups, presetGroups.vegetarian),
      p_vegan: input.vegan === true || avoidsAll(env.household.avoid_groups, presetGroups.vegan), p_sort: 'suggested', p_limit: 60,
    }))
    const skip = await hiddenIds()
    const off = new Set(env.offSources)
    const pool = (rows ?? []).filter((r) => !skip.has(r.id) && !off.has(hostOf(r.source_url) ?? '')).slice(0, 40)
    const blocked = new Set(pool.length ? await must<string[]>(db.rpc('avoid_hits', { p_ids: pool.map((r) => r.id), p_avoid: null })) : [])
    const hits = pool
      .filter((r) => !blocked.has(r.id))
      .filter((r) => input.pescetarian !== true || pescetarian(r))
      .slice(0, FOUND)
    if (!hits.length) return 'Ingen opskrifter passede. Prøv et andet eller færre ord, eller løsn et krav.'
    return hits.map((r) => {
      const part: Part | null = r.meal_type === 'main' || r.meal_type === 'side' ? r.meal_type : null
      const host = hostOf(r.source_url)
      const minutes = r.active_minutes || null
      const total = minutes ? minutes + (r.passive_minutes ?? 0) : null
      const veg = Boolean(r.is_vegetarian)
      const vegan = Boolean(r.is_vegan)
      const pesc = !veg && pescetarian(r)
      remember({ id: r.id, name: r.name, minutes: total, host, part }, { id: r.id, name: r.name, host, minutes, total, proteins: r.proteins ?? [], vegetarian: veg, vegan, pescetarian: pesc })
      const diet = vegan ? 'vegansk' : veg ? 'vegetar' : pesc ? 'pescetar' : '-'
      return [r.id, r.name, host ?? '?', timeFact(minutes, total) ?? '? min', diet, part === 'side' ? 'tilbehør' : part === 'main' ? 'hovedret' : r.meal_type ?? '-', (r.proteins ?? []).slice(0, 3).join(', ') || '-'].join(' | ')
    }).join('\n')
  }

  const showRecipes = (input: Record<string, unknown>): { text: string; error: boolean } => {
    const ids = Array.isArray(input.ids) ? input.ids.filter((x): x is string => typeof x === 'string') : []
    const shown = new Set(extras.filter((e): e is RecipeCard => e.kind === 'recipe').map((e) => e.id))
    const unknown: string[] = []
    for (const id of ids) {
      const r = lookup(id)
      if (!r) {
        unknown.push(id)
        continue
      }
      if (shown.has(id) || shown.size >= MAX_CARDS) continue
      shown.add(id)
      extras.push({ kind: 'recipe', id, name: r.name, minutes: r.minutes, host: r.host, ...(r.part ? { part: r.part } : {}) })
    }
    if (unknown.length && unknown.length === ids.length) return { text: 'Ukendte id\'er. Brug id\'er fra en søgning.', error: true }
    return { text: unknown.length ? `Vist. Ukendte id'er blev sprunget over: ${unknown.join(', ')}` : 'Vist.', error: false }
  }

  const recipeDetails = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const id = typeof input.id === 'string' && /^[a-z0-9-]{1,200}$/.test(input.id) ? input.id : null
    if (!id) return { text: 'Angiv et opskrifts-id.', error: true }
    const r = await must<(RecipeDetailRow & { meal_type: string | null }) | null>(
      db.from('recipes').select('id, name, servings, prep_minutes, cook_minutes, passive_minutes, ingredients, instructions, source_url, meal_type').eq('id', id).maybeSingle(),
    )
    if (!r) return { text: 'Opskriften findes ikke.', error: true }
    if (!lookup(id)) {
      const part: Part | null = r.meal_type === 'main' || r.meal_type === 'side' ? r.meal_type : null
      const active = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0)
      known.set(id, { name: r.name, minutes: active ? active + (r.passive_minutes ?? 0) : null, host: hostOf(r.source_url), part })
    }
    return { text: recipeText(r), error: false }
  }

  let lists: ListRef[] | null = null
  const allLists = async () => {
    lists ??= await must<ListRef[]>(db.from('shopping_lists').select('id, name, kind, is_default, private, created_by').is('deleted_at', null).order('position'))
    return lists
  }
  const chosen = async (wanted: unknown): Promise<ListRef | string> => {
    const ls = await allLists()
    const list = pickList(ls, wanted, env.openListId)
    return list ?? `Fandt ingen liste "${String(wanted ?? '')}". Listerne er: ${ls.map((l) => l.name).join(', ') || 'ingen'}.`
  }
  const itemsOf = (listId: string) =>
    must<ItemRow[]>(db.from('list_items').select('id, name, key, qty, unit, amount_text, checked_at, have_at, pending, plan_date, recipe_id').eq('list_id', listId).is('cleared_at', null).order('position'))

  const readList = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
    const items = await itemsOf(list.id)
    const ids = [...new Set(items.map((i) => i.recipe_id).filter((x): x is string => Boolean(x)))].slice(0, 60)
    const names = new Map<string, string>()
    if (ids.length) for (const c of await must<{ id: string; name: string }[]>(db.rpc('recipe_cards', { p_ids: ids }))) names.set(c.id, c.name)
    const all = (await allLists()).map((l) => `${l.name}${l.private ? ' (privat)' : ''}`).join(', ')
    return { text: `Familiens lister: ${all}.\n${listText(list, items, (id) => names.get(id), dateLabel)}`, error: false }
  }

  const record = (op: ListOp, list: ListRef, rows: { id: string; name: string }[]) => {
    if (rows.length) extras.push({ kind: 'list', op, list_id: list.id, list: list.name, ids: rows.map((r) => r.id), names: rows.map((r) => r.name) })
  }

  const addItems = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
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
    }).map((w) => ({ list_id: list.id, name: capitalise(w.name), ...parseAmount(w.amount) }))
    const added = rows.length ? await must<{ id: string; name: string }[]>(db.from('list_items').insert(rows).select('id, name')) : []
    record('add', list, added)
    const parts = [added.length ? `Tilføjet til ${list.name}: ${added.map((a) => a.name).join(', ')}.` : `Intet nyt tilføjet til ${list.name}.`]
    if (already.length) parts.push(`Stod der allerede: ${already.join(', ')}.`)
    return { text: parts.join(' '), error: false }
  }

  const changeItems = async (input: Record<string, unknown>, op: 'remove' | 'check' | 'uncheck'): Promise<{ text: string; error: boolean }> => {
    const list = await chosen(input.list)
    if (typeof list === 'string') return { text: list, error: true }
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
    const verb = op === 'remove' ? 'Fjernet' : op === 'check' ? 'Krydset af' : 'Mangler igen'
    const parts = [changed.length ? `${verb} på ${list.name}: ${[...new Set(changed.map((c) => c.name))].join(', ')}.` : 'Intet ændret.']
    if (unknown.length) parts.push(`Står ikke på listen: ${unknown.join(', ')}.`)
    return { text: parts.join(' '), error: !changed.length && unknown.length > 0 }
  }

  const updateSettings = async (input: Record<string, unknown>): Promise<{ text: string; error: boolean }> => {
    const add = cleanWords(input.avoid_add, 20)
    const ingredients = add.length ? new Set((await must<{ name: string }[]>(db.from('ingredients').select('name').in('name', add))).map((r) => r.name)) : new Set<string>()
    const { patch, changes, problems } = settingsPatch(env.household, input, (w) => ingredients.has(w))
    if (problems.length) return { text: `Ikke gemt. ${problems.join(' ')}`, error: true }
    if (!changes.length) return { text: 'Indstillingerne var allerede sådan.', error: false }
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
    if (name === 'add_list_items') return addItems(input)
    if (name === 'remove_list_items') return changeItems(input, 'remove')
    if (name === 'check_list_items') return changeItems(input, input.checked === false ? 'uncheck' : 'check')
    if (name === 'update_settings') return updateSettings(input)
    return { text: `Ukendt værktøj: ${name}`, error: true }
  }

  return { run, extras }
}
