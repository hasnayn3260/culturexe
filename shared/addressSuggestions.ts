export type AddressFieldValues = {
  registeredAddress: string
  city: string
  province: string
  postalCode: string
  country: string
}

type PlaceLabel = {
  placeId: string
  label: string
  mainText: string
  secondaryText: string
}

export type AddressSuggestion = PlaceLabel & (
  | { provider: 'google' }
  | {
      provider: 'geoapify'
      address: AddressFieldValues
      latitude: number
      longitude: number
    }
)
