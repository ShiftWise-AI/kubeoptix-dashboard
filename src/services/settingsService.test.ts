import { afterEach, describe, expect, it, vi } from 'vitest'
import { SYSTEM_SETTINGS_PATH } from '../config/api'
import { discoverLlmModels, updateSystemSettings } from './settingsService'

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

  describe('provider credentials', () => {
    it('does not send an untouched or masked provider credential', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', language: 'pt-BR' }))
      vi.stubGlobal('fetch', fetchMock)

      await updateSystemSettings({
        language: 'pt-BR',
        llmProvider: 'openai',
        llmApiKey: '********',
        llmApiKeyAction: 'unchanged',
      })

      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(SYSTEM_SETTINGS_PATH, expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ language: 'pt-BR', llmProvider: 'openai' }),
      }))
    })

    it('sends a replaced credential and a cleared credential explicitly', async () => {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(Response.json({ id: 'settings-1', llmApiKeyAction: 'replace' }))
        .mockResolvedValueOnce(Response.json({ id: 'settings-1', llmApiKeyAction: 'clear' }))
      vi.stubGlobal('fetch', fetchMock)

      await updateSystemSettings({
        llmProvider: 'gemini',
        llmApiKey: 'replacement-secret',
        llmApiKeyAction: 'replace',
      })
      await updateSystemSettings({
        llmProvider: 'gemini',
        llmApiKey: '',
        llmApiKeyAction: 'clear',
      })

      expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({
        llmProvider: 'gemini',
        llmApiKey: 'replacement-secret',
        llmApiKeyAction: 'replace',
      }))
      expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
        llmProvider: 'gemini',
        llmApiKeyAction: 'clear',
      })
    })
  })

  describe('provider model discovery', () => {
    it('supports string and object model responses and manual fallback remains separate', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        models: [
          { id: 'gpt-4.1', name: 'GPT 4.1' },
          'gpt-4o-mini',
        ],
      })))

      await expect(discoverLlmModels('openai')).resolves.toEqual([
        { id: 'gpt-4.1', name: 'GPT 4.1', capabilities: undefined, enabled: undefined, status: undefined },
        { id: 'gpt-4o-mini' },
      ])
    })

    it('filters Gemini models without generation support', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        models: [
          { name: 'gemini-usable', supportedGenerationMethods: ['generateContent'] },
          { name: 'gemini-embedding', supportedGenerationMethods: ['embedContent'] },
        ],
      })))

      await expect(discoverLlmModels('gemini', 'secret')).resolves.toMatchObject([
        { id: 'gemini-usable' },
      ])
    })

    it('returns an empty discovery list for a provider without discovery support', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ models: [] })))
      await expect(discoverLlmModels('xai')).resolves.toEqual([])
    })
  })
})
