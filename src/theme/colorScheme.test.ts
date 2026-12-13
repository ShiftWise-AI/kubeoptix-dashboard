import { describe, expect, it } from 'vitest'
import {
  COLOR_SCHEME_STORAGE_KEY,
  DARK_THEME_CLASS,
  applyThemeClass,
  readStoredColorScheme,
  resolveIsDark,
} from './colorScheme'

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe('colorScheme', () => {
  it('resolves dark mode for explicit and system preferences', () => {
    expect(resolveIsDark('dark', false)).toBe(true)
    expect(resolveIsDark('light', true)).toBe(false)
    expect(resolveIsDark('system', true)).toBe(true)
    expect(resolveIsDark('system', false)).toBe(false)
  })

  it('reads persisted values and defaults to system for invalid or unavailable storage', () => {
    expect(readStoredColorScheme(createStorage({ [COLOR_SCHEME_STORAGE_KEY]: 'dark' }))).toBe('dark')
    expect(readStoredColorScheme(createStorage({ [COLOR_SCHEME_STORAGE_KEY]: 'purple' }))).toBe('system')
    expect(readStoredColorScheme(null)).toBe('system')
    expect(readStoredColorScheme({
      getItem: () => { throw new Error('blocked') },
      setItem: () => undefined,
    })).toBe('system')
  })

  it('toggles the PatternFly dark class on the root element', () => {
    const classes = new Set<string>()
    const root = {
      classList: { toggle: (name: string, force: boolean) => (force ? classes.add(name) : classes.delete(name), force) },
      style: { colorScheme: '' },
    } as unknown as Pick<HTMLElement, 'classList' | 'style'>

    applyThemeClass(true, root)
    expect(classes.has(DARK_THEME_CLASS)).toBe(true)
    expect(root.style.colorScheme).toBe('dark')

    applyThemeClass(false, root)
    expect(classes.has(DARK_THEME_CLASS)).toBe(false)
    expect(root.style.colorScheme).toBe('light')
  })
})
