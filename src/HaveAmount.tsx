import { useId, useState } from 'react'
import './haveAmount.css'
import { formatQty } from './grocery'
import { Minus, Plus } from './icons'
import { Sheet } from './Sheet'
import type { HaveAmount } from './shoppingLists'
import { capitalise, formatAmount } from './text'

const round2 = (n: number) => Math.round(n * 100) / 100

/** The toast after the amount at home covers an item. */
export const haveText = (name: string) => `Har ${name}.`

/** How much of a plan row the household has at home; the rest is bought. */
export function HaveSheet({ name, amount, onClose, onSave }: { name: string; amount: HaveAmount; onClose: () => void; onSave: (have: number) => void }) {
  const { need, unit, step } = amount
  const [have, setHave] = useState(amount.have)
  const labelId = useId()
  const down = () => setHave((h) => round2(Math.max(0, Math.ceil(h / step - 1e-9) * step - step)))
  const up = () => setHave((h) => round2(Math.min(need, Math.floor(h / step + 1e-9) * step + step)))
  const buy = round2(need - have)
  return (
    <Sheet onClose={onClose} title={capitalise(name)} size="s" closeX={false} footer={<>
      <button type="button" className="btn" onClick={onClose}>Annuller</button>
      <button type="button" className="btn primary" onClick={() => onSave(have)}>Gem</button>
    </>}>
      <div className="have-amount">
        <span className="have-amount-label" id={labelId}>Har allerede</span>
        <div className="have-amount-pick" role="group" aria-labelledby={labelId}>
          <button type="button" className="icon-btn mini" aria-label="Mindre" disabled={have <= 0} onClick={down}><Minus /></button>
          <output className="have-amount-count" aria-live="polite">{formatQty(have)}</output>
          <button type="button" className="icon-btn mini" aria-label="Mere" disabled={have >= need} onClick={up}><Plus /></button>
          {unit && <span className="have-amount-unit">{unit}</span>}
        </div>
      </div>
      <p className="have-amount-buy" role="status">{buy > 0 ? `Køb ${formatAmount(buy, unit)}` : 'Intet at købe'}</p>
    </Sheet>
  )
}
