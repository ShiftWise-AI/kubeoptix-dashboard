import { describe, expect, it } from 'vitest'
import { translate } from '../i18n/translate'
import type { TranslationKey, TranslationParams } from '../i18n/types'
import { ApiRequestError } from '../services/httpClient'
import { formatUiMessage, LocalizedError, toUiMessage } from './uiMessage'

const tFor = (locale: 'pt-BR' | 'en-US' | 'es-ES' | 'it-IT') =>
  (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params)

describe('uiMessage', () => {
  it('translates generic API failures in the active locale at render time', () => {
    const message = toUiMessage(
      new ApiRequestError('Request failed with status 502', 502, null, 'status'),
      'common.unknownRequestError',
    )

    expect(formatUiMessage(message, tFor('en-US'))).toBe('Request failed with status 502.')
    expect(formatUiMessage(message, tFor('it-IT'))).toBe('La richiesta non è riuscita con stato 502.')
  })

  it('maps timeout, network and invalid response failures to translation keys', () => {
    expect(toUiMessage(new ApiRequestError('x', 408, null, 'timeout'), 'common.unknownRequestError'))
      .toEqual({ key: 'common.requestTimedOut' })
    expect(toUiMessage(new ApiRequestError('Failed to fetch', 0, null, 'network'), 'common.unknownRequestError'))
      .toEqual({ key: 'common.apiUnreachable' })
    expect(toUiMessage(new ApiRequestError('x', 200, 'oops', 'invalidResponse'), 'common.unknownRequestError'))
      .toEqual({ key: 'common.invalidApiResponse' })
  })

  it('keeps messages provided by the API and resolves client-side localized errors', () => {
    expect(toUiMessage(new ApiRequestError('kubeconfig missing', 500, {}), 'common.unknownRequestError'))
      .toEqual({ text: 'kubeconfig missing' })
    expect(formatUiMessage(
      toUiMessage(new LocalizedError('harvester.noNamespacesReturned'), 'harvester.couldNotLoadNamespaces'),
      tFor('it-IT'),
    )).toBe(translate('it-IT', 'harvester.noNamespacesReturned'))
  })

  it('maps stable versioning failures to the active locale', () => {
    const message = toUiMessage(
      new ApiRequestError('conflict', 409, { code: 'VERSION_CONFLICT' }),
      'reports.couldNotPublishVersion',
    )

    for (const locale of ['pt-BR', 'en-US', 'es-ES', 'it-IT'] as const) {
      expect(formatUiMessage(message, tFor(locale))).toBe(
        translate(locale, 'reports.versionConflict'),
      )
    }
  })

  it('falls back to the provided key for unknown errors', () => {
    expect(toUiMessage('boom', 'harvester.couldNotLoadNamespaces')).toEqual({ key: 'harvester.couldNotLoadNamespaces' })
    expect(formatUiMessage(null, tFor('en-US'))).toBeNull()
  })
})
