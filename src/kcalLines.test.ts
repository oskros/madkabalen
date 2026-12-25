import { describe, expect, it } from 'vitest'
import goldenText from './kcalLines.golden.json?raw'
import { Facts, parse as parseLine, persons, printedGrams, resolveLines, round1, Vocab, type FactRows, type Line, type LineRow } from '../supabase/functions/_shared/kcalLines'
import type { LeadWords } from '../supabase/functions/_shared/leadWords'

/** oar_configs scripts/meal-plans/kcal/golden.json, byte for byte; its test_model.py holds the same hash. */
const GOLDEN_SHA256 = '6d7e80258b30d1d55f4f79d8040c51805b457a37d4ca3c05ad962ef4b075475c'

type Case = { kind: string; rules: number[]; servings: string | null; yield_unit?: string; servings_fixed?: boolean; meal_type?: string; steps?: string[]; line: Line; expected: LineRow }
const golden = JSON.parse(goldenText) as { facts: FactRows; cases: Case[] }
/** The stored unit and modifier words, which golden.json carries whole. */
const WORDS = { unit_words: golden.facts.unit_words, modifier_words: golden.facts.modifier_words }
const VOCAB = new Vocab(WORDS.unit_words, WORDS.modifier_words)
const parse = (raw: string, leads?: LeadWords) => parseLine(raw, leads, VOCAB)

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

describe('kcal line rules match model.py', () => {
  it('reads the same golden file as oar_configs', async () => {
    expect(await sha256(goldenText)).toBe(GOLDEN_SHA256)
    expect(golden.cases.length).toBeGreaterThanOrEqual(60)
    expect(new Set(golden.cases.flatMap((c) => c.rules))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]))
  })

  const f = new Facts(golden.facts)
  for (const c of golden.cases) {
    it(`${c.kind}: ${c.line.raw}`, () => {
      expect(resolveLines(f, { servings: c.servings, yield_unit: c.yield_unit, servings_fixed: c.servings_fixed, meal_type: c.meal_type, steps: c.steps, lines: [c.line] })[0]).toEqual(c.expected)
    })
  }
})

describe('kcal line parsing', () => {
  it('reads a printed total "i alt" as the line total, and "(ca. 125 g hver)" per piece', () => {
    expect(printedGrams('2 stk. fersk laksefilet (i alt ca. 200 g)', 2)).toEqual([200, 'printed_total'])
    expect(printedGrams('4 laksefileter med skindside, i alt ca. 800 g', 4)).toEqual([800, 'printed_total'])
    expect(printedGrams('2 - 3 stk. Teres Major af i alt 600 – 800 g.', 2.5)).toEqual([700, 'printed_total'])
    expect(printedGrams('2 stk. hele økologiske citroner (i alt ca.250g inden kogning)', 2)).toEqual([250, 'printed_total'])
    expect(printedGrams('4 stk. kyllingebrystfilet (ca. 800 g)', 4)).toEqual([800, 'printed_total'])
    expect(printedGrams('4 bøffer (ca. 125 g hver)', 4)).toEqual([500, 'printed_each'])
  })

  it('reads Danish letters as word characters, as Python does', () => {
    expect(printedGrams('4 bøffer (à 200 g)', 4)).toEqual([800, 'printed_each'])
    expect(parse('2 små løg').quantity).toBe(2)
  })

  it('reads a clove after preparation words', () => {
    for (const raw of ['5 revet fed hvidløg', '6 store fed hvidløg', '4 stk. fed hvidløg']) {
      expect(parse(raw).unit, raw).toBe('fed')
    }
    expect(parse('2 hakkede løg').unit).toBeNull()
  })

  it('counts the form a count word of the ingredient names, in the first words before a comma or number', () => {
    const f = new Facts({
      ...WORDS,
      ingredients: [{ name: 'savojkål', category: 'vegetable' }, { name: 'bladselleri', category: 'vegetable' }], shop: [], variants: [], nutrition: [],
      unit_grams: [{ ingredient: 'savojkål', unit: 'stk', grams: 800 }, { ingredient: 'savojkål', unit: 'blad', grams: 60 }, { ingredient: 'bladselleri', unit: 'stilk', grams: 30 }],
      count_words: [{ ingredient: 'savojkål', word: 'blade', unit: 'blad' }, { ingredient: 'savojkål', word: 'savojkålsblade', unit: 'blad' },
        { ingredient: 'bladselleri', word: 'bladselleri', unit: 'stilk' }],
    })
    const grams = (raw: string, ing: string) => resolveLines(f, { servings: '4', lines: [{ i: 0, raw, ing }] })[0].grams
    expect(grams('6-8 savojkålsblade', 'savojkål')).toBe(420)
    expect(grams('6 savoykåls blade', 'savojkål')).toBe(360)
    expect(grams('4 stk bladselleri', 'bladselleri')).toBe(120)
    expect(grams('1 stk. savojkål , 12 blade', 'savojkål')).toBe(800)
    expect(grams('1 savojkål delt i blade', 'savojkål')).toBe(800)
    expect(grams('175 bladselleri', 'bladselleri')).toBe(175)
  })

  it('reads the amount past a leading bullet, dash or lead word', () => {
    const leads = new Set(['evt.', 'ca.', 'minimum'])
    for (const raw of ['• 3 fed hvidløg', '- 3 fed hvidløg', 'evt. 3 fed hvidløg', 'Evt. ca. 3 fed hvidløg', 'evt., 3 fed hvidløg', '\ufeff3 fed\ufeff hvidløg']) {
      expect(parse(raw, leads), raw).toMatchObject({ quantity: 3, unit: 'fed', rest: 'hvidløg' })
    }
    expect(parse('minimum 20 fed hvidløg', leads)).toMatchObject({ quantity: 20, unit: 'fed' })
    expect(parse('evt. 1-2 dl fløde', leads)).toMatchObject({ quantity: 1.5, unit: 'dl', range: true })
    expect(parse('evt. 3 fed hvidløg').quantity).toBeNull()
    expect(parse('evt. salt', leads).rest).toBe('evt. salt')
    expect(parse('12 hele hvidløgsfed (kan udelades)', leads)).toMatchObject({ quantity: 12 })
    expect(parse('3 stk. hele fed hvidløg', leads)).toMatchObject({ quantity: 3, unit: 'fed' })
  })

  it('skips optional bread served on the side even with an amount', () => {
    const f = new Facts({ ...WORDS, ingredients: [{ name: 'brød', category: 'grain' }], shop: [], unit_grams: [], variants: [],
      nutrition: [{ ingredient: 'brød' }], lead_words: [{ word: 'evt.', optional: true }, { word: 'ca.', optional: false }] })
    const lines = ['Evt. 1 godt brød', 'ca. 1 godt brød', 'godt brød'].map((raw, i) => ({ i, raw, ing: 'brød' }))
    expect(resolveLines(f, { servings: '4', lines }).map((r) => r.rule)).toEqual(['served_with', 'no_piece_weight:stk', 'served_with'])
  })

  it('feeds no known number of people from jars, but a glass of a drink is a serving', () => {
    expect(persons({ servings: '6', yield_unit: 'glas' })).toBe(4)
    expect(persons({ servings: '6', yield_unit: 'glas', meal_type: 'drink' })).toBe(6)
  })

  it('reads ranges, mixed fractions and units', () => {
    expect(parse('1 1/2 dl fløde')).toMatchObject({ quantity: 1.5, unit: 'dl' })
    expect(parse('2-4 stk løg')).toMatchObject({ quantity: 3, unit: 'stk', range: true })
    expect(parse('4 stængler bladselleri').unit).toBe('stilk')
    expect(parse('1 constructor').unit).toBeNull()
    expect(parse('3 –4 store spsk. lun rødkål')).toMatchObject({ quantity: 3.5, unit: 'spsk', rest: 'lun rødkål', range: true })
  })

  it('takes a unit word after "stk." or modifier words as the unit', () => {
    expect(parse('12 stk. skiver rå oksefilet')).toMatchObject({ quantity: 12, unit: 'skive' })
    expect(parse('15 tynde store skiver chorizo')).toMatchObject({ quantity: 15, unit: 'skive', rest: 'chorizo' })
    expect(parse('4 stk. plader butterdej').unit).toBe('ark')
    expect(parse('2 store håndfulde ost').unit).toBe('håndfuld')
    expect(parse('1 lille bakke små gode tomater')).toMatchObject({ quantity: 1, unit: 'bakke', rest: 'små gode tomater' })
    expect(parse('2 stk. Pakker bacon i skiver').unit).toBe('pakke')
    expect(parse('2 bundter gulerødder med top')).toMatchObject({ unit: 'bundt', plain: [null, 'bundter gulerødder med top'] })
  })

  it('takes the form a line word names for an ingredient sold in two forms, a state word first', () => {
    const f = new Facts({
      ...WORDS,
      ingredients: [{ name: 'butterdej', category: 'grain' }], shop: [], nutrition: [], variants: [],
      unit_grams: [['stk', 275], ['ark', 75], ['plade', 75], ['rulle', 275], ['pakke', 275]].map(([unit, grams]) => ({ ingredient: 'butterdej', unit: String(unit), grams })),
      count_words: [
        ...[['plade', 'plade'], ['plader', 'plade']].map(([word, unit]) => ({ ingredient: 'butterdej', word, unit, scope: 'shape' as const })),
        ...[['frossen', 'plade'], ['frost', 'plade'], ['fersk', 'rulle'], ['rulle', 'rulle']].map(([word, unit]) => ({ ingredient: 'butterdej', word, unit, scope: 'state' as const })),
      ],
    })
    const grams = (raw: string) => resolveLines(f, { servings: '4', lines: [{ i: 0, raw, ing: 'butterdej' }] })[0].grams
    expect(['1 ark butterdej', '4 stk. plader butterdej', '6 ark butterdej (fra frost)', '1 stk. frossen butterdej', '1 plade butterdej, fersk', '1 ark butterdej (i rulle)', '1 pakke butterdej'].map(grams))
      .toEqual([75, 300, 450, 75, 275, 275, 275])
  })

  it('reads a weight after ca. inside the line as the line\'s grams, not the line\'s own amount', () => {
    expect(printedGrams('1 stk. stor ca 1,5 kg hel kylling', 1)).toEqual([1500, 'printed_total'])
    expect(printedGrams('1 okseculotte ca. 1-1,5 kg', 1)).toEqual([1250, 'printed_total'])
    expect(printedGrams('2 kyllingebryst ca. 150 g pr. stk.', 2)).toEqual([300, 'printed_each'])
    expect(printedGrams('ca. 500 g kartofler', null)).toBeNull()
    expect(printedGrams('evt. ca. 200 g ost', null)).toBeNull()
    expect(printedGrams('2 kg kartofler, skåret i ca 2 cm tern', 2)).toBeNull()
    expect(printedGrams('0,5 stk. ciabattabrød (eller ca. 150 g lyst daggammelt brød)', 0.5)).toBeNull()
    expect(printedGrams('4 stk. havkat fileter af ca. 75 – 100 g', 4)).toEqual([350, 'printed_each'])
  })
  it('reads a weight printed after a comma as the line\'s grams', () => {
    expect(printedGrams('1 fersk lakseside, ca. 1 kg', 1)).toEqual([1000, 'printed_total'])
    expect(printedGrams('2 kyllingebryster, ca. 150 g pr. stk.', 2)).toEqual([300, 'printed_each'])
    expect(printedGrams('1 stk. 1,5 kg kylling', 1)).toBeNull()
  })

  it('keeps the unit of a range with a fraction in its upper bound', () => {
    expect(parse('1-1¼ kg oksetykkam')).toMatchObject({ quantity: 1.125, unit: 'kg' })
    expect(parse('1- 1½ kg kartofler')).toMatchObject({ quantity: 1.25, unit: 'kg' })
  })

  it('counts the noun after the modifier words, as a form or by a sourced size', () => {
    const f = new Facts({
      ...WORDS,
      ingredients: [{ name: 'kyllingebryst', category: 'meat' }, { name: 'løg', category: 'vegetable' }, { name: 'agurk', category: 'vegetable' }],
      shop: [], nutrition: [], variants: [],
      unit_grams: [['kyllingebryst', 'stk', 170], ['kyllingebryst', 'inderfilet', 40], ['løg', 'stk', 110], ['løg', 'lille', 60], ['løg', 'stor', 230], ['agurk', 'stk', 300]]
        .map(([ingredient, unit, grams]) => ({ ingredient: String(ingredient), unit: String(unit), grams })),
      count_words: [['kyllingebryst', 'kyllingeinderfileter', 'inderfilet'], ['løg', 'løg', 'stk']].map(([ingredient, word, unit]) => ({ ingredient, word, unit })),
    })
    const grams = (raw: string, ing: string) => resolveLines(f, { servings: '4', lines: [{ i: 0, raw, ing }] })[0].grams
    expect(grams('12 stk. kyllingeinderfileter', 'kyllingebryst')).toBe(480)
    expect(grams('2 store røde løg', 'løg')).toBe(460)
    expect(grams('2 løg, store', 'løg')).toBe(220)
    expect(grams('6 cm agurk', 'agurk')).toBe(1800)
  })

  it('rounds half to even like Python', () => {
    expect([round1(0.25), round1(0.75), round1(1.25), round1(4.55), round1(4.65)]).toEqual([0.2, 0.8, 1.2, 4.5, 4.7])
  })
})

describe('kcal line rules', () => {
  const f = new Facts({
    ...WORDS,
    ingredients: [{ name: 'olivenolie', category: 'oil', fat_kind: 'oil' }, { name: 'palmin', category: 'oil', fat_kind: 'fat' }, { name: 'oksekød', category: 'meat' },
      { name: 'smør', category: 'dairy', fat_kind: 'butter' }, { name: 'kylling', category: 'meat' }],
    shop: [], unit_grams: [{ ingredient: 'oksekød', unit: 'stk', grams: 200 }], nutrition: [], variants: [],
    frying_words: ['fritur', 'friter', 'fritér', 'dybsteg'].map((stem) => ({ stem })),
    part_words: golden.facts.part_words,
  })
  const lines = (...rows: [string, string][]) => ({ servings: '4', lines: rows.map(([raw, ing], i) => ({ i, raw, ing })) })

  it('gives a bare fat line the fat per person its steps state, unless a line of that fat has an amount', () => {
    const g = new Facts({ ...WORDS, ingredients: [{ name: 'olivenolie', category: 'oil', fat_kind: 'oil' }, { name: 'smør', category: 'dairy', fat_kind: 'butter' }],
      shop: [], unit_grams: [], nutrition: [], variants: [], step_fat_words: golden.facts.step_fat_words })
    const withSteps = (steps: string[], ...rows: [string, string][]) => resolveLines(g, { ...lines(...rows), steps })
    const [oil, butter] = withSteps(['Steg løgene i 1/2 spsk. olie pr. person.', 'Vend kartoflerne med 1 tsk. olivenolie pr. person.'],
      ['olivenolie, EVOO', 'olivenolie'], ['smør', 'smør'])
    expect(oil).toMatchObject({ rule: 'fat_steps_per_person', evidence: '1/2 spsk. olie pr. person; 1 tsk. olivenolie pr. person' })
    expect(oil.grams).toBeCloseTo((0.5 + 1 / 3) * 13.8 * 4, 1)
    expect(butter).toMatchObject({ rule: 'fat_per_serving', grams: 60 })
    expect(withSteps(['Pisk dressingen med 1/2 spsk. olie pr. person.'], ['2 spsk. olivenolie', 'olivenolie'], ['olivenolie til stegning', 'olivenolie'])
      .map((x) => x.rule)).toEqual(['volume', 'fat_per_serving'])
  })

  it('weighs a leaf per leaf and never as a whole head', () => {
    const rows = (ug: FactRows['unit_grams']) => resolveLines(new Facts({ ...WORDS, ingredients: [{ name: 'hvidkål', category: 'vegetable' }], shop: [], unit_grams: ug, nutrition: [], variants: [] }),
      lines(['6 blad hvidkål', 'hvidkål']))[0]
    const head = { ingredient: 'hvidkål', unit: 'stk', grams: 1200 }
    expect(rows([head])).toMatchObject({ status: 'unresolved', rule: 'no_piece_weight:blad' })
    expect(rows([head, { ingredient: 'hvidkål', unit: 'blad', grams: 40 }]).grams).toBe(240)
  })

  it('costs a chicken fillet or sausage as that part, not the whole bird', () => {
    expect(resolveLines(f, lines(['2 kyllingefileter', 'kylling'], ['8 kyllingepølser', 'kylling'])).map((x) => x.ing))
      .toEqual(['kyllingebryst', 'kyllingepølse'])
  })

  it('keeps a line that counts the bird, or calls it whole, as the whole bird', () => {
    expect(resolveLines(f, lines(['1 stk. hel kylling (eller kyllingelår)', 'kylling'], ['1 kg hel kylling parteret i fx underlår og bryststykker', 'kylling'],
      ['4 stk. helt kyllingelår', 'kylling'], ['600 g udbenet kyllingeoverlår', 'kylling'])).map((x) => x.ing))
      .toEqual(['kylling', 'kylling', 'kyllingelår', 'kyllingeoverlår'])
  })

  it('takes half a litre of oil, and palmin, as frying fat when the steps fry', () => {
    const r = { ...lines(['½ l olivenolie', 'olivenolie'], ['4 dl olivenolie', 'olivenolie'], ['1 kg palmin', 'palmin']), steps: ['Kartoflerne friturestegtes.'] }
    expect(resolveLines(f, r).map((x) => [x.rule, x.grams])).toEqual([['deep_fry', 460], ['volume', 368], ['deep_fry', 1000]])
  })

  it('counts half a litre that nothing fries in full, and a frying word in the line always fries', () => {
    const r = { ...lines(['5 dl olivenolie', 'olivenolie'], ['1 l olie til fritering', 'olivenolie']), steps: ['Blend olien med kørvel.'] }
    expect(resolveLines(f, r).map((x) => [x.rule, x.grams])).toEqual([['volume', 460], ['deep_fry', 920]])
    expect(resolveLines(f, { ...r, steps: ['Fritér rejerne.'] })[0].rule).toBe('deep_fry')
  })

  it("takes a line's own unit weights before the ingredient's; a size word without a stored size keeps the medium weight", () => {
    const r = lines(['smør til formen', 'smør'], ['olivenolie på spray', 'olivenolie'], ['4 stk lille oksekød', 'oksekød'], ['4 stk oksekød', 'oksekød'], ['olivenolie', 'olivenolie'], ['4 stk lille oksekød', 'oksekød'])
    Object.assign(r.lines[0], { au: { none: 15 } })
    Object.assign(r.lines[1], { au: { none: '2.5' } })
    Object.assign(r.lines[2], { au: { stk: 62.5 } })
    expect(resolveLines(f, r).map((x) => [x.rule, x.grams])).toEqual([
      ['line_default', 15], ['line_default', 2.5], ['piece', 250], ['piece', 800], ['fat_per_serving', 55.2], ['piece', 800]])
  })

  it('counts the eaten share of a line the review gave a role, instead of the frying rule', () => {
    const r = lines(['½ l olivenolie', 'olivenolie'], ['2 dl olivenolie', 'olivenolie'], ['1 kg palmin', 'palmin'], ['1 kg palmin', 'palmin'])
    Object.assign(r.lines[0], { role: 'pan_fry_fat', share: 0.2 })
    Object.assign(r.lines[1], { role: 'pickle_liquid', share: '0.5' })
    Object.assign(r.lines[3], { role: 'salt_crust', share: 0 })
    expect(resolveLines(f, { ...r, steps: ['Fritér klejnerne.'] }).map((x) => [x.status, x.rule, x.grams])).toEqual([
      ['grams', 'role:pan_fry_fat', 92], ['grams', 'role:pickle_liquid', 92], ['grams', 'deep_fry', 1000],
      ['skip', 'role:salt_crust', null]])
  })
})
