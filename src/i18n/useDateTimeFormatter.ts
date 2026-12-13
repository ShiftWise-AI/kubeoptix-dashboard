import { useCallback } from 'react'
import { DEFAULT_DATE_TIME_OPTIONS, formatDateTime, getFormattedDateTime, type DateInput } from '../utils/dateTime'
import { useI18n } from './useI18n'

/** Date/time formatters bound to the active UI locale (pt-BR, en-US, it-IT, es-ES). */
export function useDateTimeFormatter() {
  const { locale } = useI18n()

  const format = useCallback(
    (value: DateInput, options: Intl.DateTimeFormatOptions = DEFAULT_DATE_TIME_OPTIONS, fallback?: string) => (
      formatDateTime(value, locale, options, fallback)
    ),
    [locale],
  )

  const getParts = useCallback(
    (value: DateInput, options: Intl.DateTimeFormatOptions = DEFAULT_DATE_TIME_OPTIONS) => (
      getFormattedDateTime(value, locale, options)
    ),
    [locale],
  )

  return { formatDateTime: format, getFormattedDateTime: getParts, locale }
}
