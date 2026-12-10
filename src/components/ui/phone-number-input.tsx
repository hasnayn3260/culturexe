import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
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
  const container = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const instance = useRef<ReturnType<typeof intlTelInput> | null>(null)

  useLayoutEffect(() => {
    const parent = container.current
    if (!parent) return

    // The picker moves the input into a wrapper. React only owns the outer container.
    const element = parent.ownerDocument.createElement('input')
    element.id = id
    element.type = 'tel'
    element.inputMode = 'tel'
    element.autocomplete = 'tel'
    element.className = `w-full min-w-0 border outline-none ${className}`
    element.value = initialValue
    parent.appendChild(element)
    const phone = intlTelInput(element, {
      countryOrder: ['ls', 'za'],
      countrySelectorMode: 'DROPDOWN',
      allowedNumberTypes: null,
      allowNumberExtensions: false,
      allowPhonewords: false,
      strictMode: false,
      classNames: { container: 'w-full', countrySelector: 'z-50' },
    })
    input.current = element
    instance.current = phone
    return () => {
      phone.destroy()
      element.remove()
      input.current = null
      instance.current = null
    }
  }, [className, id, initialValue])

  useLayoutEffect(() => {
    const element = input.current
    if (!element) return
    instance.current?.setDisabled(disabled)
    element.setAttribute('aria-invalid', String(invalid))
    if (invalid) element.setAttribute('aria-describedby', `${id}-error`)
    else element.removeAttribute('aria-describedby')
  }, [className, disabled, id, initialValue, invalid])

  useLayoutEffect(() => {
    const element = input.current
    if (!element) return
    element.addEventListener('input', onEdit)
    element.addEventListener('countrychange', onEdit)
    return () => {
      element.removeEventListener('input', onEdit)
      element.removeEventListener('countrychange', onEdit)
    }
  }, [className, id, initialValue, onEdit])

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

  return <div ref={container} />
}
