export type RecipeSource = { host: string; recipes: number }

export const SOURCES_KEY = 'madplan-recipe-sources'
export const SOURCES_TTL_MS = 24 * 60 * 60 * 1000

type Cached = { at: number; sources: RecipeSource[] }

function readCache(storage: Pick<Storage, 'getItem'>): Cached | null {
  try {
    const c = JSON.parse(storage.getItem(SOURCES_KEY) ?? '') as Partial<Cached> | null
    return c && typeof c.at === 'number' && Array.isArray(c.sources) ? (c as Cached) : null
  } catch {
    return null
  }
}

export async function cachedSources(
  load: () => Promise<RecipeSource[]>,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  now = Date.now(),
): Promise<RecipeSource[]> {
  const refresh = async () => {
    const sources = await load()
    try {
      storage.setItem(SOURCES_KEY, JSON.stringify({ at: now, sources }))
    } catch {
      return sources
    }
    return sources
  }
  const cached = readCache(storage)
  if (!cached) return refresh()
  if (now - cached.at > SOURCES_TTL_MS) refresh().catch(() => {})
  return cached.sources
}
