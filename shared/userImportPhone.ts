const PHONE_FORMAT_ERROR = 'Enter one international phone number with its country code, or leave the phone field blank.'

export function normalizeUserImportPhone(input: string): { value: string; error: string | null } {
  const phone = input.trim()
  if (!phone) return { value: '', error: null }

  if (!/^\+?[0-9().\p{Zs}-]+$/u.test(phone)) {
    return { value: phone, error: PHONE_FORMAT_ERROR }
  }

  const digits = phone.replace(/[^0-9]/g, '')
  const international = phone.startsWith('+') ? digits : digits.replace(/^00/, '')
  if (international.length > 15) {
    return { value: phone, error: 'Phone number exceeds 15 digits. Enter one confirmed number or leave this field blank.' }
  }
  if (!/^[1-9][0-9]{1,14}$/.test(international)) {
    return { value: phone, error: PHONE_FORMAT_ERROR }
  }
  if (international.startsWith('266') && international.length !== 11) {
    return { value: phone, error: 'Lesotho phone numbers need eight digits after +266. Enter one confirmed number or leave this field blank.' }
  }

  return { value: `+${international}`, error: null }
}
