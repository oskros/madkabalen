import * as api from './api'
import type { Household } from './api'
import { favouritesVersion } from './favourites'
import { today } from './dates'
import { QUICK_MINUTES } from './exploreFilters'
import { loadInSeason } from './SeasonPop'
import { listedNames, listedUnder } from './seasonGroups'
import { totalMinutes } from './recipeText'
import { capitalise } from './text'
import { ingredientName } from './ingredientNames'
import type { Recipe } from './types'
import { readJson } from './listSync'

export type Shelf = { key: 'quick' | 'season' | 'favourites'; title: string; note?: string; recipes: Recipe[] }

const SIZE = 12

/** Seasonal produce that carries the dish, not a garnish on the side. */
export const seasonHeroes = (r: Recipe) => r.season_hits.filter((h) => r.heroes.includes(h))

type Under = (name: string) => string | null
const asIs: Under = (name) => name

export function buildShelves(candidates: Recipe[], favourites: Recipe[], quickCandidates: Recipe[], under: Under = asIs): Shelf[] {
  const used = new Set<string>()
  const take = (rs: Recipe[]) => {
    const picked = rs.filter((r) => !used.has(r.id)).slice(0, SIZE)
    picked.forEach((r) => used.add(r.id))
    return picked
  }
  const fav = take(favourites)
  const quick = take(quickCandidates.filter((r) => r.active_minutes >= 1 && totalMinutes(r) <= QUICK_MINUTES && !r.pre_prep_minutes))
  const season = take(
    candidates
      .map((r, i) => ({ r, i, n: seasonHeroes(r).length }))
      .filter((x) => x.n > 0 && !x.r.off_season)
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .map((x) => x.r),
  )
  const shelves: Shelf[] = [
    { key: 'quick', title: 'Hurtigt i aften', note: `Højst ${QUICK_MINUTES} min`, recipes: quick },
    { key: 'season', title: 'I sæson', note: seasonNote(season, under), recipes: season },
    { key: 'favourites', title: 'Jeres favoritter', recipes: fav },
  ]
  return shelves.filter((s) => s.recipes.length > 0)
}

export function seasonNote(recipes: Recipe[], under: Under = asIs, max = 3): string | undefined {
  const count = new Map<string, number>()
  recipes.forEach((r) => listedNames(seasonHeroes(r), under).forEach((h) => count.set(h, (count.get(h) ?? 0) + 1)))
  const top = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'da')).slice(0, max).map(([h]) => h)
  return top.length ? capitalise(top.map(ingredientName).join(', ')) : undefined
}

async function favouriteRecipes(): Promise<Recipe[]> {
  const ids = (await api.favouriteMains()).slice(0, SIZE)
  if (!ids.length) return []
  const [cards, blocked] = await Promise.all([api.recipeCards(ids), api.avoidHits(ids, [])])
  return ids.flatMap((id) => {
    const r = cards.get(id)
    return r && !r.hidden && !blocked.has(id) ? [r] : []
  })
}

async function fetchShelves(): Promise<Shelf[]> {
  const [candidates, quick, favourites, season] = await Promise.all([
    api.shelfCandidates(),
    api.shelfCandidates(QUICK_MINUTES),
    favouriteRecipes().catch(() => []),
    loadInSeason().catch(() => null),
  ])
  const ids = new Set([...candidates, ...quick, ...favourites].map((r) => r.id))
  const prep = await api.prePrep([...ids]).catch(() => ({} as Record<string, number>))
  const withPrep = (rs: Recipe[]) => rs.map((r) => ({ ...r, pre_prep_minutes: prep[r.id] ?? null }))
  return buildShelves(withPrep(candidates), withPrep(favourites), withPrep(quick), listedUnder(season?.items ?? []))
}

type Entry = { key: string; shelves: Promise<Shelf[]>; value?: Shelf[] }
type Stored = { key: string; shelves: Shelf[] }

let cache: Entry | null = null

export const shelvesStoreKey = (householdId: string) => `madplan-shelves:${householdId}`

const settingsKey = (h: Household) => JSON.stringify([h.id, h.avoid_groups, h.avoid, h.allergies, h.source_weights])
const shelvesKey = (h: Household) => JSON.stringify([settingsKey(h), today(), favouritesVersion()])

function store(householdId: string, value: Stored) {
  try {
    localStorage.setItem(shelvesStoreKey(householdId), JSON.stringify(value))
  } catch {
    return
  }
}

export function loadShelves(h: Household, fresh = false): Promise<Shelf[]> {
  const key = shelvesKey(h)
  if (fresh || cache?.key !== key) {
    const entry: Entry = {
      key,
      shelves: fetchShelves().then((shelves) => {
        entry.value = shelves
        store(h.id, { key: settingsKey(h), shelves })
        return shelves
      }, (e) => {
        if (cache === entry) cache = null
        throw e
      }),
    }
    cache = entry
  }
  return cache.shelves
}

/** The shelves to show before any fetch: this session's, or the last ones stored under the household's current settings. */
export function shelvesNow(h: Household): Shelf[] | null {
  if (cache?.key === shelvesKey(h) && cache.value) return cache.value
  const stored = readJson<Partial<Stored> | null>(localStorage, shelvesStoreKey(h.id), null)
  return stored?.key === settingsKey(h) && Array.isArray(stored.shelves) ? stored.shelves : null
}
