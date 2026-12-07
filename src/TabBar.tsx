import { Book, Calendar, Checklist, Gear } from './icons'
import { lastPage, tabHref, type Tab } from './route'

const tabs = [
  { id: 'madplan', label: 'Madplan', Icon: Calendar },
  { id: 'lister', label: 'Lister', Icon: Checklist },
  { id: 'opskrifter', label: 'Opskrifter', Icon: Book },
  { id: 'indstillinger', label: 'Indstillinger', Icon: Gear },
] as const

export function TabBar({ current }: { current: Tab }) {
  return (
    <div className="bar">
      <div className="bar-inner">
        <nav className="tabs">
          {tabs.map(({ id, label, Icon }) => (
            <a key={id} className="tab" href={tabHref(id, current, lastPage(id))} aria-label={label} title={label} aria-current={current === id ? 'page' : undefined}>
              <Icon />
              <span className="tab-label" aria-hidden="true">{label}</span>
            </a>
          ))}
        </nav>
      </div>
    </div>
  )
}
