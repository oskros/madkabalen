import { useState } from 'react'
import * as api from './api'
import type { Household, StoreChain } from './api'
import { Chip, SaveError } from './Controls'
import { ConfirmSheet } from './Sheet'
import { chainChoice, isOwnOrder, sameOrder } from './storeChains'
import type { StoreOrder } from './shoppingLists'

type Written = { store_chain: string | null; store_order: StoreOrder }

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
      <div className="segmented" role="group" aria-label={label}>
        {chains.map((c) => <Chip key={c.id} type="button" on={current?.id === c.id} onClick={() => pick(c)}>{c.name}</Chip>)}
        <Chip type="button" on={(noneIsChoice || unknown) && chainId === null} onClick={() => pick(null)}>{none}</Chip>
      </div>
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
