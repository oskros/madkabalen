import { Basket, Book, Calendar, Gear } from './icons'
import type { Tab } from './route'

const tabs = [
  { id: 'uge', label: 'Uge', Icon: Calendar },
  { id: 'lister', label: 'Lister', Icon: Basket },
  { id: 'opskrifter', label: 'Opskrifter', Icon: Book },
  { id: 'indstillinger', label: 'Indstillinger', Icon: Gear },
] as const

export function TabBar({ current }: { current: Tab }) {
  return (
    <div className="bar">
      <div className="bar-inner">
        <nav className="tabs">
          {tabs.map(({ id, label, Icon }) => (
            <a key={id} className="tab" href={`#${id}`} aria-current={current === id ? 'page' : undefined}>
              <Icon />
              {label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  )
}
