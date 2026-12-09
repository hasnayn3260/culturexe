import { useEffect, useRef, useState } from 'react'

import { Input } from '@/components/ui/input'

import {
  findAddressSuggestions,
  getAddressPlace,
  type AddressSuggestion,
} from '../services/placesClient'
import {
  addressFieldsFromGooglePlace,
  type AddressFieldValues,
} from '../utils/googlePlaces'

type AddressAutocompleteProps = {
  id: string
  value: string
  disabled?: boolean
  invalid?: boolean
  className: string
  onValueChange: (value: string) => void
  onAddressSelected: (address: AddressFieldValues) => void
}

function newSessionToken(): string {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
}

export default function AddressAutocomplete({
  id,
  value,
  disabled = false,
  invalid = false,
  className,
  onValueChange,
  onAddressSelected,
}: AddressAutocompleteProps) {
  const sessionTokenRef = useRef(newSessionToken())
  const selectedValueRef = useRef('')
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const query = value.trim()
    if (disabled || query.length < 3 || query === selectedValueRef.current) {
      setSuggestions([])
      setOpen(false)
      setLoading(false)
      return
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      setLoading(true)
      setMessage('')
      try {
        const results = await findAddressSuggestions(
          query,
          sessionTokenRef.current,
          controller.signal,
        )
        setSuggestions(results)
        setOpen(results.length > 0)
      } catch (error) {
        if (controller.signal.aborted) return
        setSuggestions([])
        setOpen(false)
        setMessage(
          error instanceof Error
            ? error.message
            : 'Address search is unavailable. Enter the address manually.',
        )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 400)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [disabled, value])

  async function selectSuggestion(suggestion: AddressSuggestion) {
    setSelecting(true)
    setMessage('')
    setOpen(false)
    try {
      const place = await getAddressPlace(
        suggestion.placeId,
        sessionTokenRef.current,
      )
      const address = addressFieldsFromGooglePlace(
        place.formattedAddress,
        place.addressComponents,
      )
      selectedValueRef.current = address.registeredAddress
      onAddressSelected(address)
      setSuggestions([])
      sessionTokenRef.current = newSessionToken()
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'That address could not be loaded. Enter it manually.',
      )
    } finally {
      setSelecting(false)
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        onChange={(event) => {
          selectedValueRef.current = ''
          onValueChange(event.target.value)
        }}
        onFocus={() => setOpen(suggestions.length > 0)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        aria-invalid={invalid}
        aria-autocomplete="list"
        aria-controls={`${id}-suggestions`}
        aria-expanded={open}
        role="combobox"
        className={className}
        placeholder="Start typing an address"
        disabled={disabled || selecting}
      />

      {open && (
        <div
          id={`${id}-suggestions`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-[#DCE4EE] bg-white p-1 shadow-lg"
        >
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.placeId}
              type="button"
              role="option"
              aria-selected="false"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void selectSuggestion(suggestion)}
              className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#F2F8FA] focus:bg-[#F2F8FA] focus:outline-none"
            >
              <span className="block text-sm font-semibold text-[#0D1F3C]">
                {suggestion.mainText}
              </span>
              {suggestion.secondaryText && (
                <span className="block text-xs text-[#6E8199]">
                  {suggestion.secondaryText}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <p className="mt-1 text-xs text-[#6E8199]">
        {loading || selecting
          ? 'Loading address results…'
          : 'Search and select an address to fill the fields below, or enter it manually.'}
      </p>
      {message && (
        <p className="mt-1 text-xs font-medium text-[#B45309]">
          {message}
        </p>
      )}
    </div>
  )
}
