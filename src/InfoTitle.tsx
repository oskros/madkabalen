import { useState, type ReactNode } from 'react'
import { Info } from './icons'

export const infoTitleId = (id: string) => `${id}-title`
export const infoTextId = (id: string) => `${id}-info`

export function InfoTitle({ id, title, info, heading = false, onToggle }: {
  id: string
  title: string
  info: ReactNode
  heading?: boolean
  onToggle?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const Title = heading ? 'h3' : 'span'
  const Text = heading ? 'div' : 'small'
  return (
    <>
      <Title className="row-title">
        <span id={infoTitleId(id)}>{title}</span>
        <button
          type="button"
          className="info-btn"
          aria-label={`Om ${title.toLowerCase()}`}
          aria-expanded={open}
          aria-controls={infoTextId(id)}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setOpen(!open)
            onToggle?.(!open)
          }}
        >
          <Info />
        </button>
      </Title>
      {open && <Text id={infoTextId(id)} className={heading ? 'info-text group-note' : 'info-text row-sub'}>{info}</Text>}
    </>
  )
}
