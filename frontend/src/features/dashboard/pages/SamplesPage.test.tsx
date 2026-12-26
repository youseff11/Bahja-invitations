import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import type { SampleRow } from '../types'
import { ToastProvider } from '../ui/Toast'
import { LONG_PRESS_MS } from '../ui/useLongPress'
import { SamplesPage } from './SamplesPage'

const row = (id: number, over: Partial<SampleRow> = {}): SampleRow => ({
  id,
  templateId: 1,
  templateName: 'White Lace',
  cover: '/media/lace.webp',
  names: 'أحمد & آية',
  eventType: 'زفاف',
  status: 'published',
  isLive: true,
  url: `/i/demo-${id}/`,
  ...over,
})

const ROWS = [
  row(1),
  row(2, { templateId: 2, templateName: 'First Dance', names: 'مينا & إنجي' }),
  row(3, { templateId: 2, templateName: 'First Dance', names: 'ليلى', status: 'draft', isLive: false }),
]

let writeText: ReturnType<typeof vi.fn>

async function setup() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const found = String(input).includes('/dashboard/invitations/samples/')
      return new Response(JSON.stringify(found ? { results: ROWS } : {}), {
        status: found ? 200 : 404,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ToastProvider>
          <SamplesPage />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('link', { name: /White Lace/ })
  vi.useFakeTimers()
}

const link = (name: RegExp) => screen.getByRole('link', { name })
const down = (el: Element, over = {}) => fireEvent.pointerDown(el, { button: 0, isPrimary: true, clientX: 5, clientY: 5, ...over })
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** بيرجّع ‎true‎ لو الضغطة اتمنعت من فتح الرابط. */
const clickBlocked = (el: Element) => {
  const event = createEvent.click(el)
  fireEvent(el, event)
  return event.defaultPrevented
}

beforeAll(() => {
  initI18n('ar')
})
beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  cleanup()
})

describe('SamplesPage', () => {
  it('shows every invitation under its template name and opens it on a normal tap', async () => {
    await setup()
    const card = link(/White Lace/)
    expect(card).toHaveAttribute('href', '/i/demo-1/')
    expect(card.querySelector('img')).toHaveAttribute('src', '/media/lace.webp')
    down(card)
    await wait(100)
    fireEvent.pointerUp(card)
    expect(clickBlocked(card)).toBe(false)
    await wait(LONG_PRESS_MS)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the full link on a long press without opening it', async () => {
    await setup()
    const card = link(/White Lace/)
    down(card)
    await wait(LONG_PRESS_MS)
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/i/demo-1/`)
    fireEvent.pointerUp(card)
    expect(clickBlocked(card)).toBe(true)
    expect(writeText).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toHaveTextContent('White Lace')
    // الضغطة اللي بعدها عادية تاني
    expect(clickBlocked(card)).toBe(false)
  })

  it('retries when the finger lifts if the browser refused the first copy (iPhone)', async () => {
    writeText.mockRejectedValueOnce(new Error('NotAllowedError'))
    await setup()
    const card = link(/White Lace/)
    down(card)
    await wait(LONG_PRESS_MS)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.pointerUp(card)
    await wait(0)
    expect(writeText).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('treats a moving finger as scrolling', async () => {
    await setup()
    const card = link(/White Lace/)
    down(card)
    fireEvent.pointerMove(card, { clientX: 5, clientY: 40 })
    await wait(LONG_PRESS_MS * 2)
    expect(writeText).not.toHaveBeenCalled()
  })

  it('does not copy a draft: its link would not open for the customer', async () => {
    await setup()
    const card = link(/ليلى/)
    expect(card).toHaveTextContent('مسودة')
    down(card)
    await wait(LONG_PRESS_MS)
    fireEvent.pointerUp(card)
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('مش هيفتح')
  })

  it('has a copy button and filters by template and by name', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /White Lace/ }))
    await wait(0)
    expect(writeText).toHaveBeenCalledOnce()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } })
    expect(screen.getAllByRole('link')).toHaveLength(2)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'انجي' } })
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })
})
