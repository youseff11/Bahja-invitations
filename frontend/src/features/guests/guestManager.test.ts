import { describe, expect, it } from 'vitest'

import { parseGuestList, whatsappInviteUrl, whatsappNumber } from './guestManager'

describe('whatsappNumber', () => {
  it.each([
    ['01012345678', '201012345678'],
    ['٠١٠ ١٢٣٤ ٥٦٧٨', '201012345678'],
    ['1012345678', '201012345678'],
    ['+20 101 234 5678', '201012345678'],
    ['00966501234567', '966501234567'],
    ['201012345678', '201012345678'],
    ['0501234567', ''],
    ['123', ''],
    ['', ''],
  ])('%s → %s', (input, expected) => expect(whatsappNumber(input)).toBe(expected))

  it('opens the contact picker when there is no usable number', () => {
    expect(whatsappInviteUrl('', 'أهلاً')).toBe(`https://wa.me/?text=${encodeURIComponent('أهلاً')}`)
  })
})

describe('parseGuestList', () => {
  it('reads names with optional phone and companions in the usual layouts', () => {
    expect(parseGuestList('سارة محمد\n\nكريم علي 01012345678\n3- منى، ٠١١٢٣٤٥٦٧٨٩، ٢\nAli\t+20 101 234 5678\t1').guests).toEqual([
      { name: 'سارة محمد', phone: '', plusOnesAllowed: 0 },
      { name: 'كريم علي', phone: '01012345678', plusOnesAllowed: 0 },
      { name: 'منى', phone: '01123456789', plusOnesAllowed: 2 },
      { name: 'Ali', phone: '+20 101 234 5678', plusOnesAllowed: 1 },
    ])
  })

  it('reports lines without a name', () => {
    expect(parseGuestList('سارة\n01012345678').badLines).toEqual([2])
  })
})
