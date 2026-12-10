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
  required?: boolean
  className: string
  onValueChange: (value: string) => void
} & (
  | { mode?: 'organisation'; onAddressSelected: (address: AddressFieldValues) => void }
  | { mode: 'site'; options: string[] }
)

export default function AddressAutocomplete(props: AddressAutocompleteProps) {
  const { id, value, disabled = false, invalid = false, required, className, onValueChange } = props
  const siteSearch = props.mode === 'site'
  const sessionTokenRef = useRef(newPlacesSessionToken())
  const selectionRef = useRef<AbortController | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [typedQuery, setTypedQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [message, setMessage] = useState('')
  const [selection, setSelection] = useState<{ value: string; provider: AddressSuggestion['provider'] }>()
  const savedSites = props.mode === 'site' ? props.options
    .filter((site) => site.toLowerCase().includes(typedQuery.toLowerCase()))
    .slice(0, 5) : []
  const showResults = open && !disabled && !selecting && (savedSites.length > 0 || suggestions.length > 0)

  useEffect(() => () => selectionRef.current?.abort(), [disabled, value])

  useEffect(() => {
    const query = value.trim()
    if (disabled || query.length < 3 || query !== typedQuery) {
      setSuggestions([])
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
          siteSearch ? 'profile-location-autocomplete' : 'autocomplete',
        )
        if (controller.signal.aborted) return
        setSuggestions(results)
      } catch (error) {
        if (controller.signal.aborted) return
        setSuggestions([])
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
  }, [disabled, siteSearch, typedQuery, value])

  function selectSite(site: string, provider?: AddressSuggestion['provider']) {
    inputRef.current?.focus()
    setTypedQuery('')
    setOpen(false)
    setSuggestions([])
    setMessage('')
    setSelection(provider ? { value: site, provider } : undefined)
    sessionTokenRef.current = newPlacesSessionToken()
    onValueChange(site)
  }

  async function selectSuggestion(suggestion: AddressSuggestion) {
    if (props.mode === 'site') {
      selectSite(suggestion.label, suggestion.provider)
      return
    }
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
      props.onAddressSelected(address)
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
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !showResults) return
        event.preventDefault()
        event.stopPropagation()
        inputRef.current?.focus()
        setOpen(false)
      }}
    >
      <Input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(event) => {
          setTypedQuery(event.target.value.trim())
          setOpen(true)
          setSuggestions([])
          setSelection(undefined)
          setMessage('')
          onValueChange(event.target.value)
        }}
        onFocus={() => setOpen(true)}
        aria-invalid={invalid}
        aria-autocomplete="list"
        aria-controls={showResults ? `${id}-suggestions` : undefined}
        aria-expanded={showResults}
        role="combobox"
        className={className}
        placeholder={siteSearch ? 'Enter a site or search for an address' : 'Start typing an address'}
        required={required}
        disabled={disabled || selecting}
      />

      {showResults && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-[#DCE4EE] bg-white p-1 shadow-lg">
          <div id={`${id}-suggestions`} role="listbox" className="max-h-56 overflow-y-auto">
            {savedSites.map((site) => (
              <button
                key={site}
                type="button"
                role="option"
                aria-selected={value === site}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectSite(site)}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-[#0D1F3C] hover:bg-[#F2F8FA] focus:bg-[#F2F8FA] focus:outline-none"
              >
                {site}
              </button>
            ))}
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
          {suggestions[0] && <AddressSearchAttribution provider={suggestions[0].provider} />}
        </div>
      )}

      {siteSearch && selection?.value === value && <AddressSearchAttribution provider={selection.provider} />}
      <p role="status" className="mt-1 text-xs text-[#6E8199]">
        {loading || selecting
          ? 'Loading address results…'
          : siteSearch
            ? ''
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
