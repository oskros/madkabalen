import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gaps, type Pairing } from '../../supabase/functions/_shared/pairing'
import { sideFits, type Diet } from '../../supabase/functions/_shared/diet'

export const MOCK_URL = 'https://visual-mock.supabase.co'
export const MOCK_KEY = 'sb_publishable_visual_mock'
export const STORAGE_KEY = 'sb-visual-mock-auth-token'

/** Wednesday of ISO week 50, before dinner, so Monday and Tuesday are waiting for a rating. */
export const NOW = new Date('2026-12-09T15:00:00Z')
const LATER = '2027-12-09T15:00:00Z'

export const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'visual@example.test',
  app_metadata: { provider: 'google' },
  user_metadata: { full_name: 'Anna Visuel' },
  created_at: '2026-10-01T10:00:00Z',
}

const b64 = (v: unknown) => btoa(JSON.stringify(v)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const exp = Math.floor(Date.parse(LATER) / 1000)
const ACCESS_TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', exp })}.visual`

export const SESSION = { access_token: ACCESS_TOKEN, token_type: 'bearer', expires_in: 31536000, expires_at: exp, refresh_token: 'visual-refresh', user: USER }

type Row = Record<string, unknown>
export type Rpc = Row | Row[] | string | number | boolean | null | ((args: Row, tables: Record<string, Row[]>) => unknown)
/** `defaults` fills the columns the database would default on insert, per table; `files` holds Storage objects by bucket and path. */
export type World = { signedIn: boolean; session: typeof SESSION; tables: Record<string, Row[]>; rpc: Record<string, Rpc>; image: (path: string) => string; defaults?: Record<string, Row>; files?: Record<string, { body: string | Uint8Array; type: string }> }

/** The line_lead_words rows the migration loads, from the app's snapshot of its CSV. */
const LEAD_WORDS = readFileSync(fileURLToPath(new URL('../../src/fixtures/line_lead_words.csv', import.meta.url)), 'utf8')
  .trim().split('\n').slice(1).map((r) => r.split(','))
  .map(([word, optional]) => ({ word, optional: optional === 'true' }))

/** The line_modifier_words rows, from the app's snapshot. */
const MODIFIER_WORDS = readFileSync(fileURLToPath(new URL('../../src/fixtures/line_modifier_words.csv', import.meta.url)), 'utf8')
  .trim().split('\n').slice(1).map((r) => r.split(','))
  .map(([word, kind]) => ({ word, kind }))

const HOUSEHOLD = {
  id: 'h-visual', name: 'Familien Visuel', servings: 4, adults: 2, child_ages: [6, 9], avoid_groups: [], avoid: ['koriander'], allergies: [],
  source_weights: {}, invite_code: 'KAB123', invite_expires_at: LATER, llm_enabled: true, frozen_fish: false, dinner_time: '17:30:00',
  max_minutes: 45, store_order: null, store_chain: null,
}

const chain = (id: string, name: string, sort: number, store_order: string[]): Row => ({ id, name, sort, store_order })

const STORE_CHAINS: Row[] = [
  chain('netto', 'Netto', 1, ['produce', 'meat', 'bread', 'pantry', 'chilled', 'frozen', 'household', 'drinks']),
  chain('rema', 'Rema 1000', 2, ['produce', 'bread', 'meat', 'chilled', 'pantry', 'frozen', 'drinks', 'household']),
  chain('lidl', 'Lidl', 3, ['produce', 'bread', 'meat', 'chilled', 'pantry', 'frozen', 'household', 'drinks']),
  chain('fotex', 'Føtex', 4, ['produce', 'bread', 'meat', 'chilled', 'pantry', 'frozen', 'drinks', 'household']),
  chain('bilka', 'Bilka', 5, ['bread', 'produce', 'pantry', 'meat', 'chilled', 'frozen', 'drinks', 'household']),
  chain('superbrugsen', 'SuperBrugsen', 6, ['produce', 'bread', 'meat', 'pantry', 'chilled', 'frozen', 'drinks', 'household']),
  chain('kvickly', 'Kvickly', 7, ['produce', 'bread', 'chilled', 'meat', 'frozen', 'drinks', 'pantry', 'household']),
  chain('meny', 'Meny', 8, ['produce', 'meat', 'chilled', 'bread', 'frozen', 'pantry', 'drinks', 'household']),
]

const recipe = (id: string, name: string, over: Row = {}): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 25, passive_minutes: null, tags: [], dish_type: [],
  needs_side: false, is_vegetarian: false, is_vegan: false, is_pescetarian: false, main_protein: null, proteins: [], heroes: [],
  season_hits: [], rating: null, meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, pairing: null, off_season: null,
  image_url: `https://img.visual.test/${id}.svg`, ...over,
})

export const RECIPES: Row[] = [
  recipe('laks-citron', 'Ovnbagt laks med citron og dild', { active_minutes: 20, passive_minutes: 15, proteins: ['laks'], heroes: ['laks', 'dild'], main_protein: 'fish', is_pescetarian: true, needs_side: true, rating: 4 }),
  recipe('boller-karry', 'Boller i karry', { active_minutes: 40, proteins: ['hakket svinekød'], heroes: ['karry'], main_protein: 'pork', needs_side: true, source_url: 'https://www.arla.dk/opskrifter/boller-i-karry/' }),
  recipe('kylling-rodfrugter', 'Kyllingelår med rodfrugter', { active_minutes: 15, passive_minutes: 45, proteins: ['kyllingelår'], heroes: ['kylling', 'pastinak'], main_protein: 'poultry', season_hits: ['pastinak'] }),
  recipe('linsedal', 'Rød linsedal med kokosmælk', { active_minutes: 30, is_vegetarian: true, is_vegan: true, main_protein: 'plant', heroes: ['linser'], rating: 5 }),
  recipe('lasagne', 'Lasagne med oksekød og spinat', { active_minutes: 45, passive_minutes: 40, proteins: ['hakket oksekød'], heroes: ['oksekød'], main_protein: 'red_meat', needs_side: true, pre_prep_minutes: 30 }),
  recipe('porretaerte', 'Porretærte med gedeost', { active_minutes: 25, passive_minutes: 35, is_vegetarian: true, main_protein: 'plant', heroes: ['porre'], needs_side: true }),
  recipe('torsk-fad', 'Torsk i fad med spinat', { active_minutes: 20, passive_minutes: 20, proteins: ['torsk'], heroes: ['torsk'], main_protein: 'fish', is_pescetarian: true, needs_side: true }),
  recipe('chili-sin-carne', 'Chili sin carne', { active_minutes: 35, is_vegetarian: true, is_vegan: true, main_protein: 'plant', heroes: ['bønner'], source_dead: true }),
  recipe('frikadeller', 'Frikadeller med kartofler og brun sovs', { active_minutes: 50, proteins: ['hakket svinekød'], heroes: ['svinekød'], main_protein: 'pork', rating: 3 }),
  recipe('groen-salat', 'Grøn salat med æble', { meal_type: 'side', active_minutes: 10, is_vegetarian: true, is_vegan: true }),
  recipe('ris', 'Kogte ris', { meal_type: 'side', active_minutes: 5, passive_minutes: 15, is_vegetarian: true, is_vegan: true, image_url: null }),
  recipe('bagte-kartofler', 'Bagte kartofler med rosmarin', { meal_type: 'side', active_minutes: 10, passive_minutes: 40, is_vegetarian: true, is_vegan: true }),
  recipe('pastasalat', 'Pastasalat med pesto', { meal_type: 'side', active_minutes: 15, is_vegetarian: true }),
]

const DETAIL = {
  servings: '4', prep_minutes: 15, cook_minutes: 10,
  ingredients: [
    { item: '600 g laksefilet', group: 'Laks' }, { item: '1 økologisk citron', group: 'Laks' }, { item: '1 bundt dild', group: 'Laks' },
    { item: '2 spsk olivenolie', group: 'Laks' }, { item: 'salt og peber', group: 'Laks' },
    { item: '2 dl creme fraiche', group: 'Dressing' }, { item: '1 fed hvidløg', group: 'Dressing' },
    { item: '2 spsk engelsk sauce, gerne Lea & Perrins', group: 'Dressing', name_note: { at: 7, len: 13, shown: 'Worcestershiresauce', mode: 'brackets' } },
  ],
  instructions: [
    'Tænd ovnen på 200 grader.',
    'Læg laksen i et ovnfast fad, dryp med olie og krydr med salt og peber.',
    'Skær citronen i skiver og læg dem over laksen sammen med det meste af dillen.',
    'Bag laksen i 15 minutter, til den netop er gennemstegt.',
    'Rør creme fraiche med revet hvidløg og resten af dillen.',
  ],
  step_groups: ['Laks', 'Laks', 'Laks', 'Laks', 'Dressing'],
}

const slot = (plan_id: string, date: string, main_id: string | null, side_id: string | null = null, locked = false): Row => ({ plan_id, date, main_id, side_id, locked })

const SLOTS: Row[] = [
  slot('p-uge49', '2026-11-30', 'frikadeller'),
  slot('p-uge49', '2026-12-01', 'linsedal', 'ris'),
  slot('p-uge49', '2026-12-02', 'torsk-fad', 'bagte-kartofler'),
  slot('p-uge49', '2026-12-03', 'chili-sin-carne'),
  slot('p-uge50', '2026-12-07', 'laks-citron', 'groen-salat', true),
  slot('p-uge50', '2026-12-08', 'boller-karry', 'ris'),
  slot('p-uge50', '2026-12-09', 'kylling-rodfrugter'),
  slot('p-uge50', '2026-12-10', 'linsedal'),
  slot('p-uge50', '2026-12-11', 'lasagne', 'groen-salat'),
  slot('p-uge51', '2026-12-14', 'porretaerte', 'pastasalat'),
  slot('p-uge51', '2026-12-15', 'torsk-fad', 'bagte-kartofler', true),
  slot('p-uge51', '2026-12-16', 'chili-sin-carne'),
  slot('p-uge51', '2026-12-17', 'frikadeller'),
]

const PLANS: Row[] = [
  { id: 'p-uge49', status: 'locked', saved_once: true, settings: { vegDays: 1, veganDays: 0, pescDays: 0, avoid: [], include: [] }, freezer: [], created_at: '2026-11-25T18:00:00Z' },
  { id: 'p-uge50', status: 'locked', saved_once: true, settings: { vegDays: 1, veganDays: 0, pescDays: 1, avoid: [], include: [], limits: { '2026-12-08': 45 } }, freezer: [], created_at: '2026-12-03T18:00:00Z' },
  { id: 'p-uge51', status: 'draft', saved_once: false, settings: { vegDays: 1, veganDays: 1, pescDays: 0, avoid: [], include: ['porre'], limits: { '2026-12-14': 30 } }, freezer: [], created_at: '2026-12-08T18:00:00Z' },
]

const LISTS: Row[] = [
  { id: 'l-indkob', name: 'Indkøb', kind: 'dagligvarer', group_by: 'varegruppe', position: 0, is_default: true, private: false, created_by: USER.id, deleted_at: null },
  { id: 'l-byg', name: 'Byggemarked', kind: 'byggemarked', group_by: 'ingen', position: 1, is_default: false, private: false, created_by: USER.id, deleted_at: null },
  { id: 'l-jul', name: 'Juleaften', kind: 'fest', group_by: 'ingen', position: 2, is_default: false, private: true, created_by: USER.id, deleted_at: null },
]

let itemNo = 0
const item = (list_id: string, name: string, category: string, over: Row = {}): Row => ({
  id: `i-${++itemNo}`, list_id, name, qty: null, unit: null, amount_text: null, note: null, key: name.toLowerCase(), category, position: itemNo,
  checked_at: null, checked_by: null, added_by: USER.id, created_at: '2026-12-08T09:00:00Z', plan_id: null, plan_date: null, recipe_id: null,
  cleared_at: null, pending: false, have_at: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, ...over,
})

const ITEMS: Row[] = [
  item('l-indkob', 'Mælk', 'dairy', { qty: 2, unit: 'l' }),
  item('l-indkob', 'Rugbrød', 'bread'),
  item('l-indkob', 'Æbler', 'fruit', { qty: 6, unit: 'stk' }),
  item('l-indkob', 'Gulerødder', 'vegetable', { qty: 1, unit: 'kg' }),
  item('l-indkob', 'Havregryn', 'grain'),
  item('l-indkob', 'Opvasketabs', 'household'),
  item('l-indkob', 'Smør', 'dairy', { checked_at: '2026-12-09T08:00:00Z', checked_by: USER.id }),
  item('l-indkob', 'Bananer', 'fruit', { checked_at: '2026-12-09T08:01:00Z', checked_by: USER.id }),
  item('l-byg', 'Skruer 4x40', 'tools', { qty: 1, unit: 'pakke' }),
  item('l-byg', 'Malertape', 'tools'),
  item('l-byg', 'Pensel', 'tools', { note: 'Bred, til vægge' }),
]

export const GROCERY: Record<string, [string, string, string][]> = {
  'laks-citron': [['600 g laksefilet', 'laks', 'fish'], ['1 citron', 'citron', 'fruit'], ['1 bundt dild', 'dild', 'vegetable']],
  'boller-karry': [['500 g hakket svinekød', 'hakket svinekød', 'meat'], ['1 løg', 'løg', 'vegetable'], ['2 spsk karry', 'karry', 'spice']],
  'kylling-rodfrugter': [['8 kyllingelår', 'kyllingelår', 'meat'], ['500 g pastinak', 'pastinak', 'vegetable']],
  linsedal: [['250 g røde linser', 'røde linser', 'legume'], ['1 dåse kokosmælk', 'kokosmælk', 'preserved']],
  lasagne: [['500 g hakket oksekød', 'hakket oksekød', 'meat'], ['250 g lasagneplader', 'lasagneplader', 'grain'], ['200 g spinat', 'spinat', 'vegetable']],
  'groen-salat': [['1 hjertesalat', 'hjertesalat', 'vegetable'], ['2 æbler', 'æble', 'fruit']],
  ris: [['300 g ris', 'ris', 'grain']],
}

function groceryItems(args: Row, tables: Record<string, Row[]>): Row[] {
  const slots = tables.plan_slots.filter((s) => s.plan_id === args.p_plan_id)
  const ids = new Set(slots.flatMap((s) => [s.main_id, s.side_id, s.sauce_added ? s.sauce_id : null]))
  return [...stapleLines(slots), ...groceryRecipeLines(ids)]
}

function groceryRecipeLines(ids: Set<unknown>): Row[] {
  return Object.entries(GROCERY).filter(([id]) => ids.has(id)).flatMap(([recipe_id, lines]) => lines.map(([raw, name, category], i) => ({
    recipe_id, ingredient_index: i, raw, name, category, parsed_item: name, parsed_quantity: null, parsed_unit: null, quantity_basis: null,
    recipe_servings: '4', shop: null, buy: null,
  })))
}

const staple = (id: string, name: string, kind: string, starch_kind: string | null, per_person: number, category: string, note: string, over: Row = {}): Row => ({
  id, name, kind, starch_kind, ingredient: name, per_person, unit: 'g', note, sort: 0, alternatives: [], is_vegetarian: true, is_vegan: true, allowed: true, category,
  recipe_id: `madkabalen-${id}`, parts: STAPLE_PARTS[id] ?? null, ...over,
})

/** A staple written out as a recipe for one person, as the staple_recipes migration loads them. */
export const houseRecipe = (staple: string, name: string, active: number, passive: number | null, lines: string[], steps: string[], over: Row = {}): Row => ({
  id: `madkabalen-${staple}`, name, source_url: null, active_minutes: active, passive_minutes: passive, tags: ['Tilbehør'], dish_type: [],
  needs_side: false, is_vegetarian: true, is_vegan: true, is_pescetarian: false, main_protein: 'none', proteins: [], heroes: [], season_hits: [],
  rating: null, meal_type: 'side', pre_prep_minutes: null, hidden: false, hidden_reason: null, pairing: null, off_season: null, image_url: null,
  house: true, servings: '1', prep_minutes: active, cook_minutes: null, ingredients: lines.map((item) => ({ item })), instructions: steps, step_groups: null,
  ...over,
})

const LESS_ARSENIC = ['Mindre arsen: Forkog risene, så fjernes omkring tre fjerdedele af det uorganiske arsen i hvide ris. Bring 4 dl vand pr. dl ris i kog, kom risene i, og kog dem 5 min. Hæld vandet fra. Kog dem færdige i 2 dl nyt vand pr. dl ris under låg ved laveste blus, til vandet er suget op, 10-20 min.']
const RICE_RINSE = 'Skylning fjerner støv og rester af klid. Fedtet i kliddet harsker under opbevaring og giver risene en gammel smag.'
export const STAPLE_RECIPES: Row[] = [
  houseRecipe('ris', 'Kogte ris', 5, 20, ['0,9 dl ris', '1,3 dl vand', 'salt'], ['Kom risene i en sigte, og skyl dem under rindende koldt vand, til vandet løber klart.', 'Kom ris, vand og salt i en gryde. Brug 1½ dl vand pr. dl ris. Bring det i kog.', 'Læg låg på, og skru ned til det laveste blus, hvor det stadig koger ganske svagt.', 'Sluk, når vandet er suget op, efter 8-10 min. Lad risene dampe under låg i 10 min, og løs dem op med en gaffel.'], { step_reasons: [RICE_RINSE, null, null, null], tips: LESS_ARSENIC }),
  houseRecipe('jasminris', 'Jasminris', 5, 20, ['0,9 dl jasminris', '1,3 dl vand', 'salt'], ['Kom risene i en sigte, og skyl dem under rindende koldt vand, til vandet løber klart.', 'Kom ris, vand og salt i en gryde. Brug 1½ dl vand pr. dl ris. Bring det i kog.', 'Læg låg på, og skru ned til det laveste blus, hvor det stadig koger ganske svagt.', 'Sluk, når vandet er suget op, efter 8-10 min. Lad risene dampe under låg i 10 min, og løs dem op med en gaffel.'], { step_reasons: [RICE_RINSE, null, null, null], tips: LESS_ARSENIC }),
  houseRecipe('kartofler', 'Kogte kartofler', 5, 20, ['225 g kartofler', 'salt'], ['Skrub kartoflerne.', 'Kog dem i saltet vand i 15-20 min.', 'Hæld vandet fra, og lad dem dampe af.']),
  houseRecipe('ovnkartofler', 'Ovnkartofler', 10, 40, ['225 g kartofler', '1 tsk olivenolie', 'salt'], ['Tænd ovnen på 220°.', 'Skær kartoflerne i både, og vend dem med olie og salt.', 'Bag dem i 35-40 min.']),
  houseRecipe('ovnfritter', 'Sprøde ovnfritter', 20, 60, ["450 g store kartofler", "¾ spsk rapsolie", "1½ spsk lagereddike", "salt", "flagesalt"], ["Tænd ovnen på 210° varmluft. Skær lidt af alle seks sider af kartoflerne, så de bliver firkantede, og skær dem til fritter.", "Kom fritterne i en gryde, og fyld op med vand, til de er dækket, og hæld eddiken og lidt salt i. Bring det i kog, og kog dem i 10 min. Hæld dem i et dørslag, og lad dem dampe af.", "Vend fritterne med olie og salt, og fordel dem på bageplader med bagepapir, så de ikke rører hinanden. Brug to plader, hvis der ikke er plads.", "Bag dem i ca. 60 min, og vend dem 2-3 gange undervejs. Kom dem i et fad, og drys flagesalt over."], { step_reasons: [null, "Eddiken bremser nedbrydningen af pektin, så overfladen holder sammen i vandet og bliver sprødere i ovnen.", "Ligger fritterne for tæt, damper de i stedet for at blive sprøde.", null] }),
  houseRecipe('groft-broed', 'Lunt groft brød', 5, 10, ['100 g groft brød'], ['Tænd ovnen på 200°.', 'Lun brødet i 5-8 min.', 'Skær det i skiver.']),
  houseRecipe('broed', 'Lunt brød', 5, 10, ['100 g brød'], ['Tænd ovnen på 200°.', 'Lun brødet i 5-8 min.', 'Skær det i skiver.']),
  houseRecipe('fladbroed', 'Lunt fladbrød', 5, 5, ['100 g fladbrød'], ['Tænd ovnen på 200°.', 'Lun fladbrødet i ovnen i 3-4 min, til det er varmt og blødt.', 'Skær eller riv det i stykker, og server det lunt.'], { is_vegan: false }),
  houseRecipe('pandebroed', 'Hjemmebagte pandebrød', 15, null, ['50 g hvedemel', '0,125 tsk salt', '½ tsk bagepulver', '0,25-0,375 dl vand', '½ spsk olie + lidt til pensling'], ['Bland hvedemel, bagepulver, salt og olie sammen i en skål.', 'Tilsæt vandet lidt ad gangen, du skal muligvis ikke bruge det hele.', 'Ælt dejen til en glat dej og del den i ét stykke pr. person.', 'Rul dem til pandekager på cirka ½ cm tykkelse.', 'Pensl pandekagerne med lidt olie og bag dem på en pande med olien nedad. Pensl også den anden side med olie.', 'Bag brødet til det er gyldent og vend det så og bag det også gyldent på den anden side. Fortsæt til alle brød er færdige.', 'Server pandebrødene lune og evt. med en god hummus, eller blot som tilbehør til aftensmaden.'], { prep_minutes: 10, cook_minutes: 5, step_reasons: [null, null, null, null, null, null, 'Pandebrød tørrer hurtigt ud, når de står, så de skal spises med det samme.'] }),
  houseRecipe('gaerfladbroed', 'Nemme fladbrød', 30, 45, ['0,53 dl vand', '0,13 tsk salt', '3,3 g gær', '80 g hvedemel'], ['Start med at røre gær ud i det lunkne vand.', 'Tilsæt herefter salt.', 'Tilsæt mel lidt efter lidt og ælt dejen godt igennem. Hvis du gør det på en røremaskine, så skal den ælte, indtil den slipper kanterne.', 'Sæt dejen til hævning overdækket med et viskestykke et lunt sted i 45 min.', 'Slå dejen sammen og del den i 2 stykker pr. person.', 'Rul dine stykker med dej ud til cirkler. De skal være meget tynde. Brug gerne mel, så de ikke klistrer fast på bordet.', 'Varm en pande op til middelhøj varme.', '“Bag” dine brød på panden. Start med én. Bag den på den ene side i cirka 30-40 sek, hvorefter du vender den om på den anden side. Det skulle gerne give store luftbobler i brødet.', 'Læg dem på en bagerist.', 'Fortsæt sådan, indtil du har bagt alle brødene.'], { prep_minutes: 10, cook_minutes: 20, credit_url: 'https://mummum.dk/nemme-fladbroed/' }),
  houseRecipe('naan', 'Lun naan', 5, null, ['1 naanbrød'], ['Varm en tør pande op ved middel varme.', 'Lun naanbrødet i ca. 1 min på hver side, til det er varmt og blødt.', 'Skær det i trekanter, og server det lunt.'], { is_vegan: false }),
  houseRecipe('pita', 'Lunt pitabrød', 5, null, ['1 pitabrød'], ['Lun pitabrødet i brødristeren eller i ovnen ved 200° i 3-4 min, til det puster sig lidt op.', 'Skær det over, og åbn lommen forsigtigt med en kniv.']),
  houseRecipe('bacon', 'Sprøde baconterninger', 10, null, ['25 g baconterninger'], ['Kom baconterningerne på en kold pande.', 'Steg dem sprøde i 6-8 min.', 'Lad dem dryppe af på køkkenrulle.'], { is_vegetarian: false, is_vegan: false, main_protein: 'pork', proteins: ['bacon'] }),
  houseRecipe('graeskarkerner', 'Ristede græskarkerner', 5, null, ['10 g græskarkerner'], ['Rist kernerne på en tør pande i 3-4 min.', 'Drys dem over suppen.']),
]

const piece = (g: number, one: string, many: string, step = 1, round = 'nearest') => ({ g, step, round, one, many })
const part = (ingredient: string, grams: number, kcal: number, p: Row | null = null) => ({ ingredient, grams, kcal, piece: p })

/** The staple parts with their pieces and kcal per person, as household_staples gives them after a9d3f1c6b2e8. */
export const STAPLE_PARTS: Record<string, Row[]> = {
  ovnkartofler: [part('kartoffel', 225, 129.7), part('olivenolie', 4.5, 40.5)],
  ovnfritter: [part('kartoffel', 450, 259.3), part('rapsolie', 10.5, 94.5), part('eddike', 22.5, 4.4)],
  groentsagsstave: [part('gulerod', 50, 15.23, piece(75, 'gulerod', 'gulerødder')), part('agurk', 65, 7.45, piece(300, 'agurk', 'agurker', 0.5)), part('rød peberfrugt', 55, 14.66, piece(200, 'rød peberfrugt', 'røde peberfrugter'))],
  'simpel-salat': [part('hjertesalat', 47.5, 4.25, piece(95, 'hjertesalat', 'hjertesalater')), part('cherrytomat', 50, 10.2, piece(15, 'cherrytomat', 'cherrytomater', 5, 'up')), part('olivenolie', 7, 63), part('hvidvinseddike', 3, 0.6), part('honning', 1.75, 5.6), part('dijonsennep', 1.3, 1.9)],
  'simpel-salat-vegansk': [part('hjertesalat', 47.5, 4.25, piece(95, 'hjertesalat', 'hjertesalater')), part('cherrytomat', 50, 10.2, piece(15, 'cherrytomat', 'cherrytomater', 5, 'up')), part('olivenolie', 7, 63), part('hvidvinseddike', 3, 0.6), part('agavesirup', 1.75, 5.4), part('dijonsennep', 1.3, 1.9)],
  raakost: [part('gulerod', 255, 77.7, piece(170, 'stor gulerod', 'store gulerødder')), part('æble', 45, 22.4, piece(125, 'æble', 'æbler')), part('citronsaft', 5, 1.1), part('rosiner', 5, 16.9)],
}

/** The ingredient each line of a house recipe names, as recipe_shop_lines gives them. */
const HOUSE_INGREDIENTS: Record<string, string[]> = {
  'madkabalen-kartofler': ['kartoffel', 'salt'],
  'madkabalen-ovnkartofler': ['kartoffel', 'olivenolie', 'salt'],
  'madkabalen-ovnfritter': ['kartoffel', 'rapsolie', 'eddike', 'salt', 'flagesalt'],
  'madkabalen-groentsagsstave': ['gulerod', 'agurk', 'rød peberfrugt'],
  'madkabalen-simpel-salat': ['hjertesalat', 'cherrytomat', 'olivenolie', 'hvidvinseddike', 'honning', 'dijonsennep', 'salt', 'peber'],
  'madkabalen-simpel-salat-vegansk': ['hjertesalat', 'cherrytomat', 'olivenolie', 'hvidvinseddike', 'agavesirup', 'dijonsennep', 'salt', 'peber'],
  'madkabalen-raakost': ['gulerod', 'æble', 'citronsaft', 'rosiner'],
}

function houseShopLines(id: string, tables: Record<string, Row[]>): Row[] {
  const names = HOUSE_INGREDIENTS[id]
  const r = tables.recipes.find((x) => x.id === id)
  if (!names || !r) return []
  return (r.ingredients as { item: string }[]).map(({ item }, i) => ({
    recipe_id: id, ingredient_index: i, raw: item, name: names[i], category: 'vegetable', parsed_item: null, parsed_quantity: null, parsed_unit: null,
    quantity_basis: null, recipe_servings: '1', list_name: null, extra: false, shop: null, buy: null, staple: false, scale: 1, grams: null,
  }))
}

export const STAPLES: Row[] = [
  staple('ris', 'ris', 'ris', 'rice', 70, 'grain', 'Kog efter posen, ca. 12 min.', { short_name: 'Ris' }),
  staple('jasminris', 'jasminris', 'ris', 'rice', 70, 'grain', 'Kog efter posen, ca. 12 min.', { short_name: 'Ris' }),
  staple('kartofler', 'kartofler', 'kartofler', 'potato', 225, 'vegetable', 'Kog i saltet vand, ca. 20 min.', { ingredient: 'kartoffel', short_name: 'Kartofler' }),
  staple('ovnkartofler', 'ovnkartofler', 'kartofler', 'potato', 225, 'vegetable', 'Bag i ovnen ved 200 grader, ca. 40 min.', { ingredient: 'kartoffel', short_name: 'Kartofler' }),
  staple('ovnfritter', 'sprøde ovnfritter', 'kartofler', 'potato', 450, 'vegetable', 'Kog med eddike, og bag 60 min ved 210°.', { ingredient: 'kartoffel', variant_of: 'ovnkartofler', short_name: 'Fritter' }),
  staple('groft-broed', 'groft brød', 'brød', 'bread', 100, 'bread', 'Lun brødet i ovnen et par minutter.', { is_vegan: true, short_name: 'Brød' }),
  staple('broed', 'brød', 'brød', 'bread', 100, 'bread', 'Lun brødet i ovnen et par minutter.', { short_name: 'Brød' }),
  staple('fladbroed', 'fladbrød', 'brød', 'bread', 100, 'bread', 'Lun i ovnen 3-4 min ved 200°.', { ingredient: 'fladbrød', is_vegan: false, alternatives: ['pita'], short_name: 'Fladbrød' }),
  staple('pandebroed', 'pandebrød', 'brød', 'bread', 1, 'bread', 'Ælt, rul ud og bag på panden, ca. 15 min.', { ingredient: 'hvedemel', unit: 'stk', alternatives: ['glutenfri-broed'], variant_of: 'fladbroed', tier: 1, prefer_when_time: true, minutes: 15, passive_minutes: null, piece_one: 'pandebrød', piece_many: 'pandebrød', short_name: 'Pandebrød' }),
  staple('gaerfladbroed', 'gærhævede fladbrød', 'brød', 'bread', 2, 'bread', 'Ælt, lad hæve 45 min, rul ud og bag på panden.', { ingredient: 'hvedemel', unit: 'stk', alternatives: ['glutenfri-broed'], variant_of: 'fladbroed', tier: 2, prefer_when_time: false, minutes: 30, passive_minutes: 45, piece_one: 'fladbrød', piece_many: 'fladbrød', short_name: 'Gærfladbrød' }),
  staple('naan', 'naan', 'brød', 'bread', 1, 'bread', 'Lun på tør pande.', { unit: 'stk', is_vegan: false, short_name: 'Naan' }),
  staple('pita', 'pitabrød', 'brød', 'bread', 1, 'bread', 'Lun i ovnen eller brødristeren.', { ingredient: 'pitabrød', unit: 'stk', short_name: 'Pita' }),
  staple('bacon', 'sprøde baconterninger', 'topping', null, 25, 'meat', 'Steg sprøde på en tør pande.', { ingredient: 'bacon', alternatives: ['graeskarkerner'], is_vegetarian: false, is_vegan: false, protein_groups: ['pork'], short_name: 'Bacon' }),
  staple('graeskarkerner', 'ristede græskarkerner', 'topping', null, 10, 'preserved', 'Rist på en tør pande.', { ingredient: 'græskarkerner', short_name: 'Kerner' }),
]

const green = (id: string, name: string, ingredient: string, per_person: number, note: string, sort: number, short_name: string, over: Row = {}): Row => ({
  id, name, kind: 'grønt', starch_kind: null, ingredient, per_person, unit: 'g', note, sort, alternatives: [], is_vegetarian: true, is_vegan: true, allowed: true,
  recipe_id: `madkabalen-${id}`, short_name, parts: STAPLE_PARTS[id] ?? null, ...over,
})

/** Vegetable sticks, the plain salad with honey, its stand-in with agave for an evening without honey, and råkost, as staple_recipes, 57d0313cc9cf and c048e18ec92b load them. */
export const GREENS: Row[] = [
  green('groentsagsstave', 'grøntsagsstave', 'gulerod', 170, 'Gulerod, agurk og peberfrugt skåret i stave.', 30, 'Grønt'),
  green('simpel-salat', 'simpel salat', 'hjertesalat', 110.55, 'Hjertesalat og cherrytomater med vinaigrette.', 31, 'Salat', { alternatives: ['simpel-salat-vegansk'], is_vegan: false }),
  green('simpel-salat-vegansk', 'simpel salat', 'hjertesalat', 110.55, 'Hjertesalat og cherrytomater med vinaigrette.', 32, 'Salat'),
  green('raakost', 'råkost', 'gulerod', 310, 'Revet gulerod og æble med citron og rosiner.', 33, 'Råkost'),
]
const SALAD_LINES = (sweet: string) => ['½ hjertesalat', '50 g cherrytomater', '½ spsk olivenolie', '½ tsk hvidvinseddike', `¼ tsk ${sweet}`, '¼ tsk dijonsennep', 'salt', 'peber']
const SALAD_STEPS = (sweet: string) => [
  'Skyl salaten, slyng den tør, og riv den i mundrette stykker.', 'Halvér tomaterne.',
  `Kom olie, eddike, ${sweet}, sennep, salt og peber i en lille beholder med låg, og ryst den i 5 sek.`, 'Vend salat og tomater med dressingen lige før servering.',
]
export const SALAD_REASON = 'Sennep binder olie og eddike, så dressingen bliver tyk og holder sammen i et par timer. Det gør slimstoffer fra sennepsfrøenes skal.'
export const RAAKOST_LINES = ['255 g gulerødder', '45 g æble', '1 tsk citronsaft', '5 g rosiner']
export const RAAKOST_STEPS = ['Skræl gulerødderne, og riv dem fint.', 'Riv æblet groft med skrællen på.', 'Vend med citronsaft og rosiner.']
export const RAAKOST_REASON = 'Syren i citronsaften bremser det enzym, der gør revet æble brunt.'
export const GREEN_RECIPES: Row[] = [
  houseRecipe('groentsagsstave', 'Grøntsagsstave', 10, null, ['50 g gulerod', '65 g agurk', '55 g rød peberfrugt'], ['Skræl gulerødderne.', 'Skær grøntsagerne i stave.', 'Server dem til maden.']),
  houseRecipe('simpel-salat', 'Simpel salat', 10, null, SALAD_LINES('honning'), SALAD_STEPS('honning'), { is_vegan: false, step_reasons: [null, null, SALAD_REASON, null] }),
  houseRecipe('simpel-salat-vegansk', 'Simpel salat med agavesirup', 10, null, SALAD_LINES('agavesirup'), SALAD_STEPS('agavesirup'), { step_reasons: [null, null, SALAD_REASON, null] }),
  houseRecipe('raakost', 'Råkost', 10, null, RAAKOST_LINES, RAAKOST_STEPS, { step_reasons: [null, null, RAAKOST_REASON] }),
]

const SOUP_TOPPINGS: Row[] = [
  { cuisine: 'nordisk', staple_id: 'bacon', rank: 1 }, { cuisine: 'nordisk', staple_id: 'graeskarkerner', rank: 2 },
  { cuisine: 'asiatisk', staple_id: 'graeskarkerner', rank: 1 },
]

/**
 * The composer as the visual world needs it: each main ranks the side recipes its evening's diet allows, in fixture
 * order, and lacks what its pairing tags lack (untagged: a side when `needs_side` is set).
 */
export function composePlates(args: Row, tables: Record<string, Row[]>) {
  const diets = args.p_diets as string[]
  const only = args.p_sides as string[] | undefined
  return (args.p_mains as string[]).flatMap((id, i) => {
    const main = tables.recipes.find((r) => r.id === id)
    if (!main) return []
    const lacks = main.pairing ? gaps(main.pairing as Pairing) : []
    const sides = tables.recipes
      .filter((r) => r.meal_type === 'side' && !r.house && r.id !== id && (!only || only.includes(r.id as string)))
      .filter((r) => sideFits({ vegan: Boolean(main.is_vegan), vegetarian: Boolean(main.is_vegetarian), pescetarian: Boolean(main.is_pescetarian) }, { vegan: Boolean(r.is_vegan), vegetarian: Boolean(r.is_vegetarian), pescetarian: Boolean(r.is_pescetarian) }, (diets[i] || undefined) as Diet | undefined))
      .map((r, n, all) => ({ id: r.id, score: all.length - n, protein_g: 0, heroes: r.heroes ?? [], proteins: r.proteins ?? [], active_minutes: r.active_minutes ?? 0, fills: [], includes: [] }))
    return [{
      main_id: id,
      needs: {
        starch_gap: lacks.includes('stivelse'), staple: null, starch_open: false, veg_gap: lacks.includes('groent'), fresh_gap: lacks.includes('friskhed'), protein_need: 'ok', protein_g: null, dinner_protein: 25,
        needs_side: main.pairing ? lacks.some((d) => d !== 'stivelse') || Boolean((main.pairing as Pairing).wants_side) : Boolean(main.needs_side), wants_side: false,
      },
      sides: sides.slice(0, Number(args.p_limit ?? 10)),
    }]
  })
}

const rank = (cuisine: string, ids: string[], soup = false) => ids.map((staple_id, i) => ({ cuisine, staple_id, rank: i + 1, soup }))
const STAPLE_CUISINES: Row[] = [
  ...rank('nordisk', ['kartofler', 'ovnkartofler', 'ris']), ...rank('nordisk', ['groft-broed', 'broed'], true),
  ...rank('asiatisk', ['jasminris']),
  ...rank('middelhav', ['ovnkartofler', 'ris']), ...rank('middelhav', ['broed'], true),
]

/** The staple's and the topping's lines on the shopping list, as grocery_items gives them: per person, under the main of its evening. */
function stapleLines(slots: Row[]): Row[] {
  return slots.filter((s) => s.main_id).flatMap((s) => [s.staple_id, s.topping_id].filter(Boolean).map((id) => {
    const st = STAPLES.find((x) => x.id === id)!
    const topping = st.kind === 'topping'
    return {
      recipe_id: s.main_id, ingredient_index: topping ? 1001 : 1000, raw: `${st.per_person} g ${st.name}`, name: st.ingredient, category: st.category, parsed_item: st.name,
      parsed_quantity: st.per_person, parsed_unit: 'g', quantity_basis: 'per_serving', recipe_servings: '4', list_name: topping ? st.ingredient : st.name, staple: true, shop: null, buy: null,
    }
  }))
}

const cards = (args: Row) => {
  const ids = new Set(args.p_ids as string[])
  return [...RECIPES, ...STAPLE_RECIPES].filter((r) => ids.has(r.id as string))
}

const browse = (args: Row) => {
  const q = String(args.p_query ?? '').toLowerCase()
  const minutes = (r: Row) => Number(r.active_minutes ?? 0) + Number(r.passive_minutes ?? 0)
  const hits = RECIPES.filter((r) => (args.p_meal_type ? r.meal_type === args.p_meal_type : true) && String(r.name).toLowerCase().includes(q)
    && (!args.p_vegan || r.is_vegan) && (!args.p_vegetarian || r.is_vegetarian) && (!args.p_pescetarian || r.is_pescetarian || r.is_vegetarian)
    && (!args.p_max_minutes || minutes(r) <= Number(args.p_max_minutes)))
  return hits.map((r) => ({ ...r, total: hits.length }))
}

const PALETTE = ['#c9773b', '#5d8a4a', '#b9a04a', '#7a4f8f', '#3e7d8f', '#a8473f']

/** A recipe photo stand-in: a fixed two-tone picture per recipe, so the photo layout is shot without fetching anything. */
function image(path: string): string {
  const n = [...path].reduce((a, c) => a + c.charCodeAt(0), 0)
  const [a, b] = [PALETTE[n % PALETTE.length], PALETTE[(n + 2) % PALETTE.length]]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 12 8"><rect width="12" height="8" fill="${a}"/><circle cx="7" cy="4" r="3" fill="${b}"/></svg>`
}

export type WorldKind = 'full' | 'empty' | 'setup' | 'signedOut'

export function makeWorld(kind: WorldKind = 'full'): World {
  const empty = kind === 'empty'
  const tables: Record<string, Row[]> = {
    households: [structuredClone(HOUSEHOLD)],
    spaced_dish_types: [{ dish_type: 'suppe' }, { dish_type: 'pizza' }, { dish_type: 'tærte' }, { dish_type: 'burger' }, { dish_type: 'risotto' }],
    ingredients: [],
    person_prefs: [{ user_id: USER.id, onboarded_at: kind === 'setup' ? null : '2026-10-01T10:00:00Z', chat_off: false, chat_fresh_from: null }],
    plans: empty ? [] : structuredClone(PLANS),
    plan_slots: empty ? [] : structuredClone(SLOTS),
    recipes: [...RECIPES.map((r) => ({ ...r, ...DETAIL, name: r.name, id: r.id })), ...structuredClone(STAPLE_RECIPES)],
    shopping_lists: structuredClone(empty ? [LISTS[0]] : LISTS),
    list_items: empty ? [] : structuredClone(ITEMS),
    household_item_categories: [],
    user_item_categories: [],
    rating_prompt_skips: [],
    rating_prompt_seen: [],
    recipe_ratings: [],
    household_hidden_recipes: [],
    household_favourites: [],
    recipe_pairing: [],
    chat_messages: [],
    push_prefs: [],
    push_subscriptions: [],
    shop_facts: [],
    line_lead_words: LEAD_WORDS,
    line_modifier_words: MODIFIER_WORDS,
    staple_cuisines: STAPLE_CUISINES,
    soup_toppings: SOUP_TOPPINGS,
    store_chains: STORE_CHAINS,
  }
  const rpc: Record<string, Rpc> = {
    household_people: [
      { user_id: USER.id, name: 'Anna Visuel', joined_at: '2026-10-01T10:00:00Z', is_me: true, is_creator: true },
      { user_id: '00000000-0000-4000-8000-000000000002', name: 'Bo Visuel', joined_at: '2026-10-02T10:00:00Z', is_me: false, is_creator: false },
    ],
    ensure_default_list: 'l-indkob',
    recipe_cards: cards,
    recipe_detail: (args: Row, tables: Record<string, Row[]>) => {
      const r = tables.recipes.find((x) => x.id === args.p_id)
      return r ? { corrections: [], ...r } : null
    },
    trashed_plans: empty ? [] : [{ id: 'p-trash', deleted_at: '2026-12-06T12:00:00Z', status: 'draft', first: '2026-11-23', last: '2026-11-27', dinners: 5 }],
    grocery_items: groceryItems,
    recipe_shop_lines: (args: Row, tables: Record<string, Row[]>) => houseShopLines(String(args.p_id), tables),
    recipe_thaw_lines: [],
    recipe_soak_lines: [],
    recipe_fish_flags: [],
    plan_candidates: RECIPES,
    compose_plates: composePlates,
    browse_recipes: browse,
    recipe_sources: [{ host: 'valdemarsro.dk', recipes: 812 }, { host: 'arla.dk', recipes: 640 }, { host: 'dr.dk', recipes: 233 }],
    household_recipe_ratings: [{ recipe_id: 'laks-citron', meal_type: 'main', rating: 4, updated_at: '2026-11-20T19:00:00Z' }],
    in_season_now: [{ month: 12, name: 'grønkål', fresh: true, category: 'vegetable' }, { month: 12, name: 'pastinak', fresh: true, category: 'vegetable' }, { month: 12, name: 'rødkål', fresh: true, category: 'vegetable' }],
    is_admin: false,
    own_recipes: [],
    admin_ingredient_requests: [],
    admin_change_requests: [],
    admin_review_queue: [],
    admin_tagging_runs: [],
    recipe_ratings_for: [],
    my_llm_budget: [{ spent_micro_usd: 20000, budget_micro_usd: 200000 }],
    ingredient_catalog: [],
    ingredient_catalog_version: 'visual-1',
    shop_catalog: [],
    ingredient_search: [],
    avoid_hits: [],
    mark_list_seen: null,
    household_staples: STAPLES.map(({ category: _, ...s }) => s),
    sauce_kit: { condiments: [], pairs: [], staples: {} },
    addon_kit: { addons: [], staples: {} },
    recipe_addon_facts: [],
    recipe_substitutes: [],
    substitute_options: [],
  }
  return { signedIn: kind !== 'signedOut', session: SESSION, tables, rpc, image }
}
