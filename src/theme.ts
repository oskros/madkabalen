import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'auto' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export const THEME_KEY = 'madplan-theme'
export const THEME_COLORS: Record<Theme, string> = { light: '#DCE8E0', dark: '#0B1210' }
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function readTheme(storage: Pick<Storage, 'getItem'>): ThemeChoice {
  try {
    const v = storage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

export function writeTheme(storage: Pick<Storage, 'setItem' | 'removeItem'>, choice: ThemeChoice) {
  try {
    if (choice === 'auto') storage.removeItem(THEME_KEY)
    else storage.setItem(THEME_KEY, choice)
  } catch {
    return
  }
}

export const effectiveTheme = (choice: ThemeChoice, osDark: boolean): Theme => (choice === 'auto' ? (osDark ? 'dark' : 'light') : choice)

export const osDark = () => window.matchMedia?.(DARK_QUERY).matches ?? false

export function applyTheme(choice: ThemeChoice, doc: Pick<Document, 'documentElement' | 'querySelectorAll'> = document, dark = osDark()) {
  doc.documentElement.dataset.theme = effectiveTheme(choice, dark)
  doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const own: Theme = m.getAttribute('media')?.includes('dark') ? 'dark' : 'light'
    m.setAttribute('content', THEME_COLORS[choice === 'auto' ? own : choice])
  })
}

let current: ThemeChoice | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const themeChoice = () => (current ??= readTheme(localStorage))

export function setTheme(choice: ThemeChoice) {
  current = choice
  writeTheme(localStorage, choice)
  applyTheme(choice)
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useTheme = () => useSyncExternalStore(subscribe, themeChoice)

export function watchTheme() {
  applyTheme(themeChoice())
  window.matchMedia?.(DARK_QUERY).addEventListener('change', () => applyTheme(themeChoice()))
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY && e.key !== null) return
    current = readTheme(localStorage)
    applyTheme(current)
    emit()
  })
}
