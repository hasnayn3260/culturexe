import { useEffect, useState } from 'react'
import { ExternalLink, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SuggestedInput } from '@/components/ui/suggested-input'
import AddressSearchAttribution from '@/features/organisations/components/AddressSearchAttribution'
import {
  findAddressSuggestions,
  newPlacesSessionToken,
  type AddressSuggestion,
} from '@/features/organisations/services/placesClient'

type Props = {
  id: string
  value: string
  options: string[]
  className: string
  onValueChange: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  required?: boolean
}

type SearchResult = {
  query: string
  suggestions?: AddressSuggestion[]
  error?: string
}

function mapUrl(suggestion: AddressSuggestion): string {
  if (suggestion.provider === 'geoapify') {
    const { latitude, longitude } = suggestion
    const params = new URLSearchParams({ mlat: String(latitude), mlon: String(longitude) })
    return `https://www.openstreetmap.org/?${params}#map=17/${latitude}/${longitude}`
  }
  const params = new URLSearchParams({ api: '1', query: suggestion.label, query_place_id: suggestion.placeId })
  return `https://www.google.com/maps/search/?${params}`
}

export default function LocationSiteField({ id, value, options, className, onValueChange, disabled, invalid, required }: Props) {
  const [sessionToken, setSessionToken] = useState('')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<SearchResult>()
  const search = query.trim()
  const open = Boolean(sessionToken)
  const current = result?.query === search ? result : undefined
  const panelId = `${id}-address-search`

  useEffect(() => {
    if (!sessionToken || disabled || search.length < 3) return
    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      try {
        const suggestions = await findAddressSuggestions(search, sessionToken, controller.signal, 'profile-location-autocomplete')
        if (!controller.signal.aborted) setResult({ query: search, suggestions })
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({
            query: search,
            error: error instanceof Error ? error.message : 'Address search is unavailable.',
          })
        }
      }
    }, 400)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [disabled, search, sessionToken])

  function toggleSearch() {
    setQuery('')
    setResult(undefined)
    setSessionToken(open ? '' : newPlacesSessionToken())
  }

  return (
    <div className="space-y-2">
      <SuggestedInput
        id={id}
        value={value}
        options={options}
        onChange={(event) => onValueChange(event.target.value)}
        aria-invalid={invalid}
        className={className}
        placeholder={options.length ? 'Select or enter a site' : 'Enter a site'}
        required={required}
        disabled={disabled}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggleSearch}
        disabled={disabled}
      >
        <Search aria-hidden="true" />
        {open ? 'Close address search' : 'Search addresses'}
      </Button>
      {open && (
        <div id={panelId} className="space-y-2 rounded-lg border border-[#DCE4EE] bg-[#F7F9FC] p-3">
          <Input
            type="search"
            aria-label="Search for a site address"
            placeholder="Find a place or address"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault()
            }}
            disabled={disabled}
          />
          <div role="status" className="text-xs text-[#526A88]">
            {search.length < 3 ? 'Look up an address, then enter your site name above.' :
              current?.error || (!current ? 'Searching…' : !current.suggestions?.length ? 'No places found.' : '')}
          </div>
          {current?.suggestions?.map((suggestion) => (
            <a
              key={suggestion.placeId}
              href={mapUrl(suggestion)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-md bg-white p-2 text-sm text-[#0D1F3C] hover:bg-[#EEF8F7] focus-visible:outline-[#1BBFB0]"
            >
              <span>
                <span className="block font-semibold">{suggestion.mainText}</span>
                {suggestion.secondaryText && <span className="block text-xs text-[#526A88]">{suggestion.secondaryText}</span>}
              </span>
              <ExternalLink aria-label="Opens in a new tab" className="size-4 shrink-0" />
            </a>
          ))}
          {current?.suggestions?.[0] && <AddressSearchAttribution provider={current.suggestions[0].provider} />}
        </div>
      )}
    </div>
  )
}
