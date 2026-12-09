export type RegionalOption = { value: string; label: string }

const FALLBACK_TIMEZONES = [
  'Africa/Johannesburg', 'Africa/Maseru', 'Africa/Windhoek', 'Africa/Gaborone',
  'Africa/Harare', 'Africa/Maputo', 'Africa/Lusaka', 'Africa/Nairobi',
  'Africa/Lagos', 'Africa/Accra', 'Africa/Cairo', 'Africa/Casablanca',
  'Europe/London', 'Europe/Paris', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Singapore', 'Australia/Sydney', 'America/New_York', 'America/Los_Angeles',
]

export const TIMEZONE_OPTIONS: RegionalOption[] = (() => {
  try {
    const values = (Intl as typeof Intl & {
      supportedValuesOf?: (key: 'timeZone') => string[]
    }).supportedValuesOf?.('timeZone') || FALLBACK_TIMEZONES
    return values.map((value) => ({ value, label: value.replaceAll('_', ' ') }))
  } catch {
    return FALLBACK_TIMEZONES.map((value) => ({ value, label: value }))
  }
})()

const LOCALES = [
  ['en-ZA', 'English (South Africa)'], ['af-ZA', 'Afrikaans (South Africa)'],
  ['zu-ZA', 'isiZulu (South Africa)'], ['xh-ZA', 'isiXhosa (South Africa)'],
  ['st-ZA', 'Sesotho (South Africa)'], ['tn-ZA', 'Setswana (South Africa)'],
  ['nso-ZA', 'Sepedi (South Africa)'], ['ts-ZA', 'Xitsonga (South Africa)'],
  ['ss-ZA', 'siSwati (South Africa)'], ['ve-ZA', 'Tshivenda (South Africa)'],
  ['nr-ZA', 'isiNdebele (South Africa)'], ['en-LS', 'English (Lesotho)'],
  ['st-LS', 'Sesotho (Lesotho)'], ['en-NA', 'English (Namibia)'],
  ['af-NA', 'Afrikaans (Namibia)'], ['en-BW', 'English (Botswana)'],
  ['tn-BW', 'Setswana (Botswana)'], ['en-ZW', 'English (Zimbabwe)'],
  ['en-ZM', 'English (Zambia)'], ['en-MZ', 'English (Mozambique)'],
  ['pt-MZ', 'Portuguese (Mozambique)'], ['en-KE', 'English (Kenya)'],
  ['sw-KE', 'Kiswahili (Kenya)'], ['en-NG', 'English (Nigeria)'],
  ['en-GH', 'English (Ghana)'], ['en-GB', 'English (United Kingdom)'],
  ['en-US', 'English (United States)'], ['fr-FR', 'French (France)'],
  ['pt-PT', 'Portuguese (Portugal)'], ['ar', 'Arabic'],
] as const

export const LOCALE_OPTIONS: RegionalOption[] = LOCALES.map(([value, label]) => ({ value, label }))

