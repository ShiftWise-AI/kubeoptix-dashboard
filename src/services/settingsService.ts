import {
  SYSTEM_SETTINGS_ANTHROPIC_VALIDATE_PATH,
  SYSTEM_SETTINGS_GEMINI_VALIDATE_PATH,
  SYSTEM_SETTINGS_LLM_MODELS_PATH,
  SYSTEM_SETTINGS_OPENAI_MODELS_VALIDATE_PATH,
  SYSTEM_SETTINGS_LLM_VALIDATE_PATH,
  SYSTEM_SETTINGS_LOGO_PATH,
  SYSTEM_SETTINGS_PATH,
  SYSTEM_SETTINGS_STATUS_PATH,
  SYSTEM_SETTINGS_XAI_VALIDATE_PATH,
} from '../config/api'
import { LocalizedError } from '../utils/uiMessage'
import { ApiRequestError, executeRequest, type ApiResult } from './httpClient'

export type Language = 'pt-BR' | 'en-US' | 'es-ES' | 'it-IT'
export type SettingsStatus = 'active' | 'inactive'
export type ExtractionMethod = 'ml' | 'llm'
export type AiProvider = 'openai' | 'gemini' | 'anthropic' | 'xai' | 'cursor'
export type CredentialAction = 'unchanged' | 'replace' | 'clear'

export type SystemSettings = {
  id: string
  language: Language
  cursorApiKey: string
  cursorModel: string | null
  llmApiKey: string
  llmModel: string | null
  llmProvider?: AiProvider | 'legacy' | 'azure_openai' | null
  aiProvider?: AiProvider
  llmCredential?: { configured: boolean; masked?: string | null }
  llmApiKeyConfigured?: boolean
  llmCredentialConfigured?: boolean
  llmApiKeyMasked?: string
  llmCredentialState?: 'configured' | 'missing' | 'rotated'
  status: SettingsStatus
  defaultExtractionMethod: ExtractionMethod
  anonymizeApplicationLogs: boolean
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
  anonymizeApplicationLogs: boolean
}

export type LlmModelOption = {
  id: string
  name?: string
  capabilities?: string[]
  enabled?: boolean
  status?: string
}

export type LlmDiscoveryResult = {
  models: LlmModelOption[]
  inconclusive: number
}

export type LlmValidationResult = {
  valid: boolean
  inconclusive?: boolean
  message?: string
}

export type OpenAiModelsValidationResult = {
  models: string[]
  checked: number
  inconclusive: number
}

function isSpecializedModel(id: string): boolean {
  const normalized = id.trim().toLowerCase()
  const modelId = normalized.startsWith('ft:') ? normalized.split(':')[1] : normalized
  return /(?:^|[-_./:])(?:audio|speech|transcribe|transcription|whisper|tts|image|imagen|dall-e|video|sora|veo|realtime|embedding|embeddings|moderation)(?=$|[-_./:\d])/.test(modelId)
}

export function getActiveAiProvider(settings: SystemSettings): AiProvider | undefined {
  const provider = settings.llmProvider ?? settings.aiProvider
  return provider === 'openai' || provider === 'gemini' || provider === 'anthropic'
    || provider === 'xai' ? provider : undefined
}

export type LlmProviderDisplay =
  | AiProvider
  | 'azure_openai'
  | 'unknown'

export function getLlmProviderDisplay(settings: SystemSettings): LlmProviderDisplay {
  const provider = settings.llmProvider ?? settings.aiProvider
  if (provider === 'openai' || provider === 'gemini' || provider === 'anthropic'
    || provider === 'xai' || provider === 'cursor') {
    return provider
  }
  if (provider === 'azure_openai') {
    return 'azure_openai'
  }

  const model = typeof settings.llmModel === 'string' ? settings.llmModel.trim().toLowerCase() : ''
  if (/^(gpt-|o[134]-|chatgpt)/.test(model)) return 'openai'
  if (/^(gemini|gemma)/.test(model)) return 'gemini'
  if (/^claude/.test(model)) return 'anthropic'
  if (/^(grok|xai)/.test(model)) return 'xai'
  if (/^cursor/.test(model)) return 'cursor'
  return 'unknown'
}

function isMaskedCredential(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === ''
    || normalized === '********'
    || normalized === '***'
    || normalized.includes('masked')
    || /^[*•]+$/.test(normalized)
}

export function isUsableCredential(value: string): boolean {
  return !isMaskedCredential(value)
}

function sanitizeCredentialFields(input: Partial<SystemSettingsInput>): Partial<SystemSettingsInput> & {
  llmCredentialAction?: 'set' | 'clear'
} {
  const { llmApiKeyAction, ...sanitized } = input
  if (sanitized.llmModel !== undefined && !sanitized.llmModel.trim()) {
    delete sanitized.llmModel
  }
  if ('llmApiKey' in sanitized && (
    llmApiKeyAction !== 'replace'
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
  if (llmApiKeyAction === 'clear') return { ...sanitized, llmCredentialAction: 'clear' }
  if (llmApiKeyAction === 'replace' && sanitized.llmApiKey) {
    return { ...sanitized, llmCredentialAction: 'set' }
  }
  return sanitized
}

// Returns null when no settings record exists yet (API responds 404).
export async function fetchSystemSettings(): Promise<SystemSettings | null> {
  try {
    const result = await executeRequest('GET', SYSTEM_SETTINGS_PATH)
    return requireAnonymizationSetting(result.payload, result.statusCode)
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 404) {
      return null
    }
    throw error
  }
}

function requireAnonymizationSetting(payload: unknown, statusCode: number): SystemSettings {
  if (typeof payload !== 'object' || payload === null
    || !('anonymizeApplicationLogs' in payload) || typeof payload.anonymizeApplicationLogs !== 'boolean') {
    throw new ApiRequestError('Invalid anonymization setting.', statusCode, null, 'invalidResponse')
  }
  return payload as SystemSettings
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
  return requireAnonymizationSetting(result.payload, result.statusCode)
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
  if (input.anonymizeApplicationLogs !== undefined || input.language !== undefined) {
    return requireAnonymizationSetting(payload, statusCode)
  }
  return payload as SystemSettings
}

export async function discoverLlmModels(
  provider: AiProvider,
  credential?: string,
): Promise<LlmDiscoveryResult> {
  const body: Record<string, unknown> = { provider }
  if (credential && !isMaskedCredential(credential)) {
    body.credential = credential
  }
  const { payload, headers, statusCode } = await executeRequest(
    'POST',
    SYSTEM_SETTINGS_LLM_MODELS_PATH,
    body,
  )
  const raw = Array.isArray(payload)
    ? payload
    : typeof payload === 'object' && payload !== null && 'models' in payload
      ? (payload as { models: unknown }).models
      : null
  if (!Array.isArray(raw)) throw new ApiRequestError('Invalid model discovery response.', statusCode, payload, 'invalidResponse')
  if (!raw.every((item: unknown) => {
    if (typeof item === 'string') return item.trim().length > 0
    if (typeof item !== 'object' || item === null) return false
    const model = item as Record<string, unknown>
    return (typeof model.id === 'string' && model.id.trim().length > 0)
      || (typeof model.name === 'string' && model.name.trim().length > 0)
  })) throw new ApiRequestError('Invalid model discovery response.', statusCode, payload, 'invalidResponse')
  const count = headers.get('X-LLM-Discovery-Inconclusive')
  if (count !== null && (!/^(0|[1-9]\d*)$/.test(count) || !Number.isSafeInteger(Number(count)))) {
    throw new ApiRequestError('Invalid model discovery response.', statusCode, payload, 'invalidResponse')
  }

  const models = raw.flatMap((item): LlmModelOption[] => {
    if (typeof item === 'string') return [{ id: item }]
    if (typeof item !== 'object' || item === null) return []
    const model = item as Record<string, unknown>
    const id = typeof model.id === 'string' && model.id.trim()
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
    if (isSpecializedModel(model.id)) return false
    if (provider === 'gemini' && model.capabilities?.length) {
      return model.capabilities.some((capability) => capability.toLowerCase().includes('generatecontent'))
    }
    return true
  })
  return { models, inconclusive: count === null ? 0 : Number(count) }
}

export async function validateLlmConnection(
  provider: AiProvider,
  model: string,
  credential?: string,
): Promise<LlmValidationResult> {
  if (provider === 'openai') {
    const result = await validateOpenAiModels([model], credential)
    return { valid: result.models.length === 1, inconclusive: result.inconclusive === 1 }
  }

  if (provider === 'gemini' || provider === 'anthropic' || provider === 'xai') {
    const body: Record<string, unknown> = { model }
    if (credential !== undefined) {
      if (!isUsableCredential(credential)) throw new Error(`A valid ${provider} credential is required.`)
      body.credential = credential
    }
    const path = provider === 'gemini'
      ? SYSTEM_SETTINGS_GEMINI_VALIDATE_PATH
      : provider === 'anthropic' ? SYSTEM_SETTINGS_ANTHROPIC_VALIDATE_PATH : SYSTEM_SETTINGS_XAI_VALIDATE_PATH
    const { payload, statusCode } = await executeRequest('POST', path, body)
    if (typeof payload !== 'object' || payload === null
      || !('valid' in payload) || !('inconclusive' in payload)
      || typeof payload.valid !== 'boolean' || typeof payload.inconclusive !== 'boolean'
      || payload.valid === payload.inconclusive) {
      throw new ApiRequestError(`The API returned an invalid ${provider} validation response.`, statusCode, null, 'invalidResponse')
    }
    return { valid: payload.valid, inconclusive: payload.inconclusive }
  }

  const body: Record<string, unknown> = { provider, model }
  if (credential && !isMaskedCredential(credential)) {
    body.credential = credential
  }

  const { payload, statusCode } = await executeRequest(
    'POST',
    SYSTEM_SETTINGS_LLM_VALIDATE_PATH,
    body,
  )
  if (typeof payload !== 'object' || payload === null) {
    throw new ApiRequestError('The API returned an invalid validation response.', statusCode, payload, 'invalidResponse')
  }
  const result = payload as Record<string, unknown>
  if (typeof result.valid !== 'boolean' || (result.message !== undefined && typeof result.message !== 'string')) {
    throw new ApiRequestError('The API returned an invalid validation response.', statusCode, payload, 'invalidResponse')
  }
  return {
    valid: result.valid === true,
    message: typeof result.message === 'string' ? result.message : undefined,
  }
}

export async function validateOpenAiModels(
  models: string[],
  credential?: string,
): Promise<OpenAiModelsValidationResult> {
  const body: Record<string, unknown> = { models }
  if (credential !== undefined) {
    if (!isUsableCredential(credential)) throw new Error('A valid OpenAI credential is required.')
    body.credential = credential
  }
  let response: ApiResult
  try {
    response = await executeRequest('POST', SYSTEM_SETTINGS_OPENAI_MODELS_VALIDATE_PATH, body)
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 404) {
      throw new LocalizedError('settings.openAiValidationUnavailable')
    }
    throw error
  }
  const { payload, statusCode } = response
  if (typeof payload !== 'object' || payload === null || !('models' in payload)
    || !('checked' in payload) || !('inconclusive' in payload)
    || !Array.isArray(payload.models) || !payload.models.every((model: unknown) => typeof model === 'string' && models.includes(model))
    || new Set(payload.models).size !== payload.models.length
    || payload.checked !== models.length || typeof payload.inconclusive !== 'number'
    || !Number.isInteger(payload.inconclusive) || payload.inconclusive < 0
    || payload.models.length + payload.inconclusive !== payload.checked) {
    throw new ApiRequestError('The API returned an invalid model validation response.', statusCode, null, 'invalidResponse')
  }
  return { models: payload.models, checked: payload.checked, inconclusive: payload.inconclusive }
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

  return requireAnonymizationSetting(JSON.parse(text), response.status)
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
