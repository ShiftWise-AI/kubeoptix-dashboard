import { useCallback, useEffect, useState } from 'react'

export type ColorScheme = 'system' | 'light' | 'dark'

export const COLOR_SCHEMES: readonly ColorScheme[] = ['system', 'light', 'dark']
export const COLOR_SCHEME_STORAGE_KEY = 'kubeoptix-color-scheme'
/** Class PatternFly v6 uses on <html> to enable its dark theme (also drives Tailwind's `dark:` variant). */
export const DARK_THEME_CLASS = 'pf-v6-theme-dark'
const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function isColorScheme(value: unknown): value is ColorScheme {
  return typeof value === 'string' && (COLOR_SCHEMES as readonly string[]).includes(value)
}

function getStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    // Access to localStorage can throw (e.g. blocked storage / privacy modes).
    return null
  }
}

export function readStoredColorScheme(storage: StorageLike | null = getStorage()): ColorScheme {
  try {
    const savedValue = storage?.getItem(COLOR_SCHEME_STORAGE_KEY)
    return isColorScheme(savedValue) ? savedValue : 'system'
  } catch {
    return 'system'
  }
}

export function persistColorScheme(colorScheme: ColorScheme, storage: StorageLike | null = getStorage()): void {
  try {
    storage?.setItem(COLOR_SCHEME_STORAGE_KEY, colorScheme)
  } catch {
    // Persisting the preference is best-effort.
  }
}

export function resolveIsDark(colorScheme: ColorScheme, systemPrefersDark: boolean): boolean {
  return colorScheme === 'dark' || (colorScheme === 'system' && systemPrefersDark)
}

export function applyThemeClass(isDark: boolean, root: Pick<HTMLElement, 'classList' | 'style'>): void {
  root.classList.toggle(DARK_THEME_CLASS, isDark)
  root.style.colorScheme = isDark ? 'dark' : 'light'
}

function getSystemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK_MEDIA_QUERY).matches
    : false
}

/**
 * Manages the `system` / `light` / `dark` preference: persists it in localStorage,
 * follows the OS preference while in `system` mode and toggles `.pf-v6-theme-dark` on <html>.
 */
export function useColorScheme() {
  const [colorScheme, setColorSchemeState] = useState<ColorScheme>(() => readStoredColorScheme())
  const [systemPrefersDark, setSystemPrefersDark] = useState(getSystemPrefersDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return undefined
    }
    const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY)
    const handleChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches)

    setSystemPrefersDark(mediaQuery.matches)
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  const isDark = resolveIsDark(colorScheme, systemPrefersDark)

  useEffect(() => {
    applyThemeClass(isDark, document.documentElement)
  }, [isDark])

  const setColorScheme = useCallback((nextColorScheme: ColorScheme) => {
    setColorSchemeState(nextColorScheme)
    persistColorScheme(nextColorScheme)
  }, [])

  return { colorScheme, setColorScheme, isDark }
}
