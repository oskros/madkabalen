import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Household, StoreChain } from './api'

const storeChains = vi.fn<() => Promise<StoreChain[]>>()
vi.mock('./api', () => ({ storeChains: () => storeChains(), updateHousehold: vi.fn() }))

import { movableZones } from './shoppingLists'
import { StoreChainPicker } from './StoreChainPicker'
import { chainChoice, chainOrder, isOwnOrder, loadStoreChains, orderSummary } from './storeChains'

const NETTO: StoreChain = { id: 'netto', name: 'Netto', store_order: ['produce', 'meat', 'bread', 'pantry', 'chilled', 'frozen', 'household', 'drinks'] }
const BILKA: StoreChain = { id: 'bilka', name: 'Bilka', store_order: ['bread', 'produce', 'pantry', 'meat', 'chilled', 'frozen', 'drinks', 'household'] }
const ids = (order: Record<string, number>) => movableZones(order).map((z) => z.id)

describe('store chains', () => {
  beforeEach(() => storeChains.mockReset())

  it('picking a chain saves the chain and its order as the store order', () => {
    const choice = chainChoice(NETTO)
    expect(choice.store_chain).toBe('netto')
    expect(ids(choice.store_order)).toEqual(NETTO.store_order)
  })

  it('Ved ikke saves no chain and the standard order', () => {
    expect(chainChoice(null)).toEqual({ store_chain: null, store_order: {} })
  })

  it('the summary names the chain, and says tilpasset once the order moves off it', () => {
    expect(orderSummary(chainOrder(NETTO.store_order), NETTO)).toBe('Netto')
    const moved = chainOrder(['meat', 'produce', 'bread', 'pantry', 'chilled', 'frozen', 'household', 'drinks'])
    expect(orderSummary(moved, NETTO)).toBe('Netto, tilpasset')
    expect(isOwnOrder(moved, NETTO)).toBe(true)
  })

  it('without a chain the summary keeps the standard wording', () => {
    expect(orderSummary({}, undefined)).toBe('Standardrækkefølge')
    expect(orderSummary(chainOrder(NETTO.store_order), undefined)).toBe('Egen rækkefølge')
    expect(isOwnOrder({}, undefined)).toBe(false)
  })

  it('compares orders by where the zones end up, not by the stored ranks', () => {
    const sparse = { bread: -1 }
    expect(orderSummary(sparse, BILKA)).toBe('Bilka')
    expect(orderSummary({ ...chainOrder(BILKA.store_order), unfiled: 99 }, BILKA)).toBe('Bilka')
  })

  it('loads the chains once, and tries again after a failure', async () => {
    storeChains.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([NETTO, BILKA])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await loadStoreChains()).toEqual([])
    expect(await loadStoreChains()).toEqual([NETTO, BILKA])
    expect(await loadStoreChains()).toEqual([NETTO, BILKA])
    expect(storeChains).toHaveBeenCalledTimes(2)
  })
})

describe('StoreChainPicker', () => {
  const household = (store_chain: string | null) => ({ id: 'H', store_chain, store_order: {} }) as unknown as Household
  const render = (h: Household, chains = [NETTO, BILKA], noneIsChoice = false) =>
    renderToStaticMarkup(<StoreChainPicker household={h} chains={chains} label="Butikskæde" none={noneIsChoice ? 'Ingen' : 'Ved ikke'} noneIsChoice={noneIsChoice} onChange={() => {}} />)
  const options = (html: string) => [...html.matchAll(/<option([^>]*)>([^<]+)<\/option>/g)].filter((m) => !m[1].includes('disabled')).map((m) => m[2])
  const picked = (html: string) => [...html.matchAll(/<option[^>]*selected=""[^>]*>([^<]+)<\/option>/g)].map((m) => m[1])

  it('lists the chains in their order, then Ved ikke, with the saved chain picked', () => {
    const html = render(household('bilka'))
    expect(html).toContain('aria-label="Butikskæde"')
    expect(options(html)).toEqual(['Netto', 'Bilka', 'Ved ikke'])
    expect(picked(html)).toEqual(['Bilka'])
  })

  it('asks for a chain in a family that has not picked', () => {
    expect(picked(render(household(null)))).toEqual(['Vælg kæde'])
  })

  it('in Indstillinger names the no-chain choice Ingen and shows it picked for a family without a chain', () => {
    const html = render(household(null), [NETTO, BILKA], true)
    expect(options(html)).toEqual(['Netto', 'Bilka', 'Ingen'])
    expect(picked(html)).toEqual(['Ingen'])
    expect(picked(render(household('netto'), [NETTO, BILKA], true))).toEqual(['Netto'])
  })

  it('renders nothing until the chains are there', () => {
    expect(render(household(null), [])).toBe('')
  })
})
