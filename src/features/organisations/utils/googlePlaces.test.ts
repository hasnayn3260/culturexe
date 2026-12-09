import assert from 'node:assert/strict'
import test from 'node:test'

import { addressFieldsFromGooglePlace } from './googlePlaces.ts'

test('maps Google address components onto the organisation address fields', () => {
  assert.deepEqual(
    addressFieldsFromGooglePlace('3rd Floor Tower Building, Maseru, Lesotho', [
      { longText: 'Maseru', types: ['locality'] },
      { longText: 'Maseru District', types: ['administrative_area_level_1'] },
      { longText: '100', types: ['postal_code'] },
      { longText: 'Lesotho', shortText: 'LS', types: ['country'] },
    ]),
    {
      registeredAddress: '3rd Floor Tower Building, Maseru, Lesotho',
      city: 'Maseru',
      province: 'Maseru District',
      postalCode: '100',
      country: 'Lesotho',
    },
  )
})

test('falls back to the second-level administrative area when locality is absent', () => {
  const result = addressFieldsFromGooglePlace('Remote address', [
    { longText: 'Mokhotlong District', types: ['administrative_area_level_2'] },
  ])

  assert.equal(result.city, 'Mokhotlong District')
  assert.equal(result.province, 'Mokhotlong District')
})
