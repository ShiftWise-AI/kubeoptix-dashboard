import { describe, expect, it } from 'vitest'
import { formatDateTime, getFormattedDateTime, parseDateInput } from './dateTime'

const UTC_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }

describe('dateTime helpers', () => {
  it('parses API timestamps with microsecond precision', () => {
    expect(parseDateInput('2026-12-09T17:35:51.526693Z')?.toISOString()).toBe('2026-12-09T17:35:51.526Z')
  })

  it('formats using the requested locale', () => {
    const value = '2026-12-09T17:35:51.526693Z'
    expect(formatDateTime(value, 'en-US', UTC_OPTIONS)).toBe(
      new Intl.DateTimeFormat('en-US', UTC_OPTIONS).format(new Date('2026-12-09T17:35:51.526Z')),
    )
    expect(formatDateTime(value, 'pt-BR', UTC_OPTIONS)).toContain('17:35')
    expect(formatDateTime(value, 'pt-BR', UTC_OPTIONS)).not.toBe(formatDateTime(value, 'en-US', UTC_OPTIONS))
  })

  it('exposes the ISO and raw values for tooltips', () => {
    expect(getFormattedDateTime('2026-12-09T17:35:51.526693Z', 'it-IT', UTC_OPTIONS)).toMatchObject({
      iso: '2026-12-09T17:35:51.526Z',
      raw: '2026-12-09T17:35:51.526693Z',
    })
  })

  it('falls back safely for empty, invalid values and unknown locales', () => {
    expect(formatDateTime(null, 'en-US')).toBe('')
    expect(formatDateTime('', 'en-US', undefined, '—')).toBe('—')
    expect(formatDateTime('not-a-date', 'en-US')).toBe('not-a-date')
    expect(formatDateTime('not-a-date', 'en-US', undefined, 'N/A')).toBe('N/A')
    expect(getFormattedDateTime('not-a-date', 'en-US')).toBeNull()
    expect(formatDateTime('2026-12-09T17:35:00Z', 'not a locale!!', UTC_OPTIONS)).not.toBe('')
  })
})
