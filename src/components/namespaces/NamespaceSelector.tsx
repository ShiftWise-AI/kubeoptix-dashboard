import { useMemo, useState, type ReactNode } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  EmptyState,
  EmptyStateActions,
  EmptyStateBody,
  EmptyStateFooter,
  Label,
  SearchInput,
  Toolbar,
  ToolbarContent,
  ToolbarGroup,
  ToolbarItem,
  Tooltip,
} from '@patternfly/react-core'
import { CheckCircleIcon, CubesIcon, FilterIcon, SearchIcon, SyncAltIcon } from '@patternfly/react-icons'
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table'
import { useI18n } from '../../i18n'
import type { NamespaceCollectionState } from '../../services/harvesterService'
import { SkeletonList } from '../ListStates'
import {
  addToSelection,
  filterNamespaces,
  getNamespaceCollectionDisplayState,
  getSelectionState,
  removeFromSelection,
} from './namespaceSelection'

const TABLE_CHECK_CLASS = 'pf-v6-c-table__check'

export interface NamespaceSelectorProps {
  /** Unique prefix for DOM ids, so several selectors can coexist. */
  id: string
  namespaces: readonly string[]
  selected: readonly string[]
  onSelectedChange: (selected: string[]) => void
  onRefresh: () => void
  isLoading?: boolean
  isDisabled?: boolean
  error?: string | null
  /** Namespaces that already have collected data. When omitted, the status column is hidden. */
  collectedNamespaces?: ReadonlySet<string> | null
  /** Statuses from the current collection, which take precedence over historical data. */
  collectionStatuses?: Readonly<Record<string, NamespaceCollectionState>> | null
  /** Overrides the empty-state title/description shown when the API returns no namespaces. */
  emptyStateTitle?: string
  emptyStateBody?: string
  /** Extra action rendered next to Refresh in the empty state (e.g. a shortcut to another page). */
  emptyStateAction?: ReactNode
}

export function NamespaceSelector({
  id,
  namespaces,
  selected,
  onSelectedChange,
  onRefresh,
  isLoading = false,
  isDisabled = false,
  error = null,
  collectedNamespaces = null,
  collectionStatuses = null,
  emptyStateTitle,
  emptyStateBody,
  emptyStateAction,
}: NamespaceSelectorProps) {
  const { t } = useI18n()
  const [filter, setFilter] = useState('')

  const filteredNamespaces = useMemo(() => filterNamespaces(namespaces, filter), [namespaces, filter])
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const visibleSelectionState = getSelectionState(filteredNamespaces, selected)
  const selectedCount = selected.length
  const hasNamespaces = namespaces.length > 0
  const hasRows = filteredNamespaces.length > 0
  const showStatusColumn = collectedNamespaces !== null || collectionStatuses !== null
  const columnCount = showStatusColumn ? 3 : 2

  function toggleNamespace(namespace: string, isSelecting: boolean) {
    onSelectedChange(isSelecting ? addToSelection(selected, [namespace]) : removeFromSelection(selected, [namespace]))
  }

  function toggleVisible(isSelecting: boolean) {
    onSelectedChange(
      isSelecting ? addToSelection(selected, filteredNamespaces) : removeFromSelection(selected, filteredNamespaces),
    )
  }

  function renderEmptyState() {
    const isFilterMiss = hasNamespaces
    return (
      <EmptyState
        variant="sm"
        headingLevel="h3"
        icon={isFilterMiss ? SearchIcon : CubesIcon}
        titleText={isFilterMiss ? t('namespaces.noResultsTitle') : (emptyStateTitle ?? t('namespaces.emptyTitle'))}
      >
        <EmptyStateBody>
          {isFilterMiss
            ? t('namespaces.noResultsBody', { filter: filter.trim() })
            : (emptyStateBody ?? t('namespaces.emptyBody'))}
        </EmptyStateBody>
        <EmptyStateFooter>
          <EmptyStateActions>
            {isFilterMiss ? (
              <Button variant="link" onClick={() => setFilter('')}>
                {t('namespaces.clearFilter')}
              </Button>
            ) : (
              <>
                {emptyStateAction}
                <Button variant="link" icon={<SyncAltIcon />} onClick={onRefresh} isDisabled={isDisabled}>
                  {t('common.refresh')}
                </Button>
              </>
            )}
          </EmptyStateActions>
        </EmptyStateFooter>
      </EmptyState>
    )
  }

  function renderCollectionStatus(namespace: string) {
    const state = getNamespaceCollectionDisplayState(namespace, collectedNamespaces, collectionStatuses)
    switch (state) {
      case 'completed':
        return (
          <Label isCompact color="green" icon={<CheckCircleIcon />}>
            {t('namespaces.collected')}
          </Label>
        )
      case 'running':
        return <Label isCompact color="blue">{t('namespaces.collecting')}</Label>
      case 'pending':
        return <Label isCompact color="grey">{t('namespaces.pending')}</Label>
      case 'failed':
        return <Label isCompact color="red">{t('namespaces.failed')}</Label>
      case 'unavailable':
        return <Label isCompact color="orange">{t('namespaces.unavailable')}</Label>
      default:
        return <Label isCompact color="grey">{t('namespaces.notCollected')}</Label>
    }
  }

  return (
    <div className="namespace-selector" id={id}>
      <Toolbar id={`${id}-toolbar`} className="namespace-selector-toolbar">
        <ToolbarContent alignItems="center">
          <ToolbarItem
            className="namespace-selector-search"
            // Enter must only filter, never submit the surrounding form.
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
              }
            }}
          >
            <SearchInput
              id={`${id}-filter`}
              aria-label={t('namespaces.filterLabel')}
              placeholder={t('namespaces.filterPlaceholder')}
              resetButtonLabel={t('namespaces.clearFilter')}
              value={filter}
              onChange={(_event, value) => setFilter(value)}
              onClear={() => setFilter('')}
              isDisabled={isDisabled}
            />
          </ToolbarItem>
          <ToolbarGroup variant="action-group">
            <ToolbarItem>
              <Button
                type="button"
                variant="secondary"
                icon={<FilterIcon />}
                onClick={() => toggleVisible(true)}
                isDisabled={isDisabled || !hasRows || visibleSelectionState === 'all'}
              >
                {t('namespaces.selectFiltered')}
              </Button>
            </ToolbarItem>
            <ToolbarItem>
              <Button
                type="button"
                variant="secondary"
                onClick={() => onSelectedChange([])}
                isDisabled={isDisabled || selectedCount === 0}
              >
                {t('common.clearSelection')}
              </Button>
            </ToolbarItem>
            <ToolbarItem>
              <Tooltip content={isLoading ? t('common.refreshing') : t('common.refresh')}>
                <Button
                  type="button"
                  variant="secondary"
                  icon={<SyncAltIcon />}
                  aria-label={isLoading ? t('common.refreshing') : t('common.refresh')}
                  onClick={onRefresh}
                  isDisabled={isDisabled || isLoading}
                  isLoading={isLoading}
                >
                  {t('common.refresh')}
                </Button>
              </Tooltip>
            </ToolbarItem>
          </ToolbarGroup>
          <ToolbarItem align={{ default: 'alignEnd' }}>
            <span aria-live="polite">
              <Label color={selectedCount > 0 ? 'blue' : 'grey'} id={`${id}-selected-count`}>
                {t('common.selectedCount', { selected: selectedCount, total: namespaces.length })}
              </Label>
            </span>
          </ToolbarItem>
        </ToolbarContent>
      </Toolbar>

      {error ? <Alert isInline variant="danger" title={error} className="namespace-selector-error" /> : null}

      <div className="namespace-table-scroll">
        {isLoading && !hasNamespaces ? (
          <div className="namespace-table-placeholder">
            <SkeletonList label={t('common.loading')} rows={4} />
          </div>
        ) : (
          <Table aria-label={t('namespaces.tableLabel')} variant="compact" isStickyHeader>
            <Thead>
              <Tr>
                <Th className={TABLE_CHECK_CLASS} screenReaderText={t('namespaces.selectAllVisible')}>
                  <Checkbox
                    id={`${id}-select-all`}
                    aria-label={t('namespaces.selectAllVisible')}
                    isChecked={visibleSelectionState === 'all' ? true : visibleSelectionState === 'some' ? null : false}
                    onChange={(_event, checked) => toggleVisible(checked)}
                    isDisabled={isDisabled || !hasRows}
                  />
                </Th>
                <Th>{t('namespaces.columnName')}</Th>
                {showStatusColumn ? <Th>{t('namespaces.columnStatus')}</Th> : null}
              </Tr>
            </Thead>
            <Tbody>
              {hasRows ? (
                filteredNamespaces.map((namespace) => {
                  const isSelected = selectedSet.has(namespace)
                  return (
                    <Tr key={namespace} isRowSelected={isSelected}>
                      <Td className={TABLE_CHECK_CLASS}>
                        <Checkbox
                          id={`${id}-row-${namespace}`}
                          aria-label={t('namespaces.selectRow', { namespace })}
                          isChecked={isSelected}
                          onChange={(_event, checked) => toggleNamespace(namespace, checked)}
                          isDisabled={isDisabled}
                        />
                      </Td>
                      <Td dataLabel={t('namespaces.columnName')}>
                        <span className="namespace-name">{namespace}</span>
                      </Td>
                      {showStatusColumn ? (
                        <Td dataLabel={t('namespaces.columnStatus')} aria-live="polite">
                          {renderCollectionStatus(namespace)}
                        </Td>
                      ) : null}
                    </Tr>
                  )
                })
              ) : (
                <Tr>
                  <Td colSpan={columnCount}>{renderEmptyState()}</Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        )}
      </div>
    </div>
  )
}
