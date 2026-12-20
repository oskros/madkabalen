import { describe, expect, it } from 'vitest'
import ingredientsCsv from './fixtures/ingredients.csv?raw'
import { isFreezable } from './frozen'
import { stageOf } from './haveStages'
import { listKeyOf, type ShopFacts } from '../supabase/functions/_shared/listKey'
import { factsOf } from './shopFacts'
import { SHOP_FACTS } from './testFixtures'

// The name rules the app used before ingredient_shopping, kept as the reference the data was generated from.
const OLD = {
  citrus: {
    citron: ['citron', 'whole'], citronsaft: ['citron', 'juice'], citronjuice: ['citron', 'juice'], citronskal: ['citron', 'zest'],
    citronskræl: ['citron', 'zest'], citronskive: ['citron', 'slice'], lime: ['lime', 'whole'], limefrugt: ['lime', 'whole'],
    limesaft: ['lime', 'juice'], limejuice: ['lime', 'juice'], limeskal: ['lime', 'zest'], limeskiver: ['lime', 'slice'],
    appelsin: ['appelsin', 'whole'], appelsinsaft: ['appelsin', 'juice'], appelsinskal: ['appelsin', 'zest'],
  } as Record<string, [string, string]>,
  substitutes: {
    fløde: ['piskefløde', 'fløde', 'madlavningsfløde', 'madfløde', 'kaffefløde'],
    mælk: ['mælk', 'sødmælk', 'letmælk', 'minimælk', 'skummetmælk'],
  } as Record<string, string[]>,
  buys: { piskefløde: 'piskefløde', fløde: 'piskefløde', madlavningsfløde: 'madlavningsfløde', madfløde: 'madlavningsfløde', kaffefløde: 'kaffefløde' } as Record<string, string>,
  fruit: {
    citron: { juice: 3, zest: 1, slice: 8, bottled: false, plural: 'citroner' },
    lime: { juice: 2, zest: 2 / 3, slice: 8, bottled: false, plural: 'lime' },
    appelsin: { juice: 6, zest: 2, slice: 10, bottled: true, plural: 'appelsiner' },
  } as Record<string, { juice: number; zest: number; slice: number; bottled: boolean; plural: string }>,
  familyPlural: { tomat: 'tomater', peberfrugt: 'peberfrugter', kartoffel: 'kartofler', æble: 'æbler', pære: 'pærer', melon: 'meloner' } as Record<string, string>,
  herb: /^(?!tørret )(.* )?(persille|bladpersille|kruspersille|dild|mynte|pebermynte|basilikum|thaibasilikum|koriander|purløg|estragon|kørvel|timian|citrontimian|rosmarin|salvie|oregano|merian|citronmelisse|løvstikke)$/,
  wholeJoint: /(steg|lammekølle|kalkun|^hel kylling|^and|^gås|^hamburgerryg)$/,
  tapWater: /^((kogende|koldt|iskoldt|lunkent|lunt|varmt) )?vand$|^(hanevand|isvand)$/,
  equipment: new Set(['kødsnor', 'husholdningssnor', 'bambusspyd', 'trætandstikker', 'træspyd', 'tandstikker', 'tærteform', 'bagepapir', 'spyd', 'muffinform', 'gryde', 'trægrillspyd', 'bradepande', 'alufolie', 'glas', 'sylteglas', 'cocktailpinde', 'skål', 'grillpande', 'støbejernsgryde', 'bambuspind', 'grillspyd', 'isforme', 'ispinde', 'ispindeform', 'isterningebakke', 'isterningspose', 'papirforme', 'papirmuffinform', 'runde forme', 'snobrødspinde', 'sprøjtepose', 'form', 'bageform', 'køkkenrulle', 'pande', 'springform', 'sukkertermometer']),
  perPerson: new Set(['burgerbolle', 'burgerboller', 'fladbrød', 'tortilla', 'tortillas', 'pitabrød', 'wrap', 'wraps', 'hotdogbrød', 'pølsebrød', 'naanbrød', 'naan', 'bagel', 'bagels', 'sandwichbolle', 'sandwichboller', 'briochebolle', 'briocheboller']),
  tbspPerPack: { tomatpuré: 4 } as Record<string, number>,
  fillets: {
    laks: { grams: 125 }, torsk: { grams: 125 }, torskefilet: { grams: 125 }, sej: { grams: 125 }, kuller: { grams: 125 }, rødspætte: { grams: 125 },
    hellefisk: { grams: 125 }, havkat: { grams: 125 }, kulmule: { grams: 125 }, pangasius: { grams: 125 }, ørred: { grams: 125 }, ansjos: { perTin: 10 },
  } as Record<string, { grams?: number; perTin?: number }>,
  tins: {
    'hakkede tomater': ['g', 400], 'flåede tomater': ['g', 400], tomatpuré: ['g', 70], 'kondenseret mælk': ['g', 400], kikærter: ['g', 240], bønner: ['g', 240],
    kidneybønner: ['g', 240], butterbønner: ['g', 240], majs: ['g', 285], 'sorte bønner': ['g', 240], 'hvide bønner': ['g', 240], cannellinibønner: ['g', 240],
    borlottibønner: ['g', 240], pintobønner: ['g', 240], 'black eye bønner': ['g', 240], kokosmælk: ['dl', 4],
  } as Record<string, [string, number]>,
  pieceGrams: {
    tomat: 100, cherrytomat: 15, bøftomat: 250, cocktailtomat: 30, blommetomat: 80, daddeltomater: 15, flasketomat: 80, kryddertomat: 20, stilktomat: 90,
    babytomat: 10, 'små tomater': 30, løg: 120, 'gult løg': 120, rødløg: 120, skalotteløg: 30, bananskalotteløg: 60, salatløg: 200, peberfrugt: 180,
    'rød peberfrugt': 180, 'gul peberfrugt': 180, 'grøn peberfrugt': 180, snackpeberfrugt: 30, 'rød snackpeberfrugt': 30, kartoffel: 100, babykartoffel: 30,
    'små kartoffel': 40, bagekartoffel: 250, spisekartoffel: 100, squash: 300, courgette: 300, æble: 150, madæble: 200, pære: 170, conferencepære: 170,
  } as Record<string, number>,
  staples: new Set(['salt', 'flagesalt', 'groft salt', 'havsalt', 'peber', 'sort peber', 'hvid peber', 'peberkorn', 'olie', 'olivenolie', 'rapsolie', 'neutral olie', 'solsikkeolie', 'vegetabilsk olie', 'smør', 'mel', 'hvedemel', 'sukker', 'rørsukker', 'flormelis', 'eddike', 'hvidvinseddike', 'rødvinseddike', 'æblecidereddike', 'husholdningseddike', 'balsamico', 'balsamicoeddike', 'bagepulver', 'natron', 'vand']),
  vague: new Set(['krydderurter', 'urter', 'grøntsager', 'blandede grøntsager', 'grønt', 'salat', 'frugt', 'bær', 'nødder', 'kerner', 'ost', 'svampe', 'kål', 'rodfrugter', 'fisk', 'kød', 'hakket kød', 'krydderier', 'dressing', 'topping', 'pynt']),
  soldFrozen: new Set(['laks', 'torsk', 'torskefilet', 'torskeloins', 'torskehale', 'sej', 'mørksej', 'lyssej', 'alaskasej', 'kuller', 'kullerfilet', 'rødspætte', 'skrubbefilet', 'pangasius', 'hvilling', 'kulmule', 'kulmulefilet', 'hellefisk', 'rødfisk', 'nilaborre', 'fiskefilet', 'hvid fisk', 'reje', 'tigerreje', 'tigreje', 'kæmpereje', 'vannameireje', 'kinareje', 'argentinske rejer', 'skalrejer', 'gambas', 'kammusling']),
  keepsChilled: /skinke$|salami|pepperoni|chorizo|pancetta|guanciale|bresaola|prosciutto|parma|serrano|mortadella|nduja|ventricina|ventrèche|pastirma|pastrami|roastbeef|rullepølse|spegepølse|pålæg|postej|røget|spæk|sylte|saltkød|hamburgerryg|kassler|lardo|coppa|krydderi|suppe|fedt/,
  fishKeeps: /røget|karrysild|kryddersild|matjes|saltsild|spegesild|kaviar|caviar|rogn|l[øo][gj]rom|ansjos|dashi|bouillabaisse|paste|tørrede|sardiner|^tun|kippers|pebermakrel|surimi|krabbestang|fiskeboller|fumé|muslinger|vongole|østers/,
  frost: /frost|frossen|frosne|frosset/,
  bread: /brød|bolle|boller|tortilla|wrap|pita|naan|baguette|ciabatta|focaccia|bagel|toast|brioche/,
  shelfBread: /krumme|crouton|chips|blanding|knækbrød|flødebolle|spinde/,
  shelfFish: /^tun|sardiner|ansjos|tørrede|shrimp paste|dashi/,
}

/** Facts the owner set after the name rules: a whole chicken is bought whole, like a roast (oar_configs c4f2a8d61e93). */
const SINCE: Record<string, Partial<ShopFacts>> = { kylling: { whole_joint: true } }

const PERISHABLE = new Set(['vegetable', 'fruit', 'dairy', 'egg', 'cheese', 'chilled', 'meat', 'fish'])
const oldGroup = (n: string) => Object.keys(OLD.substitutes).find((k) => OLD.substitutes[k].includes(n))
const oldListKey = (n: string) => OLD.citrus[oldGroup(n) ?? n]?.[0] ?? oldGroup(n) ?? n
const oldFreezable = (n: string, c: string) => (c === 'meat' && !OLD.keepsChilled.test(n)) || (c === 'fish' && !OLD.fishKeeps.test(n))
function oldStage(key: string, name: string, c: string) {
  if (oldFreezable(key, c) || c === 'frozen' || OLD.frost.test(key) || OLD.frost.test(name.toLowerCase())) return 'freezer'
  return PERISHABLE.has(c) && !(c === 'fish' && OLD.shelfFish.test(key)) ? 'fresh' : 'pantry'
}

/** What the old rules said about one ingredient in its own category, in the shape of ingredient_shopping. */
function oldFacts(n: string, c: string): ShopFacts {
  const group = oldGroup(n)
  const citrus = OLD.citrus[n]
  const y = OLD.fruit[n]
  const tin = OLD.tins[n]
  const rank = group ? OLD.substitutes[group].length - OLD.substitutes[group].indexOf(n) : null
  return {
    buy_as: oldListKey(n) === n ? null : oldListKey(n),
    citrus_part: (citrus?.[1] ?? null) as ShopFacts['citrus_part'],
    substitute_rank: rank,
    substitute_buys: group ? OLD.buys[n] ?? group : null,
    sold_as: OLD.herb.test(n) ? 'bundle' : null,
    whole_joint: OLD.wholeJoint.test(n),
    per_person: OLD.perPerson.has(n),
    not_bought: OLD.equipment.has(n) ? 'equipment' : OLD.tapWater.test(n) ? 'tap_water' : null,
    tbsp_per_pack: OLD.tbspPerPack[n] ?? null,
    tin_amount: tin?.[1] ?? null,
    tin_unit: (tin?.[0] ?? null) as ShopFacts['tin_unit'],
    fillet_g: OLD.fillets[n]?.grams ?? null,
    fillets_per_tin: OLD.fillets[n]?.perTin ?? null,
    piece_g: OLD.pieceGrams[n] ?? null,
    plural: y?.plural ?? OLD.familyPlural[n] ?? null,
    juice_tbsp: y?.juice ?? null,
    zest_tbsp: y?.zest ?? null,
    slices: y?.slice ?? null,
    juice_bottled: y?.bottled ?? false,
    staple: OLD.staples.has(n),
    vague: OLD.vague.has(n),
    sold_frozen: OLD.soldFrozen.has(n),
    keeps_chilled: (c === 'meat' && OLD.keepsChilled.test(n)) || (c === 'fish' && OLD.fishKeeps.test(n)),
    freezer_bread: (c === 'grain' || c === 'other') && OLD.bread.test(n) && !OLD.shelfBread.test(n),
    shelf_fish: c === 'fish' && OLD.shelfFish.test(n),
    frozen: OLD.frost.test(n),
  }
}

const NO_FACTS = oldFacts('', 'other')
const INGREDIENTS = ingredientsCsv.trim().split('\n').slice(1).map((r) => {
  const [name, category, list_name] = r.split(',')
  return { name, category: category || 'other', label: list_name || name }
})
const fixture = new Map(SHOP_FACTS.map(({ name, ...f }) => [name, f]))

describe('ingredient_shopping holds what the name rules decided', () => {
  it('covers the ingredient snapshot', () => {
    expect(INGREDIENTS).toHaveLength(3763)
    expect(SHOP_FACTS).toHaveLength(525)
    expect([...fixture.keys()].filter((n) => !INGREDIENTS.some((i) => i.name === n))).toEqual([])
  })

  it('gives every ingredient the facts the old rules gave it, in its own category', () => {
    const differ = INGREDIENTS.filter(({ name, category }) => {
      const want = { ...oldFacts(name, category), ...SINCE[name] }
      const { buy_unit: _, unit_g: __, piece_g: ___, pack_margin: ____, count_words: _____, stk_head_max: ______, ...got } = fixture.get(name) ?? NO_FACTS
      return JSON.stringify({ ...want, piece_g: null }) !== JSON.stringify({ ...NO_FACTS, ...got, piece_g: null })
    })
    expect(differ.map((i) => i.name)).toEqual([])
  })

  it('shows the weight of one piece as piece_g', () => {
    const differ = SHOP_FACTS.filter((f) => (f.unit_g?.stk ?? null) !== f.piece_g || (OLD.pieceGrams[f.name] && OLD.pieceGrams[f.name] !== f.piece_g))
    expect(differ.map((f) => f.name)).toEqual([])
  })

  it('keys, freezer choice and have-review stage come out the same for every ingredient', () => {
    const differ = INGREDIENTS.filter(({ name, category, label }) =>
      listKeyOf(name, factsOf(name)) !== oldListKey(name)
      || isFreezable(factsOf(name), category) !== oldFreezable(name, category)
      || stageOf({ key: name, name: label, category }) !== oldStage(name, label, category))
    expect(differ.map((i) => i.name)).toEqual([])
  })
})
