import { useEffect, useRef } from 'react'
import { BackCloses } from './Sheet'
import { BackButton } from './PageHeader'
import './explainer.css'

export const EXPLAINER_TITLE = 'Sådan virker Madkabalen'

function adopt(frame: HTMLIFrameElement, onClose: () => void) {
  const doc = frame.contentDocument
  if (!doc) return
  const theme = document.documentElement.dataset.theme
  if (theme) doc.documentElement.dataset.theme = theme
  doc.addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.('a[href^="#"]')
    if (!link) return
    e.preventDefault()
    doc.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)))?.scrollIntoView()
  })
  doc.addEventListener('keydown', (e) => e.key === 'Escape' && onClose())
}

export function Explainer({ back, onClose }: { back: string; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <div className="explainer" role="dialog" aria-modal="true" aria-label={EXPLAINER_TITLE}>
      <BackCloses onClose={onClose} />
      <div className="explainer-bar">
        <BackButton label={back} name={`Tilbage til ${back}`} onClick={onClose} autoFocus />
        <h1 className="explainer-title">{EXPLAINER_TITLE}</h1>
      </div>
      <iframe
        ref={frame}
        className="explainer-frame"
        title={EXPLAINER_TITLE}
        src={`${import.meta.env.BASE_URL}madmatik.html`}
        onLoad={() => frame.current && adopt(frame.current, onClose)}
      />
    </div>
  )
}
