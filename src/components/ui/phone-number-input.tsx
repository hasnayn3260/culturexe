import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import intlTelInput from 'intl-tel-input/intlTelInputWithUtils'
import 'intl-tel-input/styles'
import { normalizeUserImportPhone } from '../../../shared/userImportPhone'

export type PhoneNumberInputHandle = {
  read: () => { value: string; error: string | null }
}

type Props = {
  ref: Ref<PhoneNumberInputHandle>
  id: string
  initialValue: string
  className: string
  invalid: boolean
  disabled?: boolean
  onEdit: () => void
}

export function PhoneNumberInput({ ref, id, initialValue, className, invalid, disabled = false, onEdit }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const instance = useRef<ReturnType<typeof intlTelInput> | null>(null)

  useEffect(() => {
    const element = input.current
    if (!element) return

    element.value = initialValue
    const phone = intlTelInput(element, {
      countryOrder: ['ls', 'za'],
      countrySelectorMode: 'DROPDOWN',
      allowedNumberTypes: null,
      allowNumberExtensions: false,
      allowPhonewords: false,
      strictMode: false,
      classNames: { container: 'w-full', countrySelector: 'z-50' },
    })
    instance.current = phone
    return () => {
      phone.destroy()
      instance.current = null
    }
  }, [initialValue])

  useEffect(() => {
    instance.current?.setDisabled(disabled)
  }, [disabled, initialValue])

  useEffect(() => {
    const element = input.current
    element?.addEventListener('countrychange', onEdit)
    return () => element?.removeEventListener('countrychange', onEdit)
  }, [onEdit])

  useImperativeHandle(ref, () => ({
    read() {
      const raw = input.current?.value.trim() || ''
      const phone = instance.current
      if (!raw) return { value: '', error: null }
      if (!phone?.getSelectedCountry() && !raw.startsWith('+')) {
        return { value: raw, error: 'Select a country calling code.' }
      }
      if (!phone?.isValidNumber() || !/^\+?[\d().\p{Zs}-]+$/u.test(raw)) {
        return { value: raw, error: 'Enter one valid phone number for the selected country, or leave it blank.' }
      }
      return normalizeUserImportPhone(phone.getNumber())
    },
  }), [])

  return (
    <input
      ref={input}
      id={id}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      aria-invalid={invalid}
      aria-describedby={invalid ? `${id}-error` : undefined}
      className={`w-full min-w-0 border outline-none ${className}`}
      onChange={onEdit}
    />
  )
}
