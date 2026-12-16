import { useEffect, useRef, useState } from 'react'
import './ownPhoto.css'
import * as api from './api'
import type { OwnPhoto } from './api'
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE, userMessage } from './errors'
import { Camera, Check, Loader, Picture } from './icons'
import { useTouch } from './media'
import { PhotoError, shrinkPhoto } from './photo'
import { ConfirmSheet } from './Sheet'

export function useOwnPhotoUrl(recipeId: string, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    if (!enabled) return
    let live = true
    const load = () => api.ownPhoto(recipeId)
      .then((p) => (p ? api.photoUrl(p) : null))
      .then((u) => live && setUrl(u), () => {})
    load()
    window.addEventListener(api.PHOTO_CHANGED_EVENT, load)
    return () => {
      live = false
      window.removeEventListener(api.PHOTO_CHANGED_EVENT, load)
    }
  }, [recipeId, enabled])
  return url
}

function photoMessage(e: unknown, removing: boolean): string {
  if (e instanceof PhotoError) return 'Kan ikke læse billedet.'
  const m = userMessage(e)
  if (m === OFFLINE_MESSAGE || m === TIMEOUT_MESSAGE) return m
  return removing ? 'Billedet blev ikke fjernet.' : 'Billedet blev ikke gemt.'
}

/**
 * Adds, replaces or removes the one photo of an own recipe, at once and apart from Gem. `ensureId` gives a recipe not
 * yet saved an id first.
 */
export function PhotoField({ recipeId, ensureId, preview = true, offers, picked = null }: {
  recipeId: string | null; ensureId?: () => Promise<string>; preview?: boolean
  /** Photos cut from the page beside a recipe read from a photo, to choose one from; `picked` is the one already set. */
  offers?: { url: string; blob: Blob }[]; picked?: number | null
}) {
  const [startId] = useState(recipeId)
  const [photo, setPhoto] = useState<OwnPhoto | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<number | null>(picked)
  const input = useRef<HTMLInputElement>(null)
  const touch = useTouch()
  const has = Boolean(photo?.updated_at)

  useEffect(() => {
    if (!startId) return
    let live = true
    api.ownPhoto(startId).then(async (p) => {
      if (!live) return
      setPhoto(p)
      const u = p && (await api.photoUrl(p))
      if (live) setUrl(u)
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [startId])

  const add = async (file: Blob | undefined) => {
    if (!file || busy) return
    setBusy('save')
    setError(null)
    try {
      const blob = await shrinkPhoto(file)
      const target = photo ?? (await api.ownPhoto(recipeId ?? (await ensureId!())))
      if (!target) throw new Error('no recipe')
      const saved = await api.uploadPhoto(target, blob)
      setPhoto(saved)
      setUrl(await api.photoUrl(saved))
    } catch (e) {
      setError(photoMessage(e, false))
    } finally {
      setBusy(null)
    }
  }

  const choose = (n: number | null) => {
    if (busy || n === chosen) return
    setChosen(n)
    if (n === null) remove()
    else add(offers![n].blob)
  }

  const remove = async () => {
    setAsking(false)
    if (!photo || busy) return
    setBusy('remove')
    setError(null)
    try {
      setPhoto(await api.removePhoto(photo))
      setUrl(null)
    } catch (e) {
      setError(photoMessage(e, true))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="own-photo">
      {preview && url && has && <img className="own-photo-img" src={url} alt="" />}
      <div className="own-photo-actions" aria-live="polite">
        <button type="button" className="btn small" aria-busy={busy === 'save' || undefined} onClick={() => !busy && input.current?.click()}>
          {busy === 'save' ? <Loader /> : touch ? <Camera /> : <Picture />}{busy === 'save' ? 'Gemmer…' : has ? 'Skift billede' : 'Tilføj billede'}
        </button>
        {has && (
          <button type="button" className="link-btn small danger" aria-busy={busy === 'remove' || undefined} onClick={() => !busy && setAsking(true)}>
            {busy === 'remove' ? 'Fjerner…' : 'Fjern billede'}
          </button>
        )}
      </div>
      {offers && offers.length > 0 && (
        <div className="own-photo-offers" role="radiogroup" aria-label="Billede af retten">
          {offers.map((o, n) => (
            <button key={n} type="button" role="radio" aria-checked={chosen === n} aria-label={`Billede ${n + 1}`} className="own-photo-offer" onClick={() => choose(n)}>
              <img src={o.url} alt="" />
              {chosen === n && <span className="own-photo-check" aria-hidden><Check /></span>}
            </button>
          ))}
          <button type="button" role="radio" aria-checked={chosen === null} className="own-photo-offer none" onClick={() => choose(null)}>
            Ingen billede
            {chosen === null && <span className="own-photo-check" aria-hidden><Check /></span>}
          </button>
        </div>
      )}
      {error && <p className="own-photo-error" role="alert">{error}</p>}
      <input ref={input} type="file" accept="image/*" hidden aria-label="Billede" onChange={(e) => {
        add(e.target.files?.[0])
        e.target.value = ''
      }} />
      {asking && <ConfirmSheet title="Fjern billedet?" action="Fjern" onConfirm={remove} onClose={() => setAsking(false)} />}
    </div>
  )
}
