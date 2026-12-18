import { useEffect, useState } from 'react'
import './ownRecipes.css'
import * as api from './api'
import type { OwnRecipe } from './api'
import { Chip, Segmented } from './Controls'
import { Camera, Pencil, Picture, Plus, Trash } from './icons'
import { FromPhoto } from './FromPhoto'
import { useChatOff } from './chatPref'
import { useTouch } from './media'
import { MenuItem, MoreMenu } from './MoreMenu'
import { PhotoField } from './OwnPhoto'
import { RecipeCard } from './RecipeCard'
import { ConfirmSheet, Sheet } from './Sheet'
import { keepLocalForm, OWN_TAGS, ownMessage, readLocalForm, statusChip, toPayload, usedLines } from './ownRecipe'
import type { Recipe } from './types'

export const OWN_NAMELESS = 'Uden navn'

/** An own recipe in the shape the recipe cards and the recipe sheet read. */
export function asRecipe(r: OwnRecipe): Recipe {
  return {
    id: r.id, name: r.name || OWN_NAMELESS, source_url: null, active_minutes: r.active_minutes, passive_minutes: r.passive_minutes,
    tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false, heroes: [], season_hits: [],
    rating: null, meal_type: r.meal_type ?? undefined, pre_prep_minutes: r.pre_prep_minutes,
    main_protein: r.main_protein, protein_groups: r.protein_groups, proteins: r.ingredients.flatMap((l) => (l.ingredient ? [l.ingredient] : [])),
  }
}

/** Hand-picked into a plan: an own recipe once it is ready, before or after the owner has tagged it. */
export const pickable = (r: OwnRecipe) => r.own_status !== 'draft'

/** A form that could not reach the server last time is sent once as a draft, so it shows up as a Kladde. */
async function sendUnsent(householdId: string) {
  const f = readLocalForm(localStorage, householdId)
  if (!f) return
  if (!f.name.trim() && !usedLines(f).length && !f.steps.some((s) => s.text.trim())) return keepLocalForm(localStorage, householdId, null)
  await api.saveRecipe(toPayload(f, false))
  keepLocalForm(localStorage, householdId, null)
}

export function useOwnRecipes(householdId: string, refreshed = 0): OwnRecipe[] | null {
  const [list, setList] = useState<OwnRecipe[] | null>(null)
  useEffect(() => {
    let live = true
    const load = () => api.ownRecipes().then((rs) => live && setList(rs)).catch(() => live && setList((l) => l ?? []))
    sendUnsent(householdId).catch(() => {}).finally(load)
    window.addEventListener(api.OWN_CHANGED_EVENT, load)
    return () => {
      live = false
      window.removeEventListener(api.OWN_CHANGED_EVENT, load)
    }
  }, [householdId, refreshed])
  return list
}

/** Fra billede follows Sous: off for a family without it, and for a member who turned it off. */
function useSous(): 'on' | 'family' | 'member' | null {
  const chatOff = useChatOff()
  const [family, setFamily] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    api.familyHasSous().then((on) => live && setFamily(on))
    return () => {
      live = false
    }
  }, [])
  if (family === null) return null
  if (!family) return 'family'
  return chatOff ? 'member' : 'on'
}

export function OwnList({ recipes, onOpen, onNew }: { recipes: OwnRecipe[] | null; onOpen: (r: OwnRecipe) => void; onNew: () => void }) {
  const [reading, setReading] = useState(false)
  const sous = useSous()
  const touch = useTouch()
  const why = sous === 'family' ? 'Jeres familie har ikke fået adgang til Fra billede-funktionen endnu. Spørg admin om adgang.' : sous === 'member' ? 'Slå Sous til under Indstillinger for at bruge Fra billede.' : null
  if (!recipes) return null
  const empty = recipes.length === 0
  return (
    <section className={`own-list${empty ? ' empty' : ''}`} aria-label="Egne opskrifter">
      {empty && <h2 className="own-empty-title">Ingen egne opskrifter</h2>}
      <div className="own-tools">
        <button type="button" className={`btn${empty ? ' primary' : ' small'}`} onClick={onNew}><Plus />Ny opskrift</button>
        <button type="button" className={`btn${empty ? '' : ' small'}`} disabled={sous !== 'on'} aria-describedby={why ? 'own-sous-off' : undefined}
          onClick={() => setReading(true)}>{touch ? <Camera /> : <Picture />}Fra billede</button>
      </div>
      {why && <p id="own-sous-off" className="group-note own-sous-off">{why}</p>}
      {reading && <FromPhoto onClose={() => setReading(false)} onRead={(r) => {
        setReading(false)
        onOpen(r)
      }} />}
      {!empty && (
        <ul className="recipe-grid">
          {recipes.map((r) => (
            <li key={r.id}><RecipeCard recipe={asRecipe(r)} showType status={statusChip(r)} draft={r.own_status === 'draft'} onOpen={() => onOpen(r)} /></li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ChangeSheet({ recipe, onClose }: { recipe: OwnRecipe; onClose: () => void }) {
  const [kind, setKind] = useState<'edit' | 'delete'>('edit')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      await api.requestRecipeChange(recipe.id, kind)
      onClose()
    } catch (e) {
      setError(ownMessage(e))
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose} title="Bed om ændring" size="s" closeX={false} footer={<>
      <button type="button" className="btn" onClick={onClose}>Annuller</button>
      <button type="button" className="btn primary" disabled={busy} onClick={send}>Send</button>
    </>}>
      <Segmented label="Ændring" value={kind} onChange={setKind} className="wrap"
        options={[{ value: 'edit', label: 'Redigér opskriften' }, { value: 'delete', label: 'Slet opskriften' }]} />
      {error && <p className="error" role="alert">{error}</p>}
    </Sheet>
  )
}

/** What the recipe sheet of a household's own recipe adds: where it stands, why it was sent back, its actions and, once tagged, its chips and photo. A tagged recipe is locked and changes only through the owner. */
export function ownSheetParts(recipe: OwnRecipe, onEdit: () => void, onDeleted: () => void) {
  const chip = statusChip(recipe)
  return {
    status: chip && <span className={`own-status ${chip.tone}`}>{chip.label}</span>,
    notice: chip?.tone === 'declined' && recipe.declined_reason && <p className="own-reason">{recipe.declined_reason}</p>,
    actions: <OwnActions recipe={recipe} onEdit={onEdit} onDeleted={onDeleted} />,
    extras: recipe.own_status === 'tagged' && <OwnExtras recipe={recipe} />,
  }
}

function OwnActions({ recipe, onEdit, onDeleted }: { recipe: OwnRecipe; onEdit: () => void; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = (f: () => Promise<unknown>) => f().then(() => setError(null), (e) => setError(ownMessage(e)))
  return (
    <>
      {recipe.own_status === 'tagged' ? (
        !recipe.change_request && <button type="button" className="btn tiny" onClick={() => setAsking(true)}><Pencil />Bed om ændring</button>
      ) : (
        <>
          <button type="button" className="btn tiny" onClick={onEdit}><Pencil />Redigér</button>
          {recipe.own_status === 'ready' && (
            <button type="button" className="btn tiny" onClick={() => act(() => api.sendForReview(recipe.id))}>Send til gennemgang</button>
          )}
          <MoreMenu label="Mere om opskriften">
            <MenuItem icon={<Trash />} danger onClick={() => setDeleting(true)}>Slet</MenuItem>
          </MoreMenu>
        </>
      )}
      {error && <p className="error own-error" role="alert">{error}</p>}
      {asking && <ChangeSheet recipe={recipe} onClose={() => setAsking(false)} />}
      {deleting && (
        <ConfirmSheet title="Slet opskriften?" action="Slet" onClose={() => setDeleting(false)}
          onConfirm={() => act(async () => {
            await api.deleteRecipe(recipe.id)
            onDeleted()
          }).finally(() => setDeleting(false))}>
          <p className="confirm-text">Bliver på madplaner, den allerede er på.</p>
        </ConfirmSheet>
      )}
    </>
  )
}

function OwnExtras({ recipe }: { recipe: OwnRecipe }) {
  const [error, setError] = useState<string | null>(null)
  const chips = recipe.chips
  return (
    <div className="own-extras">
      {chips && (
        <div className="own-tags" role="group" aria-label="Tags">
          {OWN_TAGS.map(({ tag, label }) => (
            <Chip key={tag} type="button" className="small" on={chips[tag]}
              onClick={() => api.setRecipeTag(recipe.id, tag, !chips[tag]).then(() => setError(null), (e) => setError(ownMessage(e)))}>{label}</Chip>
          ))}
        </div>
      )}
      <PhotoField recipeId={recipe.id} preview={false} />
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
