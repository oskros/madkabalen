import { Logo } from './Logo'
import { Book, Calendar, ChefHat, Checklist, Gear } from './icons'
import { lastPage, tabHref, type Tab } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'

const TABS = [
  { id: 'madplan', label: TAB_NAMES.madplan, Icon: Calendar },
  { id: 'lister', label: TAB_NAMES.lister, Icon: Checklist },
  { id: 'opskrifter', label: TAB_NAMES.opskrifter, Icon: Book },
  { id: 'indstillinger', label: TAB_NAMES.indstillinger, Icon: Gear },
] as const

export function TabBar({ current, onSous }: { current: Tab; onSous?: () => void }) {
  const links = TABS.map(({ id, label, Icon }) => (
    <a key={id} className="tab" href={tabHref(id, current, lastPage(id))} aria-label={label} title={label} aria-current={current === id ? 'page' : undefined}>
      <Icon />
      <span className="tab-label" aria-hidden="true">{label}</span>
    </a>
  ))
  return (
    <div className="bar">
      <nav className="tabs" aria-label="Hovedmenu">
        {links.slice(0, 2)}
        {onSous && (
          <button type="button" className="tab sous-tab" aria-label="Spørg Sous" title="Spørg Sous" onClick={onSous}>
            <span className="sous-disc"><ChefHat /></span>
            <span className="tab-label" aria-hidden="true">Sous</span>
          </button>
        )}
        {links.slice(2)}
        {onSous && (
          <button type="button" className="rail-sous" onClick={onSous}>
            <ChefHat />
            Spørg Sous
          </button>
        )}
      </nav>
      <div className="bar-brand" role="img" aria-label="Madplan">
        <Logo />
        <span className="bar-brand-name" aria-hidden="true">Madplan</span>
      </div>
    </div>
  )
}
