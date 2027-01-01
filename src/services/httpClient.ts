/** Generic client-side failure category; undefined when the message comes from the API itself. */
export type ApiErrorReason = 'timeout' | 'network' | 'invalidResponse' | 'status'

export class ApiRequestError extends Error {
  readonly statusCode: number
  readonly payload: unknown
  readonly failureKind?: ApiErrorReason

  constructor(message: string, statusCode: number, payload: unknown, failureKind?: ApiErrorReason) {
    super(message)
    this.name = 'ApiRequestError'
    this.statusCode = statusCode
    this.payload = payload
    this.failureKind = failureKind
  }
}

export type ApiResult = {
  statusCode: number
  payload: unknown
  headers: Headers
}

export type RequestOptions = {
  timeoutMs?: number
  headers?: Record<string, string>
}

export async function executeRequest(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
  options?: RequestOptions,
): Promise<ApiResult> {
  const timeoutMs = options?.timeoutMs
  const controller = timeoutMs ? new AbortController() : undefined
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : undefined

  let response: Response

  try {
    response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...options?.headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller?.signal,
    })
  } catch (error) {
    if (controller?.signal.aborted) {
      throw new ApiRequestError(`Request timed out after ${timeoutMs} ms.`, 408, null, 'timeout')
    }

    throw new ApiRequestError(
      error instanceof Error ? error.message : 'Could not reach the API.',
      0,
      null,
      'network',
    )
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }

  const text = await response.text()
  let payload: unknown

  try {
    payload = text ? JSON.parse(text) : { status: response.statusText }
  } catch {
    throw new ApiRequestError('The API returned an invalid response.', response.status, text, 'invalidResponse')
  }

  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kubeoptix-auth-expired'))
    }
    const hasApiMessage = typeof payload === 'object' && payload !== null && 'error' in payload
    throw new ApiRequestError(
      hasApiMessage
        ? String((payload as Record<string, unknown>).error)
        : `Request failed with status ${response.status}`,
      response.status,
      payload,
      hasApiMessage ? undefined : 'status',
    )
  }

  return { statusCode: response.status, payload, headers: response.headers }
}
