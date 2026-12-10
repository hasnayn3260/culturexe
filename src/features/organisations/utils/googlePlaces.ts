import type { AddressFieldValues } from '../../../../shared/addressSuggestions.ts'

export type { AddressFieldValues } from '../../../../shared/addressSuggestions.ts'

export type GoogleAddressComponent = {
  longText?: string
  shortText?: string
  types?: string[]
}

function componentValue(
  components: GoogleAddressComponent[],
  ...types: string[]
): string {
  for (const type of types) {
    const component = components.find((item) => item.types?.includes(type))
    if (component?.longText) return component.longText
  }

  return ''
}

export function addressFieldsFromGooglePlace(
  formattedAddress: string | undefined,
  components: GoogleAddressComponent[] | undefined,
): AddressFieldValues {
  const addressComponents = components || []

  return {
    registeredAddress: formattedAddress?.trim() || '',
    city: componentValue(
      addressComponents,
      'locality',
      'postal_town',
      'administrative_area_level_2',
    ),
    province: componentValue(
      addressComponents,
      'administrative_area_level_1',
      'administrative_area_level_2',
    ),
    postalCode: componentValue(addressComponents, 'postal_code'),
    country: componentValue(addressComponents, 'country'),
  }
}
