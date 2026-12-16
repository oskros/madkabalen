import { useRef, useState, type DragEvent } from 'react'
import './fromPhoto.css'
import * as api from './api'
import type { OwnRecipe } from './api'
import { clampBox, fromReading, lookups } from './fromPhoto'
import { keepImport } from './importStash'
import { Camera, Loader, Picture } from './icons'
import { useTouch } from './media'
import { ownMessage } from './ownRecipe'
import { cropShot, blobUrl, PhotoError, shrinkForReading, shrinkPhoto, type PageShot } from './photo'
import { Sheet } from './Sheet'
import { DbError } from './errors'

export type Crop = { url: string; blob: Blob }

const shotOf = (s: PageShot): api.PhotoShot => ({ data: s.data, type: s.type, width: s.width, height: s.height })

async function crops(dish: PageShot, boxes: { x: number; y: number; width: number; height: number }[], pick: number | null) {
  const out: Crop[] = []
  let picked: number | null = null
  for (const [n, b] of boxes.entries()) {
    const box = clampBox(b, dish.width, dish.height)
    if (!box) continue
    const blob = await cropShot(dish, box)
    if (n === pick) picked = out.length
    out.push({ blob, url: await blobUrl(blob) })
  }
  return { crops: out, pick: picked }
}

/** Sets the chosen crop as the recipe's one photo through the own-photo flow; a failure leaves the recipe without one. */
export async function setDishPhoto(recipeId: string, crop: Crop) {
  const target = await api.ownPhoto(recipeId)
  if (target) await api.uploadPhoto(target, await shrinkPhoto(crop.blob))
}

function Slot({ label, optional = false, shot, busy, onPick, onRemove }: {
  label: string; optional?: boolean; shot: PageShot | null; busy: boolean; onPick: (f: File) => void; onRemove?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const touch = useTouch()
  const [over, setOver] = useState(false)
  const holdsFile = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files')
  return (
    <div className={over ? 'field photo-slot dropping' : 'field photo-slot'}
      onDragOver={(e) => {
        if (!holdsFile(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        if (!holdsFile(e)) return
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f && !busy) onPick(f)
      }}>
      <span className="field-label">{label}{optional && <span className="photo-slot-tag">Valgfri</span>}</span>
      {shot ? (
        <div className="photo-slot-shot">
          <img src={shot.url} alt="" />
          <div className="photo-slot-actions">
            <button type="button" className="link-btn small" onClick={() => input.current?.click()}>Skift</button>
            {onRemove && <button type="button" className="link-btn small danger" onClick={onRemove}>Fjern</button>}
          </div>
        </div>
      ) : (
        <button type="button" className="photo-slot-empty" aria-busy={busy || undefined} onClick={() => !busy && input.current?.click()}>
          {busy ? <Loader /> : touch ? <Camera /> : <Picture />}<span>{over ? 'Slip billedet' : touch ? 'Tag billede' : 'Vælg billede'}</span>
          {!touch && !over && !busy && <>{' '}<span className="photo-slot-hint">eller træk det hertil</span></>}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" hidden aria-label={label} onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) onPick(f)
        e.target.value = ''
      }} />
    </div>
  )
}

/**
 * Fra billede: the family photographs a recipe page, and the facing page with the dish photo if they like. Claude reads
 * it, the lines are looked up in the catalogue, and the result is saved as a draft that opens in the recipe form to check.
 */
export function FromPhoto({ onClose, onRead }: { onClose: () => void; onRead: (r: OwnRecipe) => void }) {
  const [page, setPage] = useState<PageShot | null>(null)
  const [dish, setDish] = useState<PageShot | null>(null)
  const [busy, setBusy] = useState<'page' | 'dish' | 'read' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const take = async (which: 'page' | 'dish', file: File) => {
    setBusy(which)
    setError(null)
    try {
      const shot = await shrinkForReading(file)
      if (which === 'page') setPage(shot)
      else setDish(shot)
    } catch {
      setError('Kan ikke læse billedet.')
    } finally {
      setBusy(null)
    }
  }

  const read = async () => {
    if (!page || busy) return
    setBusy('read')
    setError(null)
    try {
      const reading = await api.readRecipePhoto(shotOf(page), dish && shotOf(dish))
      const matches = reading.ingredients.length ? await api.importMatch(lookups(reading.ingredients)) : []
      const { payload, review } = fromReading(reading, matches)
      const saved = await api.saveRecipe(payload)
      const found = dish ? await crops(dish, reading.dish_photos, reading.dish_photo_pick).catch(() => ({ crops: [], pick: null })) : { crops: [], pick: null }
      keepImport(saved.id, { review, page, crops: found.crops, pick: found.pick })
      if (found.pick !== null) await setDishPhoto(saved.id, found.crops[found.pick]).catch(() => {})
      const recipe = (await api.ownRecipes()).find((r) => r.id === saved.id)
      if (!recipe) throw new DbError('no recipe', 'MP404')
      onRead(recipe)
    } catch (e) {
      setError(e instanceof DbError || e instanceof PhotoError ? ownMessage(e) : e instanceof Error ? e.message : ownMessage(e))
      setBusy(null)
    }
  }

  const reading = busy === 'read'
  return (
    <Sheet onClose={() => !reading && onClose()} title="Fra billede" size="l" closeX={false} className="from-photo"
      footer={<div className="own-foot">
        {error && <p className="error own-error" role="alert">{error}</p>}
        <div className="own-foot-row">
          <button type="button" className="btn" disabled={reading} onClick={onClose}>Annuller</button>
          <button type="button" className="btn primary" disabled={!page || Boolean(busy)} aria-busy={reading || undefined} onClick={read}>
            {reading && <Loader />}{reading ? 'Læser…' : 'Læs opskrift'}
          </button>
        </div>
      </div>}>
      <div className="from-photo-slots" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
        <Slot label="Opskriften" shot={page} busy={busy === 'page'} onPick={(f) => take('page', f)} />
        <Slot label="Billede af retten" optional shot={dish} busy={busy === 'dish'} onPick={(f) => take('dish', f)} onRemove={() => setDish(null)} />
      </div>
    </Sheet>
  )
}
