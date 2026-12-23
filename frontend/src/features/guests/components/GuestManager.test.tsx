import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import type { ClientGuestRow } from '../types'
import { GuestManager } from './GuestManager'

const guest = (over: Partial<ClientGuestRow> = {}): ClientGuestRow => ({
  id: 7,
  name: 'سارة & كريم',
  phone: '01012345678',
  plusOnesAllowed: 0,
  token: 'tok',
  sent: false,
  rsvpStatus: '',
  ...over,
})

describe('GuestManager', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeAll(() => initI18n('ar'))
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'csrftoken=tok123'
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ created: 2, skipped: 0 }), { headers: { 'Content-Type': 'application/json' } }),
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  function show(rows: ClientGuestRow[], canSend = true) {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GuestManager slug="demo" token="code" names="ليلى وأحمد" manager={{ canSend, rows }} />
      </QueryClientProvider>,
    )
  }
  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1)!
    return { url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined }
  }

  it('opens the guest chat with their own link and marks them as sent', async () => {
    show([guest()])
    const send = screen.getByRole('link', { name: 'ابعت واتساب' })
    const url = new URL(send.getAttribute('href')!)
    expect(url.pathname).toBe('/201012345678')
    expect(url.searchParams.get('text')).toContain('سارة & كريم')
    expect(url.searchParams.get('text')).toContain('/i/demo/g/tok/')
    fireEvent.click(send)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(lastCall()).toEqual({ url: '/api/v1/client/demo/code/guests/7/', method: 'PATCH', body: { sent: true } })
  })

  it('hides sending until the invitation is published', () => {
    show([guest()], false)
    expect(screen.queryByRole('link', { name: 'ابعت واتساب' })).toBeNull()
    expect(screen.getByRole('button', { name: 'تعديل' })).toBeInTheDocument()
  })

  it('adds a pasted list, and refuses it when a line has no name', async () => {
    show([])
    fireEvent.click(screen.getByRole('button', { name: 'كشف كامل' }))
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'منى\n01012345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'إضافة الكشف' }))
    expect(screen.getByRole('alert')).toHaveTextContent('2')
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'منى\nعلي، 01012345678، 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'إضافة الكشف' }))
    expect(await screen.findByText('اتضاف 2.')).toBeInTheDocument()
    expect(lastCall().body.guests).toHaveLength(2)
  })

  it('asks before deleting', async () => {
    show([guest()])
    fireEvent.click(screen.getByRole('button', { name: 'مسح' }))
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'امسح' }))
    await waitFor(() => expect(lastCall().method).toBe('DELETE'))
  })
})
