import { describe, expect, it } from 'vitest'
import goldenText from './kcalLines.golden.json?raw'
import { Facts, parse, printedGrams, resolveLines, round1, type FactRows, type Line, type LineRow } from '../supabase/functions/_shared/kcalLines'

/** oar_configs scripts/meal-plans/kcal/golden.json, byte for byte; its test_model.py holds the same hash. */
const GOLDEN_SHA256 = 'a5fd815bdd1fc2cc815c20c56ff71933989fa244954cde8f2e67f9cd9d64e09f'

type Case = { kind: string; rules: number[]; servings: string | null; yield_unit?: string; servings_fixed?: boolean; line: Line; expected: LineRow }
const golden = JSON.parse(goldenText) as { facts: FactRows; cases: Case[] }

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

describe('kcal line rules match model.py', () => {
  it('reads the same golden file as oar_configs', async () => {
    expect(await sha256(goldenText)).toBe(GOLDEN_SHA256)
    expect(golden.cases.length).toBeGreaterThanOrEqual(60)
    expect(new Set(golden.cases.flatMap((c) => c.rules))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))
  })

  const f = new Facts(golden.facts)
  for (const c of golden.cases) {
    it(`${c.kind}: ${c.line.raw}`, () => {
      expect(resolveLines(f, { servings: c.servings, yield_unit: c.yield_unit, servings_fixed: c.servings_fixed, lines: [c.line] })[0]).toEqual(c.expected)
    })
  }
})

describe('kcal line parsing', () => {
  it('reads Danish letters as word characters, as Python does', () => {
    expect(printedGrams('4 bøffer (à 200 g)', 4)).toEqual([800, 'printed_each'])
    expect(parse('2 små løg').quantity).toBe(2)
  })

  it('reads ranges, mixed fractions and units', () => {
    expect(parse('1 1/2 dl fløde')).toMatchObject({ quantity: 1.5, unit: 'dl' })
    expect(parse('2-4 stk løg')).toMatchObject({ quantity: 3, unit: 'stk', range: true })
    expect(parse('4 stængler bladselleri').unit).toBe('stilk')
    expect(parse('1 constructor').unit).toBeNull()
    expect(parse('3 –4 store spsk. lun rødkål')).toMatchObject({ quantity: 3.5, unit: 'spsk', rest: 'lun rødkål', range: true })
  })

  it('takes a slice, sheet, spoon or dl after "stk." or a size word as the unit', () => {
    expect(parse('12 stk. skiver rå oksefilet')).toMatchObject({ quantity: 12, unit: 'skive' })
    expect(parse('15 tynde store skiver chorizo')).toMatchObject({ quantity: 15, unit: 'skive', rest: 'chorizo' })
    expect(parse('4 stk. plader butterdej').unit).toBe('ark')
    expect(parse('2 store håndfulde ost').unit).toBeNull()
    expect(parse('1 lille ds. kokosmælk (165 ml)').unit).toBeNull()
  })

  it('rounds half to even like Python', () => {
    expect([round1(0.25), round1(0.75), round1(1.25), round1(4.55), round1(4.65)]).toEqual([0.2, 0.8, 1.2, 4.5, 4.7])
  })
})

describe('kcal line rules', () => {
  const f = new Facts({
    ingredients: [{ name: 'olivenolie', category: 'oil' }, { name: 'palmin', category: 'oil' }],
    shop: [], unit_grams: [], nutrition: [], variants: [],
  })
  const lines = (...rows: [string, string][]) => ({ servings: '4', lines: rows.map(([raw, ing], i) => ({ i, raw, ing })) })

  it('weighs a leaf per leaf and never as a whole head', () => {
    const rows = (ug: FactRows['unit_grams']) => resolveLines(new Facts({ ingredients: [{ name: 'hvidkål', category: 'vegetable' }], shop: [], unit_grams: ug, nutrition: [], variants: [] }),
      lines(['6 blad hvidkål', 'hvidkål']))[0]
    const head = { ingredient: 'hvidkål', unit: 'stk', grams: 1200, per_serving: false }
    expect(rows([head])).toMatchObject({ status: 'unresolved', rule: 'no_piece_weight:blad' })
    expect(rows([head, { ingredient: 'hvidkål', unit: 'blad', grams: 40, per_serving: false }]).grams).toBe(240)
  })

  it('costs a chicken fillet or sausage as that part, not the whole bird', () => {
    expect(resolveLines(f, lines(['2 kyllingefileter', 'kylling'], ['8 kyllingepølser', 'kylling'])).map((x) => x.ing))
      .toEqual(['kyllingebryst', 'kyllingepølse'])
  })

  it('takes half a litre of oil, and palmin, as frying fat', () => {
    expect(resolveLines(f, lines(['½ l olivenolie', 'olivenolie'], ['4 dl olivenolie', 'olivenolie'], ['1 kg palmin', 'palmin']))
      .map((x) => [x.rule, x.grams])).toEqual([['deep_fry', 46], ['volume', 368], ['deep_fry', 100]])
  })
})
