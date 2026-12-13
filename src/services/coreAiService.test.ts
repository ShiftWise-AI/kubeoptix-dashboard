import { afterEach, describe, expect, it, vi } from 'vitest'
import { CORE_AI_REPORTS_DOWNLOAD_PATH } from '../config/api'
import { fetchReportsZip } from './coreAiService'

afterEach(() => vi.unstubAllGlobals())

describe('reports ZIP download', () => {
  it('fetches the ZIP as binary content from core-ai', async () => {
    const bytes = new Uint8Array([80, 75, 3, 4, 0, 255])
    const fetchMock = vi.fn().mockResolvedValue(new Response(bytes, {
      headers: { 'Content-Type': 'application/zip' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    const blob = await fetchReportsZip()

    expect(fetchMock).toHaveBeenCalledWith(CORE_AI_REPORTS_DOWNLOAD_PATH, {
      method: 'GET',
      headers: { Accept: 'application/zip' },
    })
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
  })

  it.each([
    [409, 'REPORTS_IN_PROGRESS', 'inProgress'],
    [404, 'NO_REPORTS', 'noReports'],
    [409, 'UNKNOWN', 'other'],
    [500, 'REPORTS_IN_PROGRESS', 'other'],
  ])('rejects status %s with code %s as %s', async (status, code, reason) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ detail: { code } }),
      { status },
    )))

    await expect(fetchReportsZip()).rejects.toMatchObject({ statusCode: status, reason })
  })

  it('rejects non-JSON errors without treating them as a ZIP', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })))
    await expect(fetchReportsZip()).rejects.toMatchObject({ reason: 'other', statusCode: 502 })
  })

  it('propagates network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchReportsZip()).rejects.toThrow('Failed to fetch')
  })
})
