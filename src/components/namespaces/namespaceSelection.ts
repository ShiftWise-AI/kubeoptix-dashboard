import type { NamespaceCollectionState } from '../../services/harvesterService'

export type SelectionState = 'none' | 'some' | 'all'
export type NamespaceCollectionDisplayState = NamespaceCollectionState | 'notCollected'

export function filterNamespaces(namespaces: readonly string[], filter: string): string[] {
  const filterText = filter.trim().toLowerCase()
  if (!filterText) {
    return [...namespaces]
  }
  return namespaces.filter((namespace) => namespace.toLowerCase().includes(filterText))
}

/** Adds items preserving the current selection order and avoiding duplicates. */
export function addToSelection(selected: readonly string[], items: readonly string[]): string[] {
  const current = new Set(selected)
  const additions = items.filter((item) => !current.has(item))
  return additions.length === 0 ? [...selected] : [...selected, ...new Set(additions)]
}

export function removeFromSelection(selected: readonly string[], items: readonly string[]): string[] {
  const removals = new Set(items)
  return selected.filter((item) => !removals.has(item))
}

/** Selection state of `items` (usually the visible rows) relative to `selected`. */
export function getSelectionState(items: readonly string[], selected: readonly string[]): SelectionState {
  if (items.length === 0) {
    return 'none'
  }
  const current = new Set(selected)
  const selectedCount = items.filter((item) => current.has(item)).length
  if (selectedCount === 0) {
    return 'none'
  }
  return selectedCount === items.length ? 'all' : 'some'
}

export function getNamespaceCollectionDisplayState(
  namespace: string,
  collectedNamespaces: ReadonlySet<string> | null,
  collectionStatuses: Readonly<Record<string, NamespaceCollectionState>> | null,
): NamespaceCollectionDisplayState {
  if (collectionStatuses !== null) {
    return collectionStatuses[namespace] ?? 'unavailable'
  }
  return collectedNamespaces?.has(namespace) ? 'completed' : 'notCollected'
}
