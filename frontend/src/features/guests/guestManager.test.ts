import { describe, expect, it } from 'vitest'

import { parseGuestList } from './guestManager'

describe('parseGuestList', () => {
  it('reads one name per line, dropping copied numbering and phone numbers', () => {
    const text = 'سارة محمد\n\n2- كريم علي\n٣. منى، ٠١١٢٣٤٥٦٧٨٩\nAli\t+20 101 234 5678\nعائلة 3 أفراد'
    expect(parseGuestList(text).guests.map((g) => g.name)).toEqual([
      'سارة محمد',
      'كريم علي',
      'منى',
      'Ali',
      'عائلة 3 أفراد',
    ])
  })

  it('reports lines without a name', () => {
    expect(parseGuestList('سارة\n01012345678').badLines).toEqual([2])
  })
})
