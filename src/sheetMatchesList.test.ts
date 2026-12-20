import { describe, expect, it } from 'vitest'
import { buildList, formatQty, sheetAmount, type Line } from './grocery'
import { LEAD_WORDS, line } from './testFixtures'

const LINES: [string, Partial<Line>][] = [
  ['1 hel kylling', { name: 'kylling' }],
  ['500 g kylling', { name: 'kylling' }],
  ['4 stk kyllingelår', { name: 'kyllingelår' }],
  ['12 stk hopballe mølle kylling, vinger', { name: 'kyllingevinge' }],
  ['1 flæskesteg', { name: 'flæskesteg' }],
  ['1 and', { name: 'and' }],
  ['2 kg kalkun', { name: 'kalkun' }],
  ['4 stk. burgerboller', { name: 'burgerbolle' }],
  ['2 pitabrød', { name: 'pitabrød' }],
  ['8 tortillas', { name: 'tortilla' }],
  ['500 g hakket oksekød', { name: 'hakket oksekød' }],
  ['1 dåse hakkede tomater', { name: 'hakkede tomater' }],
  ['2 dåser kikærter', { name: 'kikærter' }],
  ['3 æg', { name: 'æg' }],
  ['2 fed hvidløg', { name: 'hvidløg' }],
  ['2 spsk olivenolie', { name: 'olivenolie' }],
  ['1 tsk spidskommen', { name: 'spidskommen' }],
  ['½ tsk chiliflager', { name: 'chiliflager' }],
  ['2 dl piskefløde', { name: 'piskefløde' }],
  ['1,5 dl mælk', { name: 'mælk' }],
  ['1 kg kartofler', { name: 'kartofler' }],
  ['2-3 gulerødder', { name: 'gulerod' }],
  ['½ løg', { name: 'løg' }],
  ['1 bundt persille', { name: 'persille' }],
  ['150 g laks', { name: 'laks', parsed_item: 'laks', parsed_quantity: 150, parsed_unit: 'g', quantity_basis: 'per_serving' }],
  ['400 g kyllingebryst', { name: 'kyllingebryst', parsed_item: 'kyllingebryst', parsed_quantity: 400, parsed_unit: 'g', quantity_basis: 'total' }],
]
const SERVINGS = [1, 2, 2.75, 3, 3.25, 5, 6, 8, 10]
const PEOPLE = [undefined, 2, 4, 6]
const OWN = ['2', '4', '6']

const pieces = (u: string | null) => u === null || u === 'stk'
const numberOf = (amount: string) => amount.split(' ')[0].split('-').pop()!

describe('the recipe sheet and the shopping list count the same amount for a line', () => {
  it('across lines, servings and households', () => {
    let compared = 0
    for (const [raw, over] of LINES) for (const own of OWN) for (const servings of SERVINGS) for (const people of PEOPLE) {
      const l = line('r', 0, raw, { recipe_servings: own, ...over })
      const items = buildList([l], servings, new Map(), people, LEAD_WORDS)
      const sheet = sheetAmount(raw, l, servings, Number(own), people, LEAD_WORDS)
      const where = `${raw} for ${servings} (recipe ${own}, ${people ?? '?'} people)`
      expect(sheet, where).not.toBeNull()
      expect(items, where).toHaveLength(1)
      const [listed] = items[0].amounts
      if (l.shop?.pack_margin != null) continue
      const unit = sheet!.amount.split(' ')[1] ?? null
      if (listed.unit !== null && !(pieces(listed.unit) && unit === null) && !unit?.startsWith(listed.unit)) continue
      expect(numberOf(sheet!.amount), where).toBe(formatQty(listed.qty!))
      compared++
    }
    expect(compared).toBeGreaterThan(LINES.length * OWN.length * SERVINGS.length * PEOPLE.length * 0.9)
  })

  it('keeps the cooking amount where the list rounds up to whole packs', () => {
    const persille = line('r', 0, '1 bundt persille', { name: 'persille' })
    expect(persille.shop?.pack_margin).not.toBeNull()
    expect(sheetAmount(persille.raw, persille, 2, 4, 2, LEAD_WORDS)?.amount).toBe('½ bundt')
    expect(buildList([persille], 2, new Map(), 2, LEAD_WORDS)[0].amounts[0]).toEqual({ qty: 1, unit: 'bundt' })
  })

  it('buys one roast for a bigger table and a bun for everyone at it', () => {
    const roast = line('r', 0, '1 flæskesteg', { name: 'flæskesteg' })
    expect(sheetAmount(roast.raw, roast, 6, 4, 4, LEAD_WORDS)?.amount).toBe('1')
    const buns = line('r', 0, '4 stk. burgerboller', { name: 'burgerbolle' })
    expect(sheetAmount(buns.raw, buns, 3, 4, 4, LEAD_WORDS)?.amount).toBe('4 stk')
    expect(sheetAmount(buns.raw, buns, 3, 4, undefined, LEAD_WORDS)?.amount).toBe('3 stk')
  })

  it('keeps one whole chicken for a bigger table, while grams of chicken and chicken parts scale', () => {
    const chicken = line('r', 0, '1 hel kylling', { name: 'kylling' })
    expect(chicken.shop?.whole_joint).toBe(true)
    expect(sheetAmount(chicken.raw, chicken, 6, 4, 6, LEAD_WORDS)?.amount).toBe('1')
    expect(buildList([chicken], 6, new Map(), 6, LEAD_WORDS)[0].amounts[0].qty).toBe(1)
    const grams = line('r', 0, '500 g kylling', { name: 'kylling' })
    expect(sheetAmount(grams.raw, grams, 6, 4, 6, LEAD_WORDS)?.amount).toBe('750 g')
    expect(buildList([grams], 6, new Map(), 6, LEAD_WORDS)[0].amounts[0]).toEqual({ qty: 750, unit: 'g' })
    const thighs = line('r', 0, '4 stk kyllingelår', { name: 'kyllingelår' })
    expect(sheetAmount(thighs.raw, thighs, 6, 4, 6, LEAD_WORDS)?.amount).toBe('6 stk')
    expect(buildList([thighs], 6, new Map(), 6, LEAD_WORDS)[0].amounts[0].qty).toBe(6)
    const wings = line('r', 0, '12 stk hopballe mølle kylling, vinger', { name: 'kyllingevinge' })
    expect(sheetAmount(wings.raw, wings, 6, 4, 6, LEAD_WORDS)?.amount).toBe('18 stk')
  })

  it('scales a per-person line by the people it is for', () => {
    const laks = line('r', 0, '150 g laks', { name: 'laks', parsed_item: 'laks', parsed_quantity: 150, parsed_unit: 'g', quantity_basis: 'per_serving' })
    expect(sheetAmount(laks.raw, laks, 3, 4, 3, LEAD_WORDS)?.amount).toBe('450 g')
  })

  it('shows the source when the list reads another amount from the line than its text', () => {
    const odd = line('r', 0, '2 dåser hakkede tomater', { name: 'hakkede tomater', parsed_item: 'hakkede tomater', parsed_quantity: 800, parsed_unit: 'g', quantity_basis: 'total' })
    expect(sheetAmount(odd.raw, odd, 6, 4, 6, LEAD_WORDS)).toBeNull()
  })

  it('scales a line the list has no row for by servings alone', () => {
    expect(sheetAmount('2 spsk olie', undefined, 6, 4)?.amount).toBe('3 spsk')
  })
})
