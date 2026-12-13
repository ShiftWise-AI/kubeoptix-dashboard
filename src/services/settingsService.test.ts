import { afterEach, describe, expect, it, vi } from 'vitest'
import { SYSTEM_SETTINGS_PATH } from '../config/api'
import { updateSystemSettings } from './settingsService'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('changing the system language', () => {
  it('updates only the selected language without sending other settings', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', language: 'es-ES' }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateSystemSettings({ language: 'es-ES' })).resolves.toMatchObject({ language: 'es-ES' })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(SYSTEM_SETTINGS_PATH, expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ language: 'es-ES' }),
    }))
  })

  it.each([{ language: 'pt-BR' }, {}])('rejects a response that does not confirm the saved language (%j)', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))

    await expect(updateSystemSettings({ language: 'es-ES' })).rejects.toMatchObject({
      name: 'ApiRequestError',
      failureKind: 'invalidResponse',
    })
  })
})
