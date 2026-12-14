import { useEffect, useState } from 'react'
import * as api from './api'
import type { StoreChain } from './api'
import { isDefaultOrder, movableZones, type StoreOrder } from './shoppingLists'

export const chainOrder = (zones: readonly string[]): StoreOrder => Object.fromEntries(zones.map((id, i) => [id, i]))

/** The order a family starts from: its chain's, or the standard one when it has not picked a chain. */
export const baseOrder = (chain: StoreChain | undefined): StoreOrder => (chain ? chainOrder(chain.store_order) : {})

export const sameOrder = (a: StoreOrder, b: StoreOrder) =>
  movableZones(a).map((z) => z.id).join() === movableZones(b).map((z) => z.id).join()

/** A family has its own order once it rearranges the zones away from where its chain, or the standard, put them. */
export const isOwnOrder = (order: StoreOrder, chain: StoreChain | undefined) => !sameOrder(order, baseOrder(chain))

export function orderSummary(order: StoreOrder, chain: StoreChain | undefined): string {
  if (chain) return isOwnOrder(order, chain) ? `${chain.name}, tilpasset` : chain.name
  return isDefaultOrder(order) ? 'Standardrækkefølge' : 'Egen rækkefølge'
}

/** What a household saves when it picks a chain, or none: the chain, and that chain's order as its store order. */
export const chainChoice = (chain: StoreChain | null): { store_chain: string | null; store_order: StoreOrder } =>
  ({ store_chain: chain?.id ?? null, store_order: chain ? chainOrder(chain.store_order) : {} })

let loading: Promise<StoreChain[]> | null = null

export function loadStoreChains(): Promise<StoreChain[]> {
  loading ??= api.storeChains().catch((e) => {
    console.error(e)
    loading = null
    return []
  })
  return loading
}

export function useStoreChains(): StoreChain[] {
  const [chains, setChains] = useState<StoreChain[]>([])
  useEffect(() => {
    let live = true
    loadStoreChains().then((c) => live && setChains(c))
    return () => { live = false }
  }, [])
  return chains
}
