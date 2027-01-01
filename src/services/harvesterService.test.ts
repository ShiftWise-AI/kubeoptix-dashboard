import { afterEach, describe, expect, it, vi } from 'vitest'
import { getApiPath } from '../config/api'
import { translate } from '../i18n/translate'
import { ApiRequestError } from './httpClient'
import {
  downloadAssessment,
  fetchCollectionStatus,
  getAssessmentDownloadErrorKey,
  getCollectionErrorKey,
  getCollectionFailureKey,
  isAssessmentCollectionRunning,
  mergeNamespaceCollectionStatuses,
  settleNamespaceCollectionStatuses,
} from './harvesterService'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('collection status contract', () => {
  it.each([
    ['running', 100, null],
    ['completed', 100, null],
    ['failed', 75, { code: 'ANONYMIZATION_FAILED', message: 'not displayed' }],
  ])('reads %s status without treating progress as success', async (state, progress, error) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ state, progress, error }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchCollectionStatus()).resolves.toEqual({ state, progress, error })
    expect(fetchMock).toHaveBeenCalledWith(getApiPath('harvester', '/collect/status/details'), expect.objectContaining({ method: 'GET' }))
  })

  it.each([
    { state: 'failed', progress: 10, error: null },
    { state: 'running', progress: '10', error: null },
    { state: 'unknown', progress: 10, error: null },
    { state: 'completed', progress: 101, error: null },
  ])('rejects invalid status %j', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))
    await expect(fetchCollectionStatus()).rejects.toMatchObject({ key: 'harvester.invalidProgress' })
  })

  it('normalizes per-namespace status from each polling response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      state: 'running',
      progress: 50,
      error: null,
      namespace_statuses: [
        { namespace: 'apps-a', status: 'completed' },
        { namespace: 'apps-b', status: 'collecting' },
        { namespace: 'apps-c', status: 'unavailable' },
      ],
    })))

    await expect(fetchCollectionStatus()).resolves.toEqual({
      state: 'running',
      progress: 50,
      error: null,
      namespaceStatuses: [
        { namespace: 'apps-a', state: 'completed' },
        { namespace: 'apps-b', state: 'running' },
        { namespace: 'apps-c', state: 'unavailable' },
      ],
    })
  })

  it('merges incremental namespace updates without losing terminal failures', () => {
    const pending = { 'apps-a': 'pending' as const, 'apps-b': 'pending' as const }
    const incremental = mergeNamespaceCollectionStatuses(pending, [
      { namespace: 'apps-a', state: 'running' },
      { namespace: 'apps-b', state: 'completed' },
    ])
    const final = mergeNamespaceCollectionStatuses(incremental, [
      { namespace: 'apps-a', state: 'failed' },
      { namespace: 'apps-b', state: 'pending' },
    ])

    expect(final).toEqual({ 'apps-a': 'failed', 'apps-b': 'completed' })
  })

  it('does not present unfinished or previous data as successful when collection fails', () => {
    expect(settleNamespaceCollectionStatuses({
      'apps-a': 'completed',
      'apps-b': 'running',
      'apps-c': 'pending',
    }, 'failed')).toEqual({
      'apps-a': 'failed',
      'apps-b': 'failed',
      'apps-c': 'failed',
    })
  })

  it('marks unfinished namespaces successful only after global completion', () => {
    expect(settleNamespaceCollectionStatuses({
      'apps-a': 'completed',
      'apps-b': 'running',
      'apps-c': 'pending',
      'apps-d': 'failed',
      'apps-e': 'unavailable',
    }, 'completed')).toEqual({
      'apps-a': 'completed',
      'apps-b': 'completed',
      'apps-c': 'completed',
      'apps-d': 'failed',
      'apps-e': 'unavailable',
    })
  })

  it.each(['SETTINGS_UNAVAILABLE', 'SETTINGS_INVALID'])('maps %s without exposing server content', (code) => {
    const error = new ApiRequestError('secret', 503, { detail: { code, message: 'secret' } })
    expect(getCollectionErrorKey(error)).toBe('harvester.settingsUnavailable')
  })

  it('maps asynchronous anonymization failure without exposing server content', () => {
    expect(getCollectionFailureKey('ANONYMIZATION_FAILED')).toBe('harvester.anonymizationFailed')
    expect(getCollectionFailureKey('OTHER')).toBe('harvester.collectionFailed')
  })

  it('recognizes only an active collection conflict', () => {
    expect(isAssessmentCollectionRunning(new ApiRequestError('', 409, {
      detail: { code: 'ASSESSMENT_COLLECTION_RUNNING' },
    }))).toBe(true)
    expect(isAssessmentCollectionRunning(new ApiRequestError('', 409, {
      detail: { code: 'OTHER' },
    }))).toBe(false)
    expect(isAssessmentCollectionRunning(new ApiRequestError('', 500, {
      detail: { code: 'ASSESSMENT_COLLECTION_RUNNING' },
    }))).toBe(false)
  })
})

describe('downloadAssessment', () => {
  it('downloads the assessment ZIP through the harvester proxy', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('zip contents', {
      headers: { 'Content-Type': 'application/zip' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    const archive = await downloadAssessment()

    expect(fetchMock).toHaveBeenCalledWith(getApiPath('harvester', '/assessment/download'), {
      method: 'GET',
      headers: { Accept: 'application/zip' },
    })
    expect(archive.blob.type).toBe('application/zip')
    expect(await archive.blob.text()).toBe('zip contents')
    expect(archive.filename).toBe('assessment.zip')
  })

  it.each([
    ['attachment; filename="cluster assessment.zip"', 'cluster assessment.zip'],
    ['attachment; filename=cluster.zip; size=123', 'cluster.zip'],
    ['attachment; filename="cluster.zip"; size=123', 'cluster.zip'],
    ['attachment', 'assessment.zip'],
  ])('uses Content-Disposition %s for the filename', async (disposition, filename) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('zip contents', {
      headers: { 'Content-Disposition': disposition, 'Content-Type': 'application/octet-stream' },
    })))

    const archive = await downloadAssessment()

    expect(archive.filename).toBe(filename)
    expect(archive.blob.type).toBe('application/zip')
    expect(await archive.blob.text()).toBe('zip contents')
  })

  it.each([
    [404, 'ASSESSMENT_NOT_FOUND', 'Nenhum assessment disponível'],
    [409, 'ASSESSMENT_COLLECTION_RUNNING', 'Coleta em andamento. Aguarde para baixar.'],
    [422, 'ASSESSMENT_EMPTY', 'O assessment não contém arquivos'],
    [500, 'ASSESSMENT_DOWNLOAD_FAILED', 'Não foi possível baixar o assessment. Tente novamente.'],
    [500, 'ASSESSMENT_INVALID_PATH', 'Erro técnico ao baixar o assessment. O incidente foi registrado.'],
  ])('maps HTTP %s / %s to the expected message', async (status, code, message) => {
    const payload = { detail: { code, message: 'Backend error message' } }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status })))
    const error = await downloadAssessment().catch((caught: unknown) => caught)
    const key = getAssessmentDownloadErrorKey(error)

    expect(error).toMatchObject({
      name: 'ApiRequestError',
      statusCode: status,
      payload,
      message: 'Backend error message',
    })
    expect(key).not.toBeNull()
    if (key === null) throw new Error('Missing download error message')
    expect(translate('pt-BR', key)).toBe(message)
  })

  it('rejects malformed error responses rather than treating them as an archive', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not JSON', { status: 500 })))

    await expect(downloadAssessment()).rejects.toMatchObject({
      statusCode: 500,
      payload: 'not JSON',
      message: 'The API returned an invalid response.',
    })
  })

  it('does not map unrelated errors to an assessment-specific message', () => {
    expect(getAssessmentDownloadErrorKey(new Error('network error'))).toBeNull()
  })

  it('notifies the app when authentication has expired', async () => {
    const windowMock = new EventTarget()
    const listener = vi.fn()
    windowMock.addEventListener('kubeoptix-auth-expired', listener)
    vi.stubGlobal('window', windowMock)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })))

    await expect(downloadAssessment()).rejects.toMatchObject({ statusCode: 401 })
    expect(listener).toHaveBeenCalledOnce()
  })

  it('propagates network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(downloadAssessment()).rejects.toThrow('Failed to fetch')
  })
})
