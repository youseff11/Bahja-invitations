import { describe, expect, it } from 'vitest'

import { namedPath, passPath, personalPath, qrPngUrl, venuePath, venueSharePath, whatsappGuestUrl } from './links'

describe('guest links', () => {
  it('keeps the shared paths on the original /i/… routes (the ones QR codes encode)', () => {
    expect(personalPath('demo', 'tok')).toBe('/i/demo/g/tok/')
    expect(venuePath('demo', 'v')).toBe('/i/demo/venue/v/')
    expect(venueSharePath('demo', 'v')).toBe('/i/demo/venue/v/?v=1')
    expect(passPath('demo', 'tok')).toBe('/i/demo/g/tok/pass/')
    expect(qrPngUrl('demo', 'tok')).toBe('/i/demo/g/tok/qr.png')
  })

  it('shows the guest name in the link and falls back when it has no letters', () => {
    expect(namedPath('demo', 'Yousef Osama', 'tok')).toBe('/i/demo/to/Yousef-Osama/tok/')
    expect(namedPath('demo', ' د/ يوسف & هدى? ', 'tok')).toBe('/i/demo/to/د-يوسف-هدى/tok/')
    expect(namedPath('demo', '🤍', 'tok')).toBe('/i/demo/g/tok/')
  })

  it('builds the WhatsApp share link with an encoded name and the raw url', () => {
    expect(whatsappGuestUrl('منى فؤاد', 'http://x.test/i/a/g/b/')).toBe(
      `https://wa.me/?text=${encodeURIComponent('منى فؤاد')}%2C%20http://x.test/i/a/g/b/`,
    )
  })
})
