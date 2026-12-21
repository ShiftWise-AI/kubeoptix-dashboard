import { CORE_AI_REPORTS_DOWNLOAD_PATH, CORE_AI_REPORTS_PATH, CORE_AI_REQUEST_TIMEOUT_MS } from '../config/api'
import { ApiRequestError, executeRequest, type ApiResult } from './httpClient'

export type PredictiveAnalysisRequest = {
  namespaces: string[]
  enableMl?: boolean
}

export type PredictiveAnalysisResult = ApiResult & {
  executionId: string
}

export class ReportsDownloadError extends ApiRequestError {
  readonly reason: 'inProgress' | 'noReports' | 'other'

  constructor(statusCode: number, payload: unknown) {
    super(`Could not download reports (status ${statusCode}).`, statusCode, payload)
    const detail = typeof payload === 'object' && payload !== null && 'detail' in payload
      ? payload.detail
      : null
    const code = typeof detail === 'object' && detail !== null && 'code' in detail
      ? detail.code
      : null
    this.reason = statusCode === 409 && code === 'REPORTS_IN_PROGRESS'
      ? 'inProgress'
      : statusCode === 404 && code === 'NO_REPORTS'
        ? 'noReports'
        : 'other'
  }
}

export async function fetchReportsZip(): Promise<Blob> {
  const response = await fetch(CORE_AI_REPORTS_DOWNLOAD_PATH, {
    method: 'GET',
    headers: { Accept: 'application/zip' },
  })

  if (response.status === 200) {
    return response.blob()
  }

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kubeoptix-auth-expired'))
  }

  const text = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    throw new ReportsDownloadError(response.status, text)
  }
  throw new ReportsDownloadError(response.status, payload)
}

export async function fetchReportZip(reportFileName: string): Promise<Blob> {
  const response = await fetch(
    `${CORE_AI_REPORTS_DOWNLOAD_PATH}/${encodeURIComponent(reportFileName)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/zip' },
    },
  )

  if (response.status === 200) {
    return response.blob()
  }

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kubeoptix-auth-expired'))
  }

  const text = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(text) as unknown
  } catch {
    payload = text
  }
  throw new ReportsDownloadError(response.status, payload)
}

function getExecutionId(payload: object): string | null {
  const candidate = payload as Record<string, unknown>
  const executionId = candidate.execute_id
    ?? candidate.execution_id
    ?? candidate.executionId
    ?? candidate.exec_id
  return typeof executionId === 'string' && executionId.trim() ? executionId : null
}

function buildPayload(request: PredictiveAnalysisRequest): Record<string, unknown> {
  return {
    namespaces: request.namespaces,
    enable_ml: request.enableMl ?? true,
  }
}

export async function runPredictiveAnalysis(
  request: PredictiveAnalysisRequest,
): Promise<PredictiveAnalysisResult> {
  const result = await executeRequest(
    'POST',
    CORE_AI_REPORTS_PATH,
    buildPayload(request),
    { timeoutMs: CORE_AI_REQUEST_TIMEOUT_MS },
  )

  if (typeof result.payload !== 'object' || result.payload === null) {
    throw new ApiRequestError(
      'The core-ai API returned an unexpected response.',
      result.statusCode,
      result.payload,
    )
  }

  const executionId = getExecutionId(result.payload)
  if (!executionId) {
    throw new ApiRequestError(
      'The core-ai API response did not include an execution ID.',
      result.statusCode,
      result.payload,
    )
  }

  return { ...result, executionId }
}
