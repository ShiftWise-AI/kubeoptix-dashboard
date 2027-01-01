import { getApiPath } from '../config/api'
import type { TranslationKey } from '../i18n/types'
import { LocalizedError } from '../utils/uiMessage'
import { ApiRequestError, executeRequest } from './httpClient'

export type NamespaceCollectionState = 'pending' | 'running' | 'completed' | 'failed' | 'unavailable'

export type NamespaceCollectionStatus = {
  namespace: string
  state: NamespaceCollectionState
}

export type CollectionStatus = {
  state: 'idle' | 'running' | 'completed' | 'failed'
  progress: number
  error: { code: string; message: string } | null
  namespaceStatuses?: NamespaceCollectionStatus[]
}

function isCollectionState(value: unknown): value is CollectionStatus['state'] {
  return value === 'idle' || value === 'running' || value === 'completed' || value === 'failed'
}

function normalizeNamespaceState(value: unknown): NamespaceCollectionState | null {
  switch (value) {
    case 'completed':
    case 'success':
    case 'succeeded':
    case 'collected':
      return 'completed'
    case 'running':
    case 'collecting':
    case 'in_progress':
      return 'running'
    case 'failed':
    case 'error':
      return 'failed'
    case 'pending':
    case 'queued':
    case 'not_started':
      return 'pending'
    case 'unavailable':
    case 'unknown':
      return 'unavailable'
    default:
      return null
  }
}

function parseNamespaceStatusEntry(
  value: unknown,
  namespaceFromKey?: string,
): NamespaceCollectionStatus | null {
  if (typeof value === 'string') {
    const namespace = namespaceFromKey ?? value.trim()
    return namespace ? { namespace, state: namespaceFromKey ? normalizeNamespaceState(value) ?? 'unavailable' : 'pending' } : null
  }

  if (typeof value !== 'object' || value === null) {
    return null
  }

  const candidate = value as Record<string, unknown>
  const namespace = namespaceFromKey
    ?? (typeof candidate.namespace === 'string' ? candidate.namespace : undefined)
    ?? (typeof candidate.name === 'string' ? candidate.name : undefined)
  const rawState = candidate.state ?? candidate.status
  const state = rawState === undefined
    ? 'pending'
    : normalizeNamespaceState(rawState) ?? 'unavailable'

  if (!namespace || !state) {
    return null
  }

  return { namespace, state }
}

function parseNamespaceStatusContainer(value: unknown): NamespaceCollectionStatus[] | null {
  if (Array.isArray(value)) {
    const statuses = value.map((entry) => parseNamespaceStatusEntry(entry))
    return statuses.some((entry) => entry === null) ? null : statuses as NamespaceCollectionStatus[]
  }

  if (typeof value === 'object' && value !== null) {
    const statuses = Object.entries(value)
      .map(([namespace, status]) => parseNamespaceStatusEntry(status, namespace))
    return statuses.some((entry) => entry === null) ? null : statuses as NamespaceCollectionStatus[]
  }

  return null
}

function parseCollectionNamespaceStatuses(payload: Record<string, unknown>): NamespaceCollectionStatus[] | undefined {
  const containerKeys = ['namespaceStatuses', 'namespace_statuses', 'namespaceStates', 'namespace_states', 'namespaces']
  const statusesByNamespace = new Map<string, NamespaceCollectionState>()
  let hasNamespaceData = false

  for (const key of containerKeys) {
    if (!(key in payload)) {
      continue
    }
    const parsed = parseNamespaceStatusContainer(payload[key])
    if (!parsed) {
      throw new LocalizedError('harvester.invalidStatus')
    }
    hasNamespaceData = true
    for (const status of parsed) {
      statusesByNamespace.set(status.namespace, status.state)
    }
  }

  const stateListKeys: Array<[string, NamespaceCollectionState]> = [
    ['requested_namespaces', 'pending'],
    ['selected_namespaces', 'pending'],
    ['pending_namespaces', 'pending'],
    ['running_namespaces', 'running'],
    ['completed_namespaces', 'completed'],
    ['collected_namespaces', 'completed'],
    ['failed_namespaces', 'failed'],
    ['unavailable_namespaces', 'unavailable'],
  ]

  for (const [key, state] of stateListKeys) {
    if (!(key in payload)) {
      continue
    }
    const parsed = parseNamespaceStatusContainer(payload[key])
    if (!parsed) {
      throw new LocalizedError('harvester.invalidStatus')
    }
    hasNamespaceData = true
    for (const status of parsed) {
      statusesByNamespace.set(status.namespace, state)
    }
  }

  return hasNamespaceData
    ? Array.from(statusesByNamespace, ([namespace, state]) => ({ namespace, state }))
    : undefined
}

export async function fetchCollectionStatus(): Promise<CollectionStatus> {
  const { payload } = await executeRequest('GET', getApiPath('harvester', '/collect/status/details'), undefined, { timeoutMs: 10000 })
  if (typeof payload !== 'object' || payload === null
    || !('state' in payload) || !isCollectionState(payload.state)
    || !('progress' in payload) || typeof payload.progress !== 'number'
    || !Number.isInteger(payload.progress) || payload.progress < 0 || payload.progress > 100
    || !('error' in payload)
    || (payload.state === 'failed' && (typeof payload.error !== 'object' || payload.error === null
      || !('code' in payload.error) || typeof payload.error.code !== 'string'
      || !('message' in payload.error) || typeof payload.error.message !== 'string'))
    || (payload.state !== 'failed' && payload.error !== null)) {
    throw new LocalizedError('harvester.invalidProgress')
  }

  const candidate = payload as Record<string, unknown>
  const namespaceStatuses = parseCollectionNamespaceStatuses(candidate)
  return {
    state: payload.state,
    progress: payload.progress,
    error: payload.error as CollectionStatus['error'],
    ...(namespaceStatuses ? { namespaceStatuses } : {}),
  }
}

export function mergeNamespaceCollectionStatuses(
  previous: Readonly<Record<string, NamespaceCollectionState>>,
  updates: readonly NamespaceCollectionStatus[],
): Record<string, NamespaceCollectionState> {
  const next = { ...previous }
  for (const update of updates) {
    const current = next[update.namespace]
    if (current === 'failed' || (current === 'completed' && update.state !== 'failed')) {
      continue
    }
    next[update.namespace] = update.state
  }
  return next
}

export function settleNamespaceCollectionStatuses(
  statuses: Readonly<Record<string, NamespaceCollectionState>>,
  state: 'completed' | 'failed',
): Record<string, NamespaceCollectionState> {
  return Object.fromEntries(
    Object.entries(statuses).map(([namespace, status]) => [
      namespace,
      state === 'failed'
        ? 'failed'
        : status === 'failed' || status === 'unavailable'
          ? status
          : 'completed',
    ]),
  )
}

export function getCollectionErrorKey(error: unknown): TranslationKey | null {
  if (!(error instanceof ApiRequestError)) return null
  const code = getDownloadErrorDetail(error.payload).code
  return code === 'SETTINGS_UNAVAILABLE' || code === 'SETTINGS_INVALID'
    ? 'harvester.settingsUnavailable'
    : null
}

export function getCollectionFailureKey(code: string): TranslationKey {
  return code === 'ANONYMIZATION_FAILED' ? 'harvester.anonymizationFailed' : 'harvester.collectionFailed'
}

export interface AssessmentArchive {
  blob: Blob
  filename: string
}

function getDownloadErrorDetail(payload: unknown): { code?: string; message?: string } {
  if (typeof payload !== 'object' || payload === null || !('detail' in payload)) {
    return {}
  }
  const detail = payload.detail
  if (typeof detail !== 'object' || detail === null) {
    return {}
  }
  return {
    code: 'code' in detail && typeof detail.code === 'string' ? detail.code : undefined,
    message: 'message' in detail && typeof detail.message === 'string' ? detail.message : undefined,
  }
}

export function isAssessmentCollectionRunning(error: unknown): boolean {
  return error instanceof ApiRequestError
    && error.statusCode === 409
    && getDownloadErrorDetail(error.payload).code === 'ASSESSMENT_COLLECTION_RUNNING'
}

export function getAssessmentDownloadErrorKey(error: unknown): TranslationKey | null {
  if (!(error instanceof ApiRequestError)) {
    return null
  }

  switch (error.statusCode) {
    case 404: return 'harvester.downloadNotFound'
    case 409: return 'harvester.downloadCollectionRunning'
    case 422: return 'harvester.downloadEmpty'
    case 500:
      return getDownloadErrorDetail(error.payload).code === 'ASSESSMENT_INVALID_PATH'
        ? 'harvester.downloadInvalidPath'
        : 'harvester.downloadArchiveFailed'
    default: return null
  }
}

export async function downloadAssessment(): Promise<AssessmentArchive> {
  const response = await fetch(getApiPath('harvester', '/assessment/download'), {
    method: 'GET',
    headers: { Accept: 'application/zip' },
  })

  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kubeoptix-auth-expired'))
    }
    const text = await response.text()
    let payload: unknown
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      throw new ApiRequestError('The API returned an invalid response.', response.status, text)
    }
    throw new ApiRequestError(
      getDownloadErrorDetail(payload).message || 'Could not download the assessment.',
      response.status,
      payload,
    )
  }

  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition')
  const match = disposition?.match(/(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i)
  const filename = (match?.[1] || match?.[2])?.trim() || 'assessment.zip'

  return {
    blob: blob.type === 'application/zip' ? blob : new Blob([blob], { type: 'application/zip' }),
    filename,
  }
}
