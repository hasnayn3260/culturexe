import { useEffect, useRef, useState } from 'react'

import { Input } from '@/components/ui/input'

import {
  findAddressSuggestions,
  getAddressPlace,
  newPlacesSessionToken,
  PlacesRequestError,
  type AddressSuggestion,
} from '../services/placesClient'
import {
  addressFieldsFromGooglePlace,
  type AddressFieldValues,
} from '../utils/googlePlaces'
import AddressSearchAttribution from './AddressSearchAttribution'

type AddressAutocompleteProps = {
  id: string
  value: string
  disabled?: boolean
  invalid?: boolean
  className: string
  onValueChange: (value: string) => void
  onAddressSelected: (address: AddressFieldValues) => void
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
  const sessionTokenRef = useRef(newPlacesSessionToken())
  const selectionRef = useRef<AbortController | null>(null)
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [typedQuery, setTypedQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => () => selectionRef.current?.abort(), [disabled, value])

  useEffect(() => {
    const query = value.trim()
    if (disabled || query.length < 3 || query !== typedQuery) {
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
        if (controller.signal.aborted) return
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
  }, [disabled, typedQuery, value])

  async function selectSuggestion(suggestion: AddressSuggestion) {
    selectionRef.current?.abort()
    const controller = new AbortController()
    selectionRef.current = controller
    setSelecting(true)
    setMessage('')
    setOpen(false)
    try {
      let address: AddressFieldValues
      if (suggestion.provider === 'geoapify') {
        address = suggestion.address
      } else {
        const place = await getAddressPlace(suggestion.placeId, sessionTokenRef.current, controller.signal)
        address = addressFieldsFromGooglePlace(place.formattedAddress, place.addressComponents)
      }
      if (controller.signal.aborted) return
      setTypedQuery('')
      onAddressSelected(address)
      setSuggestions([])
      sessionTokenRef.current = newPlacesSessionToken()
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof PlacesRequestError && (error.status === 429 || error.status >= 500)) {
        try {
          const results = await findAddressSuggestions(typedQuery, sessionTokenRef.current, controller.signal, 'fallback-autocomplete')
          if (controller.signal.aborted) return
          setSuggestions(results)
          setOpen(results.length > 0)
          setMessage(results.length ? 'Select your address from the available results.' : 'Enter the address manually.')
          return
        } catch (fallbackError) {
          if (controller.signal.aborted) return
          setMessage(fallbackError instanceof Error ? fallbackError.message : 'Enter the address manually.')
          return
        }
      }
      setMessage(
        error instanceof Error
          ? error.message
          : 'That address could not be loaded. Enter it manually.',
      )
    } finally {
      if (selectionRef.current === controller) {
        selectionRef.current = null
        setSelecting(false)
      }
    }
  }

  return (
    <div className="relative" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <Input
        id={id}
        value={value}
        onChange={(event) => {
          setTypedQuery(event.target.value.trim())
          setOpen(false)
          setSuggestions([])
          onValueChange(event.target.value)
        }}
        onFocus={() => setOpen(suggestions.length > 0)}
        aria-invalid={invalid}
        aria-autocomplete="list"
        aria-controls={`${id}-suggestions`}
        aria-expanded={open}
        role="combobox"
        className={className}
        placeholder="Start typing an address"
        disabled={disabled || selecting}
      />

      {open && suggestions.length > 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-[#DCE4EE] bg-white p-1 shadow-lg">
          <div id={`${id}-suggestions`} role="listbox" className="max-h-56 overflow-y-auto">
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
          <AddressSearchAttribution provider={suggestions[0].provider} />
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
