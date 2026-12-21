import {
  SYSTEM_SETTINGS_LLM_MODELS_PATH,
  SYSTEM_SETTINGS_LLM_VALIDATE_PATH,
  SYSTEM_SETTINGS_LOGO_PATH,
  SYSTEM_SETTINGS_PATH,
  SYSTEM_SETTINGS_STATUS_PATH,
} from '../config/api'
import { ApiRequestError, executeRequest } from './httpClient'

export type Language = 'pt-BR' | 'en-US' | 'es-ES' | 'it-IT'
export type SettingsStatus = 'active' | 'inactive'
export type ExtractionMethod = 'ml' | 'llm'
export type AiProvider = 'openai' | 'gemini' | 'anthropic' | 'xai' | 'cursor'
export type CredentialAction = 'unchanged' | 'replace' | 'clear'

export type SystemSettings = {
  id: string
  language: Language
  cursorApiKey: string
  cursorModel: string
  llmApiKey: string
  llmModel: string
  llmProvider?: AiProvider
  aiProvider?: AiProvider
  llmApiKeyConfigured?: boolean
  llmCredentialConfigured?: boolean
  llmApiKeyMasked?: string
  llmCredentialState?: 'configured' | 'missing' | 'rotated'
  status: SettingsStatus
  defaultExtractionMethod: ExtractionMethod
  hasLogo: boolean
  createdAt: string
}

export type SystemSettingsInput = {
  language: Language
  cursorApiKey?: string
  cursorModel: string
  llmApiKey?: string
  llmModel: string
  llmProvider?: AiProvider
  llmApiKeyAction?: CredentialAction
  status: SettingsStatus
  defaultExtractionMethod: ExtractionMethod
}

export type LlmModelOption = {
  id: string
  name?: string
  capabilities?: string[]
  enabled?: boolean
  status?: string
}

export type LlmValidationResult = {
  valid: boolean
  message?: string
}

export function getActiveAiProvider(settings: SystemSettings): AiProvider {
  return settings.llmProvider ?? settings.aiProvider ?? 'openai'
}

function isMaskedCredential(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === ''
    || normalized === '********'
    || normalized === '***'
    || normalized.includes('masked')
    || /^[*•]+$/.test(normalized)
}

function sanitizeCredentialFields(input: Partial<SystemSettingsInput>): Partial<SystemSettingsInput> {
  const sanitized = { ...input }
  if (sanitized.llmApiKeyAction === 'unchanged') {
    delete sanitized.llmApiKeyAction
  }
  if ('llmApiKey' in sanitized && (
    sanitized.llmApiKeyAction !== 'replace'
    || typeof sanitized.llmApiKey !== 'string'
    || isMaskedCredential(sanitized.llmApiKey)
  )) {
    delete sanitized.llmApiKey
  }
  if ('cursorApiKey' in sanitized && (
    typeof sanitized.cursorApiKey !== 'string'
    || isMaskedCredential(sanitized.cursorApiKey)
  )) {
    delete sanitized.cursorApiKey
  }
  return sanitized
}

// Returns null when no settings record exists yet (API responds 404).
export async function fetchSystemSettings(): Promise<SystemSettings | null> {
  try {
    const result = await executeRequest('GET', SYSTEM_SETTINGS_PATH)
    return result.payload as SystemSettings
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 404) {
      return null
    }
    throw error
  }
}

// Lightweight check used to decide the initial screen without loading full settings.
export async function fetchSystemSettingsExists(): Promise<boolean> {
  try {
    await executeRequest('GET', SYSTEM_SETTINGS_STATUS_PATH)
    return true
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 404) {
      return false
    }
    throw error
  }
}

// Used when no record exists yet: creates the single system settings record.
export async function createSystemSettings(input: SystemSettingsInput): Promise<SystemSettings> {
  const result = await executeRequest('PUT', SYSTEM_SETTINGS_PATH, sanitizeCredentialFields(input) as Record<string, unknown>)
  return result.payload as SystemSettings
}

// Used when a record already exists: partially updates the system settings record.
export async function updateSystemSettings(input: Partial<SystemSettingsInput>): Promise<SystemSettings> {
  const sanitized = sanitizeCredentialFields(input)
  const { statusCode, payload } = await executeRequest('PATCH', SYSTEM_SETTINGS_PATH, sanitized as Record<string, unknown>)
  if (input.language !== undefined && (
    typeof payload !== 'object' || payload === null || !('language' in payload) || payload.language !== input.language
  )) {
    throw new ApiRequestError('The API did not confirm the requested language.', statusCode, null, 'invalidResponse')
  }
  return payload as SystemSettings
}

export async function discoverLlmModels(
  provider: AiProvider,
  credential?: string,
): Promise<LlmModelOption[]> {
  const body: Record<string, unknown> = { provider }
  if (credential && !isMaskedCredential(credential)) {
    body.credential = credential
  }
  const { payload } = await executeRequest(
    'POST',
    SYSTEM_SETTINGS_LLM_MODELS_PATH,
    body,
  )
  const raw = Array.isArray(payload)
    ? payload
    : typeof payload === 'object' && payload !== null && 'models' in payload
      ? (payload as { models: unknown }).models
      : []
  if (!Array.isArray(raw)) return []

  return raw.flatMap((item): LlmModelOption[] => {
    if (typeof item === 'string') return [{ id: item }]
    if (typeof item !== 'object' || item === null) return []
    const model = item as Record<string, unknown>
    const id = typeof model.id === 'string'
      ? model.id
      : typeof model.name === 'string'
        ? model.name
        : ''
    if (!id) return []
    return [{
      id,
      name: typeof model.name === 'string' ? model.name : id,
      capabilities: Array.isArray(model.supportedGenerationMethods)
        ? model.supportedGenerationMethods.filter((value): value is string => typeof value === 'string')
        : Array.isArray(model.capabilities)
          ? model.capabilities.filter((value): value is string => typeof value === 'string')
          : undefined,
      enabled: typeof model.enabled === 'boolean' ? model.enabled : undefined,
      status: typeof model.status === 'string' ? model.status : undefined,
    }]
  }).filter((model) => {
    if (model.enabled === false) return false
    if (model.status && ['deprecated', 'retired', 'disabled'].includes(model.status.toLowerCase())) return false
    if (provider === 'gemini' && model.capabilities?.length) {
      return model.capabilities.some((capability) => capability.toLowerCase().includes('generatecontent'))
    }
    return true
  })
}

export async function validateLlmConnection(
  provider: AiProvider,
  model: string,
  credential?: string,
): Promise<LlmValidationResult> {
  const body: Record<string, unknown> = { provider, model }
  if (credential && !isMaskedCredential(credential)) {
    body.credential = credential
  }
  const { payload } = await executeRequest(
    'POST',
    SYSTEM_SETTINGS_LLM_VALIDATE_PATH,
    body,
  )
  if (typeof payload !== 'object' || payload === null) {
    return { valid: false }
  }
  const result = payload as Record<string, unknown>
  return {
    valid: result.valid === true,
    message: typeof result.message === 'string' ? result.message : undefined,
  }
}

export const LOGO_MAX_SIZE_BYTES = 2 * 1024 * 1024
export const LOGO_ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']

export type LogoValidationError = 'unsupportedType' | 'tooLarge'

export function validateLogoFile(file: File): LogoValidationError | null {
  if (!LOGO_ACCEPTED_MIME_TYPES.includes(file.type)) {
    return 'unsupportedType'
  }

  if (file.size > LOGO_MAX_SIZE_BYTES) {
    return 'tooLarge'
  }

  return null
}

// The API expects the raw image bytes in the request body, not a multipart form.
export async function uploadSystemLogo(file: File): Promise<SystemSettings> {
  const response = await fetch(SYSTEM_SETTINGS_LOGO_PATH, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  })

  const text = await response.text()

  if (!response.ok) {
    throw new ApiRequestError(
      `Could not upload the logo (status ${response.status}).`,
      response.status,
      text,
    )
  }

  return JSON.parse(text) as SystemSettings
}

export async function deleteSystemLogo(): Promise<void> {
  await executeRequest('DELETE', SYSTEM_SETTINGS_LOGO_PATH)
}

// Returns an object URL for the stored logo, or null when no logo is stored.
// Callers must revoke the returned URL when it is no longer displayed.
export async function fetchSystemLogoUrl(): Promise<string | null> {
  const response = await fetch(SYSTEM_SETTINGS_LOGO_PATH, { method: 'GET' })

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new ApiRequestError(
      `Could not load the logo (status ${response.status}).`,
      response.status,
      null,
    )
  }

  const blob = await response.blob()
  return blob.size > 0 ? URL.createObjectURL(blob) : null
}
