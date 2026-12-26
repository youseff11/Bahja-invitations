import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import type { ClientFollowup } from '../types'
import { ClientFollowupPage } from './ClientFollowupPage'

const reply = (id: number, name: string, over: Partial<ClientFollowup['rsvpRows'][number]> = {}) =>
  ({ id, name, status: 'attending', companions: 0, message: '', answers: [], createdAt: '2026/12/25', ...over }) as ClientFollowup['rsvpRows'][number]

const basic: ClientFollowup = {
  invitation: { slug: 'demo', nameOne: 'ديفيد', nameTwo: 'ميرنا', venueToken: 'gate' },
  hasRsvp: true, hasQr: false, passByHost: false, canSendPasses: true, hasGuestbook: false, hasAnswers: false,
  hasCompanions: false, rsvpRows: [], messageRows: [], guestManager: null, video: null, qrRows: [],
  stats: { rsvpTotal: 0, attending: 0, declined: 0, maybe: 0, companions: 0, guests: 0, checkedIn: 0, messages: 0 },
}
const full: ClientFollowup = {
  ...basic,
  hasQr: true, hasGuestbook: true, hasAnswers: true, hasCompanions: true,
  rsvpRows: [
    reply(1, 'أحمد علي', { companions: 2, message: 'ألف مبروك', answers: [{ q: 'منين؟', a: 'القاهرة' }] }),
    reply(2, 'منى حسن', { status: 'declined' }),
  ],
  messageRows: [{ id: 1, name: 'أحمد علي', message: 'ألف مبروك', status: 'attending', createdAt: '2026/12/25' }],
  guestManager: { canSend: true, rows: [{ id: 9, name: 'كريم', token: 'k', sent: false, rsvpStatus: '' }] },
  qrRows: [{ id: 4, name: 'سارة', passCode: 'FRH-ABC234', token: 'tok', entriesUsed: 1, entriesAllowed: 2, sent: false }],
  stats: { rsvpTotal: 2, attending: 1, declined: 1, maybe: 0, companions: 2, guests: 1, checkedIn: 1, messages: 1 },
}

describe('ClientFollowupPage', () => {
  let answer: () => Response
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  beforeAll(() => initI18n('ar'))
  beforeEach(() => {
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('print', vi.fn())
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/client/') ? answer() : json({ darkModeEnabled: true }))))
  })
  afterEach(() => vi.unstubAllGlobals())

  async function open(data: ClientFollowup, search = '') {
    answer = () => json(data)
    return openRaw(search)
  }
  async function openRaw(search = '') {
    const router = createMemoryRouter([{ path: '/i/:slug/responses/:token', element: <ClientFollowupPage /> }], {
      initialEntries: [`/i/demo/responses/code${search}`],
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(document.querySelector('.cf-skeleton')).toBeNull())
    return router
  }
  const tabs = () => within(screen.getByRole('navigation')).getAllByRole('link').slice(1).map((link) => link.textContent)
  const tab = (name: string) => within(screen.getByRole('navigation')).getByRole('link', { name })
  const title = () => screen.getByRole('heading', { level: 1 }).textContent

  it('offers the video only when it is open for the client', async () => {
    await open(basic)
    expect(screen.queryByRole('link', { name: 'تنزيل الفيديو' })).toBeNull()
    cleanup()
    await open({ ...basic, video: { url: '/media/v.mp4', name: 'demo.mp4', size: 1, duration: 40 } })
    expect(screen.getByRole('link', { name: 'تنزيل الفيديو' }).getAttribute('download')).toBe('demo.mp4')
  })

  it('shows only the tabs the invitation has', async () => {
    await open(basic)
    expect(tabs()).toEqual(['الرئيسية', 'الردود', 'المزيد'])
  })

  it('has no bar at all when nothing is enabled', async () => {
    await open({ ...basic, hasRsvp: false })
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.getByText('لسه مفيش حاجة تتابعوها')).toBeInTheDocument()
  })

  it('keeps guests and passes under one tab, with a switch inside', async () => {
    const router = await open(full)
    expect(tabs()).toEqual(['الرئيسية', 'الردود', 'المعازيم', 'التهاني', 'المزيد'])
    fireEvent.click(tab('المعازيم'))
    expect(title()).toBe('معازيمي')
    fireEvent.click(screen.getByRole('link', { name: 'التصاريح' }))
    expect(router.state.location.search).toBe('?tab=passes')
    expect(tab('المعازيم')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('FRH-ABC234')).toBeInTheDocument()
  })

  it('gives passes their own tab when there is no guest manager', async () => {
    await open({ ...full, guestManager: null, passByHost: true })
    fireEvent.click(tab('التصاريح'))
    expect(title()).toBe('تسليم تصاريح الدخول')
    expect(screen.getByRole('button', { name: 'نسخ رابط التصريح' })).toBeInTheDocument()
  })

  it('moves between tabs, keeps the rest of the address, and goes back', async () => {
    const router = await open(full, '?v=2')
    expect(tab('الرئيسية')).toHaveAttribute('aria-current', 'page')
    fireEvent.click(tab('الردود'))
    expect(router.state.location.search).toBe('?v=2&tab=replies')
    expect(title()).toBe('كل الردود')
    await act(() => router.navigate(-1))
    expect(title()).toContain('ديفيد وميرنا')
  })

  it('opens on the tab in the address, and falls back to home when it is off', async () => {
    await open(full, '?tab=wishes')
    expect(title()).toBe('رسائل التهنئة')
    document.body.innerHTML = ''
    await open(basic, '?tab=wishes')
    expect(title()).toContain('ديفيد وميرنا')
  })

  it('opens the replies filtered from the home numbers, and searches them', async () => {
    const router = await open(full)
    fireEvent.click(screen.getByRole('link', { name: /اعتذر/ }))
    expect(screen.queryByText('أحمد علي')).toBeNull()
    expect(screen.getByText('منى حسن')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /الكل/ }))
    expect(router.state.location.search).toBe('?tab=replies')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'احمد' } })
    expect(screen.getByText('أحمد علي')).toBeInTheDocument()
    expect(screen.queryByText('منى حسن')).toBeNull()
  })

  it('counts companions of attending guests only', async () => {
    await open({ ...full, rsvpRows: [...full.rsvpRows, reply(3, 'س', { status: 'declined', companions: 5 })] })
    expect(screen.getByText('فرد بالمرافقين').previousSibling).toHaveTextContent('3')
  })

  it('prints every reply whatever the search is', async () => {
    await open(full, '?tab=replies')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'منى' } })
    fireEvent.click(screen.getByRole('button', { name: 'طباعة الردود' }))
    expect(window.print).toHaveBeenCalled()
    expect(document.title).toBe('كل الردود - ديفيد وميرنا')
    const sheet = document.querySelector<HTMLElement>('.cf-print')!
    expect(within(sheet).getByText('أحمد علي')).toBeInTheDocument()
    expect(within(sheet).getByText('القاهرة')).toBeInTheDocument()
  })

  it('saves the wishes, and has the gate link under more', async () => {
    await open(full, '?tab=more')
    expect(screen.getByRole('textbox', { name: 'رابط بوابة القاعة' })).toHaveValue(`${window.location.origin}/i/demo/venue/gate/?v=1`)
    fireEvent.click(screen.getByRole('button', { name: /تحميل رسائل التهنئة PDF/ }))
    expect(document.querySelector('.cf-print')).toHaveTextContent('ألف مبروك')
  })

  it('keeps a pasted guest list while looking at another tab', async () => {
    await open(full, '?tab=guests')
    fireEvent.click(screen.getByRole('button', { name: 'كشف كامل' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'منى' } })
    fireEvent.click(tab('الردود'))
    fireEvent.click(tab('المعازيم'))
    expect(screen.getByRole('textbox')).toHaveValue('منى')
  })

  it('tells a wrong link from a failed connection, and retries', async () => {
    answer = () => json({ error: { code: 'not_found', message: '' } }, 404)
    await openRaw()
    expect(screen.getByRole('alert')).toHaveTextContent('رابط المتابعة غير صالح')
    document.body.innerHTML = ''
    answer = () => json({}, 500)
    await openRaw()
    answer = () => json(basic)
    fireEvent.click(screen.getByRole('button', { name: 'جرّبوا تاني' }))
    await waitFor(() => expect(screen.getByRole('navigation')).toBeInTheDocument())
  })
})
