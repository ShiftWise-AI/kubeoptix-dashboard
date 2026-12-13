import { afterEach, describe, expect, it, vi } from 'vitest'
import { getApiPath } from '../config/api'
import { translate } from '../i18n/translate'
import { downloadAssessment, getAssessmentDownloadErrorKey } from './harvesterService'

afterEach(() => {
  vi.unstubAllGlobals()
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
