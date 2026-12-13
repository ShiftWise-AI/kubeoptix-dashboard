import { DEFAULT_LOCALE, type LocaleCode } from '../i18n/types'

export type DateInput = string | number | Date | null | undefined

export const DEFAULT_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

export interface FormattedDateTime {
  /** Human-friendly, locale-aware label (e.g. "Dec 9, 2026, 5:35 PM"). */
  label: string
  /** Full ISO 8601 (UTC) representation, suited for tooltips and `<time dateTime>`. */
  iso: string
  /** Original value received from the API, useful for technical inspection. */
  raw: string
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

// JS Date only understands up to milliseconds; APIs (e.g. Python) may send microseconds.
const EXCESS_FRACTION_PATTERN = /(\.\d{3})\d+/

export function parseDateInput(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  const date = value instanceof Date
    ? new Date(value.getTime())
    : new Date(typeof value === 'string' ? value.trim().replace(EXCESS_FRACTION_PATTERN, '$1') : value)
  return Number.isNaN(date.getTime()) ? null : date
}

function getFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const cacheKey = `${locale}|${JSON.stringify(options)}`
  let formatter = formatterCache.get(cacheKey)
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat(locale, options)
    } catch {
      // Invalid locale tag or unsupported options: fall back to the default locale with default options.
      formatter = new Intl.DateTimeFormat(DEFAULT_LOCALE, DEFAULT_DATE_TIME_OPTIONS)
    }
    formatterCache.set(cacheKey, formatter)
  }
  return formatter
}

/** Returns label/ISO/raw for a date value, or `null` when the value is empty or not a valid date. */
export function getFormattedDateTime(
  value: DateInput,
  locale: LocaleCode | string = DEFAULT_LOCALE,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_TIME_OPTIONS,
): FormattedDateTime | null {
  const date = parseDateInput(value)
  if (!date) {
    return null
  }
  return {
    label: getFormatter(locale, options).format(date),
    iso: date.toISOString(),
    raw: value instanceof Date ? date.toISOString() : String(value),
  }
}

/**
 * Formats a date for display using the active locale. Invalid values fall back to `fallback`
 * (defaults to the original string so no information is lost), empty values return `fallback` or ''.
 */
export function formatDateTime(
  value: DateInput,
  locale: LocaleCode | string = DEFAULT_LOCALE,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_TIME_OPTIONS,
  fallback?: string,
): string {
  const formatted = getFormattedDateTime(value, locale, options)
  if (formatted) {
    return formatted.label
  }
  if (fallback !== undefined) {
    return fallback
  }
  return typeof value === 'string' ? value : ''
}
