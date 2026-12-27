import { describe, expect, it } from 'vitest'
import {
  addToSelection,
  filterNamespaces,
  getNamespaceCollectionDisplayState,
  getSelectionState,
  removeFromSelection,
} from './namespaceSelection'

const namespaces = ['generic-applications', 'shiftwise-ai', 'ag-bkg-bil-prd']

describe('filterNamespaces', () => {
  it('matches case-insensitively and ignores surrounding whitespace', () => {
    expect(filterNamespaces(namespaces, '  SHIFT ')).toEqual(['shiftwise-ai'])
  })

  it('returns every namespace for an empty filter and none when nothing matches', () => {
    expect(filterNamespaces(namespaces, '   ')).toEqual(namespaces)
    expect(filterNamespaces(namespaces, 'missing')).toEqual([])
  })
})

describe('selection helpers', () => {
  it('adds only missing items while keeping the existing order', () => {
    expect(addToSelection(['shiftwise-ai'], ['generic-applications', 'shiftwise-ai', 'generic-applications']))
      .toEqual(['shiftwise-ai', 'generic-applications'])
  })

  it('removes only the given items', () => {
    expect(removeFromSelection(namespaces, ['shiftwise-ai'])).toEqual(['generic-applications', 'ag-bkg-bil-prd'])
  })
})

describe('getSelectionState', () => {
  it('reports none, some and all relative to the visible items', () => {
    const visible = ['generic-applications', 'shiftwise-ai']
    expect(getSelectionState(visible, ['ag-bkg-bil-prd'])).toBe('none')
    expect(getSelectionState(visible, ['shiftwise-ai'])).toBe('some')
    expect(getSelectionState(visible, ['shiftwise-ai', 'generic-applications', 'ag-bkg-bil-prd'])).toBe('all')
  })

  it('treats an empty visible list as none', () => {
    expect(getSelectionState([], namespaces)).toBe('none')
  })
})

describe('getNamespaceCollectionDisplayState', () => {
  it('uses current-run status instead of data collected previously', () => {
    const historical = new Set(['shiftwise-ai'])

    expect(getNamespaceCollectionDisplayState('shiftwise-ai', historical, {
      'shiftwise-ai': 'pending',
    })).toBe('pending')
    expect(getNamespaceCollectionDisplayState('shiftwise-ai', historical, {
      'shiftwise-ai': 'failed',
    })).toBe('failed')
    expect(getNamespaceCollectionDisplayState('generic-applications', historical, {}))
      .toBe('unavailable')
  })

  it('falls back to historical status only when there is no active run state', () => {
    expect(getNamespaceCollectionDisplayState('shiftwise-ai', new Set(['shiftwise-ai']), null))
      .toBe('completed')
    expect(getNamespaceCollectionDisplayState('shiftwise-ai', new Set(), null))
      .toBe('notCollected')
  })
})
