import { describe, expect, it } from 'vitest'
import { formatAmount } from './text'
import { addedCount, amountVariants, boughtWith, exactHit, fold, historyFor, matches, rank, related, savedSpelling, shownOf, summarise, tapped, tier, typedHit, typeText, type Hit, type Past, type Shown } from './addSearch'

let n = 0
function past(over: Partial<Past>): Past {
  return {
    id: String(n++), list_id: 'L', name: 'Sødmælk', key: 'sødmælk', category: 'dairy', qty: null, unit: null, family: null,
    plan_id: null, created_at: '2026-11-01T10:00:00Z', checked_at: null, ...over,
  }
}

describe('tier', () => {
  it('ranks prefix, then word start, then inside the word', () => {
    expect(tier('Sødmælk', 'sødm')).toBe(0)
    expect(tier('Hakket oksekød', 'okse')).toBe(1)
    expect(tier('Letmælk', 'mælk')).toBe(2)
    expect(tier('Yoghurt', 'sødm')).toBe(-1)
  })
  it('ignores case and keeps æøå apart', () => {
    expect(tier('ÆBLER', fold('æb'))).toBe(0)
    expect(tier('Øko æg', fold('ØKO'))).toBe(0)
    expect(tier('Abrikos', fold('å'))).toBe(-1)
    expect(tier('Ål', fold('å'))).toBe(0)
  })
})

describe('rank', () => {
  it('drops catalog names that only match through an alias (sødm gave Yoghurt)', () => {
    const got = rank('sødm', [], ['yoghurt', 'sødmælk'])
    expect(got.map((k) => k.name)).toEqual(['sødmælk'])
  })
  it('puts prefix matches before word starts, then by how often and how lately it was bought', () => {
    const known = summarise([
      past({ name: 'Letmælk', key: 'letmælk' }),
      past({ name: 'Letmælk', key: 'letmælk' }),
      past({ name: 'Mælk', key: 'mælk' }),
      past({ name: 'Mælkechokolade', key: 'mælkechokolade', created_at: '2026-11-20T10:00:00Z' }),
      past({ name: 'Kondenseret mælk', key: 'kondenseret mælk' }),
    ])
    expect(rank('mælk', known, []).map((k) => k.key)).toEqual(['mælkechokolade', 'mælk', 'kondenseret mælk', 'letmælk'])
  })
  it('prefers often bought over recently bought within a tier', () => {
    const known = summarise([
      past({ name: 'Mælk', key: 'mælk' }),
      past({ name: 'Mælk', key: 'mælk' }),
      past({ name: 'Mælkechokolade', key: 'mælkechokolade', created_at: '2026-11-20T10:00:00Z' }),
    ])
    expect(rank('mæ', known, []).map((k) => k.key)).toEqual(['mælk', 'mælkechokolade'])
  })
  it('puts household history ahead of catalog names', () => {
    const known = summarise([past({ name: 'Sødmælk', key: 'sødmælk' })])
    expect(rank('sød', known, ['sød kartoffel', 'sødmælk']).map((k) => k.key)).toEqual(['sødmælk', 'sød kartoffel'])
  })
  it('ranks history first, then catalog names by how many recipes use them (sød gave Sød paprika before Sødmælk)', () => {
    const known = summarise([past({ name: 'Sødmælk', key: 'sødmælk' })])
    const catalog = [
      { name: 'sød kartoffel', recipes: 40, family: null },
      { name: 'sød paprika', recipes: 210, family: null },
      { name: 'sødmælk', recipes: 90, family: 'mælk' },
      { name: 'kartoffel', recipes: 500, family: null },
    ]
    expect(rank('sød', known, catalog).map((k) => k.key)).toEqual(['sødmælk', 'sød paprika', 'sød kartoffel'])
    expect(rank('sød', [], catalog).map((k) => k.key)).toEqual(['sød paprika', 'sødmælk', 'sød kartoffel'])
  })
  it('gives the same order on every keystroke for a few thousand catalog names', () => {
    const known = summarise([past({ name: 'Sødmælk', key: 'sødmælk' }), past({ name: 'Smør', key: 'smør' })])
    const catalog = Array.from({ length: 3000 }, (_, i) => ({ name: `sød vare ${i}`, recipes: i % 97, family: null }))
    const first = rank('sød', known, catalog).map((k) => k.key)
    expect(first[0]).toBe('sødmælk')
    expect(rank('sød', known, [...catalog].reverse()).map((k) => k.key)).toEqual(first)
    const t = performance.now()
    for (const q of ['s', 'sø', 'sød', 'sødm']) matches(q, known, catalog, false)
    expect((performance.now() - t) / 4).toBeLessThan(50)
  })
  it('treats items typed without a key by their name', () => {
    const known = summarise([past({ name: 'Opvasketabs', key: '' })])
    expect(rank('opv', known, []).map((k) => k.key)).toEqual(['opvasketabs'])
  })
})

describe('amount variants', () => {
  const known = summarise([
    past({ qty: 2, unit: 'l' }),
    past({ qty: 2, unit: 'l' }),
    past({ qty: 1, unit: 'l', created_at: '2026-11-03T10:00:00Z' }),
    past({ qty: 6, unit: 'l' }),
    past({ qty: 3, unit: 'dl', plan_id: 'P' }),
    past({ qty: 3, unit: 'dl', plan_id: 'P' }),
    past({ qty: 3, unit: 'dl', plan_id: 'P' }),
  ])
  it('keeps the one or two most common amounts the household typed, not recipe amounts', () => {
    expect(amountVariants(known[0]).map((a) => formatAmount(a.qty, a.unit))).toEqual(['2 l', '1 l'])
  })
  it('come right after their plain row', () => {
    const { hits } = matches('sødm', known, [], false)
    expect(hits.map((h) => `${h.name}${h.qty ? `, ${formatAmount(h.qty, h.unit)}` : ''}`)).toEqual(['Sødmælk', 'Sødmælk, 2 l', 'Sødmælk, 1 l'])
  })
  it('are left out when an amount is typed', () => {
    expect(matches('sødm', known, [], true).hits).toHaveLength(1)
  })
})

describe('related', () => {
  it('suggests the rest of the milk group and other milks the household knows', () => {
    const known = summarise([past({}), past({ name: 'Kondenseret mælk', key: 'kondenseret mælk' })])
    const got = related(known[0], known, [], [], new Set())
    expect(got.map((h) => h.key)).toEqual(['mælk', 'letmælk', 'minimælk', 'skummetmælk', 'kondenseret mælk'])
  })
  it('uses the produce family', () => {
    const known = summarise([
      past({ name: 'Cherrytomat', key: 'cherrytomat', family: 'tomat' }),
      past({ name: 'Bøftomat', key: 'bøftomat', family: 'tomat' }),
      past({ name: 'Agurk', key: 'agurk' }),
    ])
    expect(related(known[0], known, [], [], new Set()).map((h) => h.key)).toEqual(['bøftomat'])
  })
  it('adds what is often bought on the same trip, and skips what the matches already show', () => {
    const rows = [
      past({ name: 'Rugbrød', key: 'rugbrød', checked_at: '2026-11-01T10:00:00Z' }),
      past({ name: 'Smør', key: 'smør', checked_at: '2026-11-01T10:05:00Z' }),
      past({ name: 'Æg', key: 'æg', checked_at: '2026-11-01T10:06:00Z' }),
      past({ name: 'Rugbrød', key: 'rugbrød', checked_at: '2026-11-08T10:00:00Z' }),
      past({ name: 'Smør', key: 'smør', checked_at: '2026-11-08T10:01:00Z' }),
      past({ name: 'Æg', key: 'æg', checked_at: '2026-11-08T14:00:00Z' }),
      past({ name: 'Æg', key: 'æg', list_id: 'other', checked_at: '2026-11-08T10:00:00Z' }),
    ]
    expect([...boughtWith('rugbrød', rows)]).toEqual([['smør', 2], ['æg', 1]])
    const known = summarise(rows)
    const bread = known.find((k) => k.key === 'rugbrød')!
    expect(related(bread, known, [], rows, new Set()).map((h) => h.key)).toEqual(['smør', 'æg'])
    expect(related(bread, known, [], rows, new Set(['smør'])).map((h) => h.key)).toEqual(['æg'])
  })
  it('keeps to five', () => {
    const known = summarise([past({}), ...['a', 'b', 'c'].map((x) => past({ name: `${x} mælk`, key: `${x} mælk` }))])
    expect(related(known[0], known, [], [], new Set())).toHaveLength(5)
  })
})

describe('historyFor', () => {
  const gifts = past({ id: 'g', list_id: 'GIFTS', name: 'Lego', key: 'lego' })
  const oldGifts = past({ id: 'o', list_id: 'XMAS', name: 'Puslespil', key: 'puslespil' })
  const milk = past({ id: 'm', list_id: 'SHOP', name: 'Mælk', key: 'mælk' })
  const fresh = past({ id: 'f', list_id: 'GIFTS', name: 'Bog', key: 'bog' })

  it('draws on every list of the same kind, without counting an item twice', () => {
    expect(historyFor([gifts, oldGifts, milk], [gifts, fresh], new Set(['GIFTS', 'XMAS'])).map((p) => p.id)).toEqual(['g', 'o', 'f'])
  })

  it('leaves out lists of other kinds', () => {
    expect(historyFor([gifts, milk], [fresh], new Set(['SHOP'])).map((p) => p.id)).toEqual(['m'])
  })

  it('suggests nothing from the grocery catalogue when it is left out', () => {
    expect(matches('le', summarise(historyFor([gifts, milk], [], new Set(['GIFTS']))), [], false).hits.map((h) => h.name)).toEqual(['Lego'])
  })
})

describe('frozen results', () => {
  const hit = (name: string): Hit => ({ id: fold(name), key: fold(name), name, category: 'other', qty: null, unit: null })
  const toma: Shown = { typed: { text: 'Toma', name: 'Toma', qty: null, unit: null }, hits: ['Tomatpuré', 'Tomater', 'Tomatpassata'].map(hit), related: [], often: false }
  const often: Shown = { typed: null, hits: ['Mælk', 'Tomatpuré'].map(hit), related: [], often: true }

  it('a tap on a match clears the field, keeps the matches in place and drops the typed row', () => {
    const f = tapped(typeText('Toma'), toma, false)
    expect(f.text).toBe('')
    expect(shownOf(f, often).hits).toBe(toma.hits)
    expect(shownOf(f, often).typed).toBeNull()
  })
  it('adding the typed text keeps its row, now on the list', () => {
    const f = tapped(typeText('Toma'), toma, true)
    expect(shownOf(f, often)).toBe(toma)
  })
  it('a second tap keeps the first list rather than the one for the empty field', () => {
    const f = tapped(tapped(typeText('Toma'), toma, false), often, false)
    expect(shownOf(f, often).hits.map((h) => h.name)).toEqual(['Tomatpuré', 'Tomater', 'Tomatpassata'])
  })
  it('typing again shows fresh results', () => {
    const tom: Shown = { ...toma, typed: { text: 'Tom', name: 'Tom', qty: null, unit: null } }
    expect(shownOf(typeText('Tom'), tom)).toBe(tom)
  })
  it('the typed row is its own line, keyed by the typed name', () => {
    expect(typedHit({ text: '2 l Mælk', name: 'Mælk', qty: 2, unit: 'l' })).toMatchObject({ id: 'typed', key: 'mælk', qty: 2, unit: 'l' })
  })
  it('counts what this visit added and is still on the list', () => {
    expect(addedCount(new Set(['a', 'b', 'c']), new Set(['a', 'c', 'x']))).toBe(2)
  })
})

describe('exactHit', () => {
  const typed = (name: string, qty: number | null = null) => ({ text: name, name, qty, unit: null })
  const shop = [{ name: 'bleer', category: 'personal', uses: 50, aliases: ['bleer str 4'] }]
  it('finds the catalogue row that is the typed text, so bleer shows once', () => {
    const { hits } = matches('bleer', [], [], false, 8, shop)
    expect(exactHit(typed('bleer'), hits)?.key).toBe('bleer')
  })
  it('ignores case and spacing', () => {
    expect(exactHit(typed(' Bleer '), [typedHit(typed('bleer'))])).not.toBeNull()
  })
  it('keeps the typed row for anything else', () => {
    expect(exactHit(typed('bleer str 4'), matches('bleer str 4', [], [], false, 8, shop).hits)).toBeNull()
    expect(exactHit(typed('blee'), matches('blee', [], [], false, 8, shop).hits)).toBeNull()
  })
  it('skips amount rows, which add a different line', () => {
    const known = summarise([past({ name: 'Bleer', key: 'bleer', qty: 2, unit: 'pk' })])
    const hits = matches('bleer', known, [], false).hits.filter((h) => h.qty !== null)
    expect(hits.length).toBeGreaterThan(0)
    expect(exactHit(typed('bleer'), hits)).toBeNull()
  })
})

describe('savedSpelling', () => {
  it('shows the typed text with the name as it will be saved', () => {
    expect(savedSpelling({ text: 'Nudle', name: 'nudle', qty: null, unit: null })).toBe('nudle')
    expect(savedSpelling({ text: '2 Køkkenruller', name: 'køkkenruller', qty: 2, unit: null })).toBe('2 køkkenruller')
    expect(savedSpelling({ text: 'Earl Grey', name: 'Earl Grey', qty: null, unit: null })).toBe('Earl Grey')
  })
})
