import type { TranslationKey, TranslationParams } from '../i18n/types'
import { ApiRequestError } from '../services/httpClient'

/**
 * Message stored in state and translated only at render time, so it follows
 * the active language. `text` is reserved for messages produced by the API.
 */
export type UiMessage =
  | { key: TranslationKey; params?: TranslationParams }
  | { text: string }

type Translate = (key: TranslationKey, params?: TranslationParams) => string

const API_ERROR_KEYS: Record<string, TranslationKey> = {
  INVALID_MANIFEST: 'reports.invalidManifest',
  VERSION_CONFLICT: 'reports.versionConflict',
  IDEMPOTENCY_CONFLICT: 'reports.idempotencyConflict',
  DRAFT_CHANGED: 'reports.draftChanged',
  CHECKSUM_MISMATCH: 'reports.checksumMismatch',
  INCOMPLETE_VERSION: 'reports.incompleteVersionError',
  CONTENT_STORE_UNAVAILABLE: 'reports.contentStoreUnavailable',
}

/** Client-side validation error identified by a translation key. */
export class LocalizedError extends Error {
  readonly key: TranslationKey
  readonly params?: TranslationParams

  constructor(key: TranslationKey, params?: TranslationParams) {
    super(key)
    this.name = 'LocalizedError'
    this.key = key
    this.params = params
  }
}

export function toUiMessage(error: unknown, fallbackKey: TranslationKey): UiMessage {
  if (error instanceof LocalizedError) {
    return { key: error.key, params: error.params }
  }

  if (error instanceof ApiRequestError) {
    if (typeof error.payload === 'object' && error.payload !== null) {
      const payload = error.payload as Record<string, unknown>
      const code = typeof payload.code === 'string'
        ? payload.code
        : typeof payload.errorCode === 'string'
          ? payload.errorCode
          : null
      if (code && API_ERROR_KEYS[code]) {
        return { key: API_ERROR_KEYS[code] }
      }
    }
    switch (error.failureKind) {
      case 'timeout': return { key: 'common.requestTimedOut' }
      case 'network': return { key: 'common.apiUnreachable' }
      case 'invalidResponse': return { key: 'common.invalidApiResponse' }
      case 'status': return { key: 'common.requestFailedStatus', params: { status: error.statusCode } }
      default: break
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return { text: error.message }
  }

  return { key: fallbackKey }
}

export function formatUiMessage(message: UiMessage, t: Translate): string
export function formatUiMessage(message: UiMessage | null, t: Translate): string | null
export function formatUiMessage(message: UiMessage | null, t: Translate): string | null {
  if (!message) {
    return null
  }
  return 'key' in message ? t(message.key, message.params) : message.text
}

export function hasMessageKey(message: UiMessage | null, key: TranslationKey): boolean {
  return message !== null && 'key' in message && message.key === key
}
