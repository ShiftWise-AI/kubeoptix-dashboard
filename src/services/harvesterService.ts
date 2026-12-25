import { getApiPath } from '../config/api'
import type { TranslationKey } from '../i18n/types'
import { LocalizedError } from '../utils/uiMessage'
import { ApiRequestError, executeRequest } from './httpClient'

export type CollectionStatus = {
  state: 'idle' | 'running' | 'completed' | 'failed'
  progress: number
  error: { code: string; message: string } | null
}

export async function fetchCollectionStatus(): Promise<CollectionStatus> {
  const { payload } = await executeRequest('GET', getApiPath('harvester', '/collect/status/details'), undefined, { timeoutMs: 10000 })
  if (typeof payload !== 'object' || payload === null
    || !('state' in payload) || !['idle', 'running', 'completed', 'failed'].includes(String(payload.state))
    || !('progress' in payload) || typeof payload.progress !== 'number'
    || !Number.isInteger(payload.progress) || payload.progress < 0 || payload.progress > 100
    || !('error' in payload)
    || (payload.state === 'failed' && (typeof payload.error !== 'object' || payload.error === null
      || !('code' in payload.error) || typeof payload.error.code !== 'string'
      || !('message' in payload.error) || typeof payload.error.message !== 'string'))
    || (payload.state !== 'failed' && payload.error !== null)) {
    throw new LocalizedError('harvester.invalidProgress')
  }
  return payload as CollectionStatus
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
