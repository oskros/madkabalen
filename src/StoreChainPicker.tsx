import { useState } from 'react'
import * as api from './api'
import type { Household, StoreChain } from './api'
import { SaveError } from './Controls'
import { ConfirmSheet } from './Sheet'
import { chainChoice, isOwnOrder, sameOrder } from './storeChains'
import type { StoreOrder } from './shoppingLists'

type Written = { store_chain: string | null; store_order: StoreOrder }

const NONE = ''
const UNSET = '-'

export function StoreChainPicker({ household, chains, label, none, noneIsChoice = false, shown, onSaved, onChange }: {
  household: Household; chains: StoreChain[]; label: string; none: string; noneIsChoice?: boolean; shown?: StoreOrder
  onSaved?: (order: StoreOrder) => void; onChange: () => void
}) {
  const [written, setWritten] = useState<Written | null>(null)
  const [unknown, setUnknown] = useState(false)
  const [asking, setAsking] = useState<StoreChain | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  if (written && written.store_chain === household.store_chain && sameOrder(written.store_order, household.store_order)) setWritten(null)
  if (chains.length === 0) return null
  const { store_chain: chainId, store_order: saved } = written ?? household
  const order = shown ?? saved
  const current = chains.find((c) => c.id === chainId)
  const value = current ? current.id : (noneIsChoice || unknown) && chainId === null ? NONE : UNSET

  const save = async (chain: StoreChain | null) => {
    const choice = chainChoice(chain)
    setWritten(choice)
    setUnknown(chain === null)
    onSaved?.(choice.store_order)
    try {
      await api.updateHousehold(household.id, choice)
      setFailed(false)
    } catch {
      setWritten(null)
      setUnknown(false)
      onSaved?.(household.store_order)
      setFailed(true)
    }
    onChange()
  }
  const pick = (chain: StoreChain | null) => {
    if ((chain?.id ?? null) === chainId) return setUnknown(chain === null)
    if (isOwnOrder(order, current)) return setAsking(chain)
    save(chain)
  }

  return (
    <>
      <select className={`text-input chain-select${value === UNSET ? ' unset' : ''}`} aria-label={label} value={value}
        onChange={(e) => pick(e.target.value === NONE ? null : chains.find((c) => c.id === e.target.value) ?? null)}>
        {value === UNSET && <option value={UNSET} disabled hidden>Vælg kæde</option>}
        {chains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        <option value={NONE}>{none}</option>
      </select>
      {failed && <SaveError />}
      {asking !== undefined && (
        <ConfirmSheet title="Erstat egen rækkefølge?" action="Erstat" onClose={() => setAsking(undefined)} onConfirm={() => {
          const chain = asking
          setAsking(undefined)
          save(chain)
        }}>
          <p className="confirm-text">{asking ? `Afsnittene sorteres som hos ${asking.name}.` : 'Afsnittene sorteres i standardrækkefølge.'}</p>
        </ConfirmSheet>
      )}
    </>
  )
}
