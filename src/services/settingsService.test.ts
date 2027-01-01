import { afterEach, describe, expect, it, vi } from 'vitest'
import { SYSTEM_SETTINGS_ANTHROPIC_VALIDATE_PATH, SYSTEM_SETTINGS_GEMINI_VALIDATE_PATH, SYSTEM_SETTINGS_LLM_VALIDATE_PATH, SYSTEM_SETTINGS_OPENAI_MODELS_VALIDATE_PATH, SYSTEM_SETTINGS_PATH, SYSTEM_SETTINGS_XAI_VALIDATE_PATH } from '../config/api'
import { createSystemSettings, discoverLlmModels, fetchSystemSettings, getActiveAiProvider, getLlmProviderDisplay, updateSystemSettings, validateLlmConnection, validateOpenAiModels, type SystemSettings, type SystemSettingsInput } from './settingsService'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('changing the system language', () => {
  it('updates only the selected language without sending other settings', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', language: 'es-ES', anonymizeApplicationLogs: false }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateSystemSettings({ language: 'es-ES' })).resolves.toMatchObject({ language: 'es-ES' })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(SYSTEM_SETTINGS_PATH, expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ language: 'es-ES' }),
    }))
  })

  it.each([{ language: 'pt-BR' }, {}])('rejects a response that does not confirm the saved language (%j)', async (payload) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json(payload)))

    await expect(updateSystemSettings({ language: 'es-ES' })).rejects.toMatchObject({
      name: 'ApiRequestError',
      failureKind: 'invalidResponse',
    })
  })

  describe('provider credentials', () => {
    it('does not send an untouched or masked provider credential', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', language: 'pt-BR', anonymizeApplicationLogs: true }))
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
        llmCredentialAction: 'set',
      }))
      expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
        llmProvider: 'gemini',
        llmCredentialAction: 'clear',
      })
    })

    it('does not send an empty model on an unrelated settings update', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1' }))
      vi.stubGlobal('fetch', fetchMock)

      await updateSystemSettings({ llmModel: '', llmProvider: 'openai' })

      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ llmProvider: 'openai' })
    })

    it('sends the selected model when saving settings', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', llmModel: 'gpt-4.1', anonymizeApplicationLogs: true }))
      vi.stubGlobal('fetch', fetchMock)

      await updateSystemSettings({ llmProvider: 'openai', llmModel: 'gpt-4.1' })

      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
        llmProvider: 'openai',
        llmModel: 'gpt-4.1',
      })
    })

    it('sends the selected model when creating settings', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 'settings-1', llmModel: 'gpt-4.1', anonymizeApplicationLogs: true }))
      vi.stubGlobal('fetch', fetchMock)

      await createSystemSettings({
        language: 'pt-BR',
        cursorModel: '',
        llmProvider: 'openai',
        llmModel: 'gpt-4.1',
        llmApiKey: 'test-key',
        llmApiKeyAction: 'replace',
        status: 'active',
        defaultExtractionMethod: 'ml',
        anonymizeApplicationLogs: true,
      })

      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
        llmProvider: 'openai',
        llmModel: 'gpt-4.1',
        llmCredentialAction: 'set',
      })
    })

    describe('application log anonymization settings', () => {
        const input: SystemSettingsInput = {
          language: 'pt-BR',
          cursorModel: '',
          llmModel: '',
          status: 'active',
          defaultExtractionMethod: 'ml',
          anonymizeApplicationLogs: true,
        }

        it.each([true, false])('creates, edits and reloads the API value %s', async (value) => {
          let stored = { ...input, anonymizeApplicationLogs: value }
          const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
            if (init.body && typeof init.body === 'string') {
              stored = { ...stored, ...JSON.parse(init.body) }
            }
            return Response.json(stored)
          })
          vi.stubGlobal('fetch', fetchMock)

          await expect(createSystemSettings({ ...input, anonymizeApplicationLogs: value })).resolves.toMatchObject({ anonymizeApplicationLogs: value })
          await expect(updateSystemSettings({ anonymizeApplicationLogs: !value })).resolves.toMatchObject({ anonymizeApplicationLogs: !value })
          await updateSystemSettings({ language: 'en-US' })
          await expect(fetchSystemSettings()).resolves.toMatchObject({ anonymizeApplicationLogs: !value })
          expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ anonymizeApplicationLogs: value })
          expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({ anonymizeApplicationLogs: !value })
          expect(JSON.parse(fetchMock.mock.calls[2][1].body as string)).toEqual({ language: 'en-US' })
        })

        it.each([{}, { anonymizeApplicationLogs: null }, { anonymizeApplicationLogs: 'false' }])(
          'rejects a missing or invalid saved value: %j', async (payload) => {
            vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json(payload)))
            await expect(fetchSystemSettings()).rejects.toMatchObject({ failureKind: 'invalidResponse' })
            await expect(createSystemSettings(input)).rejects.toMatchObject({ failureKind: 'invalidResponse' })
            await expect(updateSystemSettings({ anonymizeApplicationLogs: false })).rejects.toMatchObject({ failureKind: 'invalidResponse' })
          },
        )

        it('uses the returned value rather than the requested value', async () => {
          vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ anonymizeApplicationLogs: true })))
          await expect(updateSystemSettings({ anonymizeApplicationLogs: false })).resolves.toMatchObject({ anonymizeApplicationLogs: true })
        })
    })
  })

  describe('provider model discovery', () => {
    it('resolves configured and legacy provider displays without exposing credentials', () => {
      expect(getLlmProviderDisplay({ llmProvider: 'openai', llmModel: 'gpt-5.1', llmApiKey: 'secret' } as SystemSettings)).toBe('openai')
      expect(getLlmProviderDisplay({ llmProvider: 'azure_openai', llmModel: 'deployment-name' } as SystemSettings)).toBe('azure_openai')
      expect(getLlmProviderDisplay({ llmProvider: 'legacy', llmModel: 'claude-sonnet-4' } as SystemSettings)).toBe('anthropic')
      expect(getLlmProviderDisplay({ llmProvider: null, llmModel: 'custom-private-model' } as SystemSettings)).toBe('unknown')
    })

    it('requires explicit selection for legacy or unsupported providers', () => {
      const settings = { llmProvider: 'legacy' } as SystemSettings
      expect(getActiveAiProvider(settings)).toBeUndefined()
      expect(getActiveAiProvider({ ...settings, llmProvider: 'azure_openai' })).toBeUndefined()
      expect(getActiveAiProvider({ ...settings, llmProvider: 'openai' })).toBe('openai')
    })

    it('supports string and object model responses', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        models: [
          { id: 'gpt-4.1', name: 'GPT 4.1' },
          'gpt-4o-mini',
        ],
      })))

      await expect(discoverLlmModels('openai')).resolves.toEqual({ models: [
        { id: 'gpt-4.1', name: 'GPT 4.1', capabilities: undefined, enabled: undefined, status: undefined },
        { id: 'gpt-4o-mini' },
      ], inconclusive: 0 })
    })

    it('sends the explicitly selected provider and unsaved credential to discovery', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json(['gpt-4.1']))
      vi.stubGlobal('fetch', fetchMock)

      await discoverLlmModels('openai', 'test-key')

      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
        provider: 'openai',
        credential: 'test-key',
      })
    })

    it('keeps more than 20 returned OpenAI models while excluding explicitly disabled models', async () => {
      const models = Array.from({ length: 30 }, (_, index) => ({ id: `model-${index}`, enabled: true }))
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        models: [...models, { id: 'disabled-model', enabled: false }],
      })))

      const discovered = await discoverLlmModels('openai', 'test-key')
      expect(discovered.models.map((model) => model.id)).toEqual(models.map((model) => model.id))
    })

    it('filters Gemini models without generation support', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        models: [
          { name: 'gemini-usable', supportedGenerationMethods: ['generateContent'] },
          { name: 'gemini-embedding', supportedGenerationMethods: ['embedContent'] },
        ],
      })))

      await expect(discoverLlmModels('gemini', 'secret')).resolves.toMatchObject({ models: [
        { id: 'gemini-usable' },
      ] })
    })

    it.each(['openai', 'gemini', 'anthropic', 'xai'] as const)(
      'hides known specialized models while retaining text and unknown models for %s',
      async (provider) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
          models: [
            'gpt-4o-mini', 'gemini-2.5-pro', 'claude-sonnet-4-5', 'grok-4',
            'future-model', 'ft:gpt-4o-mini:company:audio:123',
            'text-embedding-3-small', 'gemini-embedding-001', 'omni-moderation-latest',
            'gpt-4o-mini-tts', 'whisper-1', 'gpt-4o-transcribe',
            'gpt-4o-audio-preview', 'gpt-realtime', 'dall-e-3',
            'models/gemini-2.5-flash-image', 'imagen-4.0-generate-001', 'sora-2', 'veo-3.0',
            'ft:text-embedding-3-small:company:custom:123',
          ],
        })))

        const models = await discoverLlmModels(provider)
        expect(models.models.map((model) => model.id)).toEqual([
          'gpt-4o-mini', 'gemini-2.5-pro', 'claude-sonnet-4-5', 'grok-4',
          'future-model', 'ft:gpt-4o-mini:company:audio:123',
        ])
      },
    )

    it('returns an empty discovery list for a provider without discovery support', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ models: [] })))
      await expect(discoverLlmModels('xai')).resolves.toEqual({ models: [], inconclusive: 0 })
    })

    it('reports inconclusive checks while keeping confirmed models', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(['gemini-good'], {
        headers: { 'X-LLM-Discovery-Inconclusive': '2' },
      })))
      await expect(discoverLlmModels('gemini')).resolves.toEqual({
        models: [{ id: 'gemini-good' }], inconclusive: 2,
      })
    })

    it('rejects a malformed inconclusive count', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([], {
        headers: { 'X-LLM-Discovery-Inconclusive': 'invalid' },
      })))
      await expect(discoverLlmModels('gemini')).rejects.toMatchObject({ failureKind: 'invalidResponse' })
    })

    it.each([{ models: [null] }, { models: [' '] }, { models: [{}] }, { models: 'invalid' }])(
      'rejects malformed discovery payloads (%j)', async (payload) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))
        await expect(discoverLlmModels('openai')).rejects.toMatchObject({ failureKind: 'invalidResponse' })
      },
    )

    it('rejects malformed generic connection responses', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})))
      await expect(validateLlmConnection('cursor', 'model')).rejects.toMatchObject({ failureKind: 'invalidResponse' })
    })

    it('sends model IDs and the unsaved credential for OpenAI validation', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({
        models: ['model-a'], checked: 2, inconclusive: 1,
      }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateOpenAiModels(['model-a', 'model-b'], 'test-key')).resolves.toEqual({
        models: ['model-a'], checked: 2, inconclusive: 1,
      })
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_OPENAI_MODELS_VALIDATE_PATH,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ models: ['model-a', 'model-b'], credential: 'test-key' }),
        }),
      )
    })

    it('uses the saved credential only when no replacement was provided', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({
        models: ['model-a'], checked: 1, inconclusive: 0,
      }))
      vi.stubGlobal('fetch', fetchMock)

      await validateOpenAiModels(['model-a'])
      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ models: ['model-a'] })

      for (const credential of ['', '  ', '********']) {
        await expect(validateOpenAiModels(['model-a'], credential)).rejects.toThrow()
      }
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it.each([
      { models: ['gpt-5.1'], inconclusive: 0, expected: { valid: true, inconclusive: false } },
      { models: [], inconclusive: 1, expected: { valid: false, inconclusive: true } },
    ])('tests an OpenAI connection without treating inconclusive results as unsupported', async ({ models, inconclusive, expected }) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ models, checked: 1, inconclusive }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('openai', 'gpt-5.1', 'test-key')).resolves.toEqual(expected)
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_OPENAI_MODELS_VALIDATE_PATH,
        expect.objectContaining({ body: JSON.stringify({ models: ['gpt-5.1'], credential: 'test-key' }) }),
      )
    })

    it.each([
      { valid: true, inconclusive: false },
      { valid: false, inconclusive: true },
    ])('tests Gemini using the selected model and credential (%j)', async (result) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json(result))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('gemini', 'gemini-2.5-flash', 'test-key')).resolves.toEqual(result)
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_GEMINI_VALIDATE_PATH,
        expect.objectContaining({ body: JSON.stringify({ model: 'gemini-2.5-flash', credential: 'test-key' }) }),
      )
    })

    it('does not silently replace an invalid Gemini credential with the saved credential', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ valid: true, inconclusive: false }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('gemini', 'gemini-2.5-flash', '********')).rejects.toThrow()
      expect(fetchMock).not.toHaveBeenCalled()
      await validateLlmConnection('gemini', 'gemini-2.5-flash')
      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ model: 'gemini-2.5-flash' })
    })

    it('rejects malformed Gemini validation responses', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ valid: true, inconclusive: true })))
      await expect(validateLlmConnection('gemini', 'gemini-2.5-flash', 'test-key'))
        .rejects.toMatchObject({ failureKind: 'invalidResponse' })
    })

    it.each([
      { valid: true, inconclusive: false },
      { valid: false, inconclusive: true },
    ])('tests Anthropic using the selected model and credential (%j)', async (result) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json(result))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('anthropic', 'claude-test', 'test-key')).resolves.toEqual(result)
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_ANTHROPIC_VALIDATE_PATH,
        expect.objectContaining({ body: JSON.stringify({ model: 'claude-test', credential: 'test-key' }) }),
      )
    })

    it('rejects invalid Anthropic credentials and malformed responses', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ valid: true, inconclusive: true }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('anthropic', 'claude-test', '********')).rejects.toThrow()
      expect(fetchMock).not.toHaveBeenCalled()
      await expect(validateLlmConnection('anthropic', 'claude-test')).rejects.toMatchObject({ failureKind: 'invalidResponse' })
      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ model: 'claude-test' })
    })

    it.each([
      { valid: true, inconclusive: false },
      { valid: false, inconclusive: true },
    ])('tests xAI using the selected model and credential (%j)', async (result) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json(result))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('xai', 'grok-test', 'test-key')).resolves.toEqual(result)
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_XAI_VALIDATE_PATH,
        expect.objectContaining({ body: JSON.stringify({ model: 'grok-test', credential: 'test-key' }) }),
      )
    })

    it('rejects invalid xAI credentials and malformed responses', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ valid: true, inconclusive: true }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('xai', 'grok-test', '********')).rejects.toThrow()
      expect(fetchMock).not.toHaveBeenCalled()
      await expect(validateLlmConnection('xai', 'grok-test')).rejects.toMatchObject({ failureKind: 'invalidResponse' })
      expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ model: 'grok-test' })
    })

    it('uses the existing connection endpoint for other providers', async () => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ valid: true }))
      vi.stubGlobal('fetch', fetchMock)

      await expect(validateLlmConnection('cursor', 'test-model', 'test-key')).resolves.toMatchObject({ valid: true })
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        SYSTEM_SETTINGS_LLM_VALIDATE_PATH,
        expect.objectContaining({ body: JSON.stringify({ provider: 'cursor', model: 'test-model', credential: 'test-key' }) }),
      )
    })

    it.each([
      new Response('<html>Not found</html>', { status: 404 }),
      Response.json({ error: 'Not found' }, { status: 404 }),
    ])('reports an unavailable validation endpoint for HTTP 404', async (response) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))

      await expect(validateOpenAiModels(['model-a'], 'test-key')).rejects.toMatchObject({
        name: 'LocalizedError',
        key: 'settings.openAiValidationUnavailable',
      })
    })

    it.each([
      { models: ['other-model'], checked: 1, inconclusive: 0 },
      { models: [], checked: 1, inconclusive: 0 },
      { models: ['model-a', 'model-a'], checked: 1, inconclusive: 0 },
    ])('rejects invalid model validation results (%j)', async (result) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(result)))

      await expect(validateOpenAiModels(['model-a'])).rejects.toMatchObject({
        failureKind: 'invalidResponse',
      })
    })
  })
})
