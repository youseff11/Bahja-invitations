import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import { PassHandout } from './PassHandout'

const row = { id: 4, name: 'منى', passCode: 'FRH-ABC234', token: 'tok', entriesUsed: 0, entriesAllowed: 2, sent: false }

describe('PassHandout', () => {
  const fetchMock = vi.fn<typeof fetch>()
  beforeAll(() => initI18n('ar'))
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'csrftoken=tok123'
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ sent: true }), { headers: { 'Content-Type': 'application/json' } }),
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })
  const show = (rows = [row], canSend = true) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PassHandout slug="demo" token="code" rows={rows} canSend={canSend} />
      </QueryClientProvider>,
    )

  it('copies the pass link and marks it as handed out', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    show()
    fireEvent.click(screen.getByRole('button', { name: 'نسخ رابط التصريح' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/i/demo/g/tok/pass/?v=1`)
    const [url, init] = fetchMock.mock.calls[0]
    expect([url, init?.method, init?.body]).toEqual(['/api/v1/client/demo/code/passes/4/', 'PATCH', '{"sent":true}'])
  })

  it('filters out the passes already handed out', () => {
    show([row, { ...row, id: 5, name: 'علي', sent: true }])
    expect(screen.getByText('اتسلّم 1 من 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /لسه ماستلمش/ }))
    expect(screen.queryByText('علي')).toBeNull()
    expect(screen.getByText('منى')).toBeInTheDocument()
  })

  it('has no sending buttons before the invitation is published', () => {
    show([row], false)
    expect(screen.queryByRole('button', { name: 'نسخ رابط التصريح' })).toBeNull()
  })
})
