import type { Reminder } from './reminders.ts'

/** Something a family asked of the owner: a missing ingredient, a change to a locked recipe, or a recipe sent for review. */
export type OwnerNotice = { user_id: string; what: 'ingredient' | 'change_edit' | 'change_delete' | 'review'; id: string; name: string; family: string; at: string }
/** The owner's answer to something the family asked. */
export type FamilyNotice = {
  user_id: string
  what: 'ingredient_resolved' | 'ingredient_declined' | `change_${'edit' | 'delete'}_${'done' | 'declined'}` | 'copy_expired' | 'review_tagged' | 'review_declined'
  id: string
  name: string
  ingredient: string | null
  recipe_id: string | null
  recipe: string | null
  /** The answer filled the recipe's last waiting line, so the recipe the family had saved with Gem is now ready. */
  ready?: boolean
  /** The owner's reason for sending a reviewed recipe back. */
  note?: string | null
  at: string
}
export type Notices = { owner: OwnerNotice[]; family: FamilyNotice[] }

export const ADMIN_URL = '#indstillinger/admin'
export const RECIPES_URL = '#opskrifter'

const OWNER_TITLE: Record<OwnerNotice['what'], string> = {
  ingredient: 'Ny ingrediens ønsket',
  change_edit: 'Ændring ønsket',
  change_delete: 'Sletning ønsket',
  review: 'Opskrift til gennemgang',
}

function familyTitle(n: FamilyNotice): string {
  switch (n.what) {
    case 'ingredient_resolved': return n.ready && n.recipe ? `${n.recipe} er klar` : `${n.ingredient ?? n.name} er tilføjet`
    case 'ingredient_declined': return `${n.name} blev ikke tilføjet`
    case 'change_edit_done': return `${n.name} kan redigeres`
    case 'change_delete_done': return `${n.name} er slettet`
    case 'copy_expired': return `Ny udgave af ${n.name} er kasseret`
    case 'review_tagged': return `${n.name} er klar til madplanen`
    case 'review_declined': return `${n.name} er ikke godkendt`
    default: return `${n.name} er uændret`
  }
}

const recipeUrl = (id: string | null) => (id ? `${RECIPES_URL}/${id}` : RECIPES_URL)

export function noticeReminders(n: Notices): Reminder[] {
  return [
    ...n.owner.map((x): Reminder => ({
      user_id: x.user_id, kind: 'owner', ref: `${x.what}/${x.id}`, title: OWNER_TITLE[x.what], body: `${x.name} · ${x.family}`, url: ADMIN_URL, tag: 'owner',
    })),
    ...n.family.map((x): Reminder => ({
      user_id: x.user_id, kind: 'recipe', ref: `${x.what}/${x.id}`, title: familyTitle(x),
      body: x.what === 'review_declined' ? x.note ?? undefined
        : x.what === 'ingredient_resolved' && x.ready && x.recipe ? `${x.ingredient ?? x.name} er tilføjet` : x.what.startsWith('ingredient') && x.recipe ? x.recipe : undefined,
      url: x.what === 'change_delete_done' ? RECIPES_URL : recipeUrl(x.recipe_id), tag: `recipe-${x.recipe_id ?? x.id}`,
    })),
  ]
}
