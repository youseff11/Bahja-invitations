import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import { GuestPassPage } from './GuestPassPage'

const pass = {
  invitation: { slug: 'demo', title: '', nameOne: 'ديفيد', nameTwo: 'ميرنا' },
  guest: { name: 'منى', token: 'tok', passCode: 'FRH-ABC234', passStatus: 'active', entriesAllowed: 1, entriesUsed: 0, entriesLeft: 1 },
  place: null,
  qrSvg: '<svg></svg>',
  pngUrl: '/qr.png',
  siteName: 'Bahja',
}

beforeAll(() => initI18n('ar'))
afterEach(() => vi.unstubAllGlobals())

// صفحة الدعوة مش جوّه الـrouter: لو الزرار اتنقّل من غير تحميل صفحة، الضيف بيشوف «الصفحة غير موجودة»
it('opens the invitation with a full page load', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(pass), { headers: { 'Content-Type': 'application/json' } })))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/i/demo/g/tok/pass/']}>
        <Routes>
          <Route path="/i/:slug/g/:token/pass" element={<GuestPassPage />} />
          <Route path="*" element={<p>404</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const link = await screen.findByRole('link', { name: 'فتح الدعوة' })
  expect(link).toHaveAttribute('href', '/i/demo/g/tok/')
  let handled = true
  // نمنع jsdom من التنقّل بعد ما نعرف إن الـrouter ماخدش الضغطة
  document.addEventListener('click', (e) => { handled = e.defaultPrevented; e.preventDefault() }, { once: true })
  fireEvent(link, createEvent.click(link))
  expect(handled).toBe(false)
  expect(screen.queryByText('404')).toBeNull()
})
