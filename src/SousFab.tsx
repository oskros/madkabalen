import { closeSous } from './chatBus'
import { ChefHat, Close } from './icons'

export function SousFab({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="sous-fab"
      aria-label="Spørg Sous"
      aria-expanded={open}
      title={open ? 'Luk Sous' : 'Spørg Sous'}
      onClick={open ? closeSous : onOpen}
    >
      <span className="sous-fab-icon" aria-hidden="true"><ChefHat /></span>
      <span className="sous-fab-icon" aria-hidden="true"><Close /></span>
    </button>
  )
}
