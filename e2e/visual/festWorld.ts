import type { World } from './world'

export type Row = Record<string, unknown>

export const TYPES: Row[] = [
  ['snacks', 'Snacks', false, true, 'never'], ['forret', 'Forret', true, true, 'never'], ['mellemret', 'Mellemret', true, true, 'never'],
  ['hovedret', 'Hovedret', true, true, 'always'], ['ost', 'Ost', false, false, 'light_main'], ['dessert', 'Dessert', false, true, 'light_main'],
  ['petit_four', 'Petit four', false, false, 'always'],
].map(([course, label, focus, kitchen, heavy], i) => ({
  course, position: i + 1, label, focus_applies: focus, kitchen_applies: kitchen, heavy, max_count: 3,
  needs_category: course === 'ost' ? 'cheese' : null, starch_once: course === 'forret' || course === 'mellemret',
}))

export const NEIGHBOURS: Row[] = [['fransk', 'nordisk'], ['fransk', 'middelhav'], ['mellemoestlig', 'middelhav'], ['amerikansk', 'latin'], ['indisk', 'mellemoestlig']]
  .map(([cuisine, neighbour]) => ({ cuisine, neighbour }))

export const FOCUSES: Row[] = [
  { focus: 'blandet', position: 1, label: 'Blandet', main_proteins: null, vegetarian: false },
  { focus: 'fisk', position: 2, label: 'Fisk og skaldyr', main_proteins: ['fish'], vegetarian: false },
  { focus: 'koed', position: 3, label: 'Kød', main_proteins: ['poultry', 'pork', 'red_meat'], vegetarian: false },
  { focus: 'vegetar', position: 4, label: 'Vegetar', main_proteins: null, vegetarian: true },
]

export const PORTIONS: Row[] = [
  ...['forret', 'mellemret'].flatMap((course) => [['soup', 0.56], ['pasta', 0.8], ['shellfish', 0.5], ['fish', 0.43]].map(([kind, factor]) => ({ course, kind, factor, per_guest: null }))),
  ...TYPES.map((t) => ({ course: t.course, kind: 'split', factor: null, per_guest: null })),
  { course: 'snacks', kind: 'pieces', factor: null, per_guest: 5 },
  { course: 'snacks', kind: 'share', factor: 0.5, per_guest: null },
  { course: 'petit_four', kind: 'pieces', factor: null, per_guest: 2 },
  { course: 'ost', kind: 'batch', factor: null, per_guest: null },
]

export type Dish = { id: string; name: string; heroes: string[]; protein?: string; tyngde?: 'heavy' | 'light'; yield?: string; kind?: string; meal?: string; minutes?: number; pairing?: Row }

export const POOLS: Record<string, Dish[]> = {
  snacks: [
    { id: 'rugchips-rogn', name: 'Rugbrødschips med stenbiderrogn', heroes: ['stenbiderrogn'], protein: 'fish', yield: 'stk' },
    { id: 'graeskar-chips', name: 'Sprøde grønkålschips', heroes: ['grønkål'], yield: 'personer' },
  ],
  forret: [
    { id: 'jomfruhummer-dild', name: 'Jomfruhummer med dildmayo', heroes: ['jomfruhummer', 'dild'], protein: 'fish' },
    { id: 'roeget-laks-rugbroed', name: 'Røget laks på rugbrød med peberrod', heroes: ['røget laks', 'peberrod'], protein: 'fish' },
    { id: 'rodbede-carpaccio', name: 'Rødbedecarpaccio med gedeost', heroes: ['rødbede'] },
  ],
  mellemret: [
    { id: 'kammusling-blomkaal', name: 'Kammuslinger på blomkålspuré', heroes: ['kammusling', 'blomkål'], protein: 'fish' },
    { id: 'fiskesuppe', name: 'Klar fiskesuppe med fennikel', heroes: ['torsk', 'fennikel'], protein: 'fish', kind: 'soup', meal: 'main' },
  ],
  hovedret: [
    { id: 'helstegt-torsk', name: 'Helstegt torsk med sennepssauce', heroes: ['torsk', 'sennep'], protein: 'fish', meal: 'main', minutes: 50 },
    { id: 'pighvar-smoer', name: 'Pighvar med brunet smør og kapers', heroes: ['pighvar'], protein: 'fish', meal: 'main', tyngde: 'heavy' },
  ],
  ost: [
    { id: 'aeblechutney', name: 'Æblechutney med ingefær', heroes: ['æble'] },
    { id: 'knaekbroed', name: 'Knækbrød med frø', heroes: ['solsikkekerner'] },
  ],
  dessert: [
    { id: 'risalamande', name: 'Risalamande med kirsebærsauce', heroes: ['ris', 'mandler'], tyngde: 'heavy' },
    { id: 'citron-fromage', name: 'Citronfromage', heroes: ['citron'] },
    { id: 'havtorn-sorbet', name: 'Havtornsorbet', heroes: ['havtorn'] },
  ],
  petit_four: [
    { id: 'romkugler', name: 'Romkugler', heroes: ['kakao'], tyngde: 'heavy', yield: 'stk' },
    { id: 'marcipan-konfekt', name: 'Marcipankonfekt med pistacie', heroes: ['marcipan'], tyngde: 'heavy', yield: 'stk' },
  ],
}

export const WAITS: Record<string, Row> = {
  'risalamande': { post_prep_minutes: 720, post_prep_note: 'Kog risengrøden, og stil den på køl.' },
  'citron-fromage': { post_prep_minutes: 360, post_prep_note: 'Lav fromagen, og lad den stivne på køl.' },
  'romkugler': { post_prep_minutes: 2 * 1440, post_prep_note: 'Rul romkuglerne, og gem dem i en dåse.' },
  'aeblechutney': { post_prep_minutes: 3 * 1440, post_prep_note: 'Kog chutneyen, og hæld den på glas.' },
  'jomfruhummer-dild': { pre_prep_minutes: 120, pre_prep_note: 'Rør dildmayoen, og lad den trække.' },
  'helstegt-torsk': { pre_prep_minutes: 60, pre_prep_note: 'Tag torsken ud af køleskabet.' },
}


export function candidate(d: Dish, course: string): Row {
  return {
    id: d.id, name: d.name, source_url: `https://www.valdemarsro.dk/${d.id}/`, active_minutes: d.minutes ?? 30, passive_minutes: 0, tags: [], dish_type: [],
    needs_side: false, is_vegetarian: !d.protein, is_vegan: false, proteins: d.protein ? [d.heroes[0]] : [], heroes: d.heroes, season_hits: [], rating: null,
    main_protein: d.protein ?? 'none', off_season: 0, protein_groups: d.protein ? [d.protein] : [],
    pairing: { course_fit: 'classic', menu_match: true, tyngde: d.tyngde ?? 'light', cuisine: 'nordisk', meal_type: d.meal ?? 'appetizer', yield_unit: d.yield ?? null, portion_kind: course !== 'hovedret' ? d.kind ?? null : null, ...d.pairing },
  }
}

function groceryLines(byId: Map<string, Dish>, args: Row, tables: Record<string, Row[]>): Row[] {
  const ids = new Set(tables.menu_courses.filter((c) => c.menu_id === args.p_menu && c.recipe_id).map((c) => String(c.recipe_id)))
  return [...ids].flatMap((id) => byId.get(id)!.heroes.map((h, i) => ({
    recipe_id: id, ingredient_index: i, raw: `200 g ${h}`, name: h, category: ['torsk', 'pighvar', 'jomfruhummer', 'kammusling', 'røget laks', 'stenbiderrogn'].includes(h) ? 'fish' : h === 'dild' ? 'vegetable' : 'other',
    parsed_item: h, parsed_quantity: 200, parsed_unit: 'g', quantity_basis: null, recipe_servings: '4', list_name: h, extra: false, shop: null, buy: null, staple: false,
    fresh: ['torsk', 'pighvar', 'jomfruhummer', 'kammusling', 'dild'].includes(h),
  })))
}

export const MENUS: Row[] = [
  { id: 'm-fars', name: 'Fars 60 år', date: '2027-01-09', serve_at: '18:00:00', people: 12, focus: 'koed', cuisine: null, courses: { forret: 1, hovedret: 1, dessert: 1 }, avoid_groups: [], allergies: [], avoid: [], list_id: null },
  { id: 'm-jul', name: 'Julefrokost', date: '2026-12-05', serve_at: '12:30:00', people: 10, focus: 'blandet', cuisine: 'nordisk', courses: { snacks: 1, forret: 2, hovedret: 1, ost: 1, dessert: 1 }, avoid_groups: [], allergies: [], avoid: [], list_id: null },
]

export function festWorld(w: World, pools: Record<string, Dish[]> = POOLS, menus: Row[] = MENUS) {
  const ALL = Object.values(pools).flat()
  const byId = new Map(ALL.map((d) => [d.id, d]))
  w.rpc.is_admin = true
  Object.assign(w.tables, {
    menus: structuredClone(menus), menu_courses: [], menu_course_types: TYPES, menu_focuses: FOCUSES, course_portion_rules: PORTIONS, cuisine_neighbours: NEIGHBOURS,
  })
  for (const d of ALL) w.tables.recipes.push({ id: d.id, name: d.name, pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: null, post_prep_note: null, ...WAITS[d.id] })
  const week = w.rpc.plan_candidates
  w.rpc.plan_candidates = (args: Row, tables: Record<string, Row[]>) => {
    const course = args.p_course as string | undefined
    if (!course) return typeof week === 'function' ? week(args, tables) : week
    const ids = args.p_ids as string[] | undefined
    return (pools[course] ?? []).filter((d) => !ids || ids.includes(d.id)).map((d) => candidate(d, course))
  }
  w.rpc.menu_grocery_items = (args: Row, tables: Record<string, Row[]>) => groceryLines(byId, args, tables)
}

