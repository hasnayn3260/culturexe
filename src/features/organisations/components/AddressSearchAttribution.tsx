import type { AddressSuggestion } from '../services/placesClient'

export default function AddressSearchAttribution({ provider }: { provider: AddressSuggestion['provider'] }) {
  if (provider === 'google') {
    return <p translate="no" className="whitespace-nowrap px-2 py-1 text-xs text-[#5E5E5E] font-[Roboto,sans-serif]">Google Maps</p>
  }

  return (
    <p className="px-2 py-1 text-xs text-[#526A88]">
      Powered by <a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a>
      {' · © '}
      <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>
    </p>
  )
}
