import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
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
  templateCover: '/media/lace.webp',
  cover: '/media/ahmed-aya.webp',
  names: 'أحمد & آية',
  eventType: 'زفاف',
  status: 'published',
  isLive: true,
  favorite: false,
  createdAt: '2026-12-01T10:00:00+02:00',
  url: `/i/demo-${id}/`,
  ...over,
})

const ROWS = [
  row(1),
  row(2, { templateId: 2, templateName: 'First Dance', names: 'مينا & إنجي', favorite: true }),
  row(3, { templateId: 2, templateName: 'First Dance', names: 'ليلى', status: 'draft', isLive: false }),
]

let writeText: ReturnType<typeof vi.fn>
let patchStatus = 200
let rows = ROWS
const patches: unknown[] = []

async function setup() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        patches.push([String(input), JSON.parse(String(init.body))])
        return new Response(patchStatus === 200 ? '{}' : JSON.stringify({ error: { code: 'x', message: 'فشل الحفظ' } }), {
          status: patchStatus,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      const found = String(input).includes('/dashboard/invitations/samples/')
      return new Response(JSON.stringify(found ? { results: rows } : {}), {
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
  await screen.findAllByRole('link', { name: /White Lace/ })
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
  patchStatus = 200
  rows = ROWS
  patches.length = 0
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
    expect(card.querySelector('img')).toHaveAttribute('src', '/media/ahmed-aya.webp')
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

  it('has a copy button and searches by name', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /نسخ رابط White Lace/ }))
    await wait(0)
    expect(writeText).toHaveBeenCalledOnce()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'انجي' } })
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  const picker = () => screen.getByRole('button', { name: /^القالب:/ })
  const pick = (name: RegExp) => {
    fireEvent.click(picker())
    fireEvent.click(screen.getByRole('option', { name }))
  }

  it('picks a template from a list with covers', async () => {
    await setup()
    fireEvent.click(picker())
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['كل القوالب3', 'First Dance2', 'White Lace1'])
    expect(options[1].querySelector('img')).toHaveAttribute('src', '/media/lace.webp')
    expect(options[0]).toHaveFocus()
    fireEvent.click(options[1])
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(picker()).toHaveFocus()
    expect(screen.getAllByRole('link')).toHaveLength(2)
    pick(/كل القوالب/)
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('closes the list on Escape and on an outside press', async () => {
    await setup()
    fireEvent.click(picker())
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.click(picker())
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('shows the favorites of all templates or of one template', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /^المفضلة/ }))
    expect(screen.getAllByRole('link')).toHaveLength(1)
    fireEvent.click(picker())
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['كل القوالب1', 'First Dance1'])
    fireEvent.click(screen.getByRole('option', { name: /First Dance/ }))
    expect(screen.getAllByRole('link')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /^الكل/ }))
    pick(/White Lace/)
    fireEvent.click(screen.getByRole('button', { name: /^المفضلة/ }))
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(/مفيش مفضلة من قالب «White Lace»/)).toBeInTheDocument()
  })

  const kind = (name: RegExp) =>
    within(screen.getByRole('group', { name: 'نوع المناسبة' })).getByRole('button', { name })

  it('filters by occasion, counting «عقد قران» as «كتب كتاب»', async () => {
    rows = [
      row(1),
      row(2, { eventType: 'خطوبة', templateId: 2, templateName: 'First Dance', favorite: true }),
      row(3, { eventType: 'عقد قران' }),
      row(4, { eventType: 'كتب كتاب' }),
      row(5, { eventType: 'عقد قران وزفاف' }),
      row(6, { eventType: 'عيد ميلاد' }),
    ]
    await setup()
    const kinds = within(screen.getByRole('group', { name: 'نوع المناسبة' })).getAllByRole('button')
    expect(kinds.map((b) => b.textContent)).toEqual(['كل المناسبات 6', 'فرح 2', 'خطوبة 1', 'كتب كتاب 3', 'عيد ميلاد 1'])
    fireEvent.click(kind(/كتب كتاب/))
    expect(kind(/كتب كتاب/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/i/demo-3/', '/i/demo-4/', '/i/demo-5/'])
    fireEvent.click(kind(/كل المناسبات/))
    expect(screen.getAllByRole('link')).toHaveLength(6)
  })

  it('combines the occasion with the template and the favorites', async () => {
    rows = [row(1), row(2, { eventType: 'خطوبة', templateId: 2, templateName: 'First Dance', favorite: true })]
    await setup()
    fireEvent.click(kind(/خطوبة/))
    fireEvent.click(picker())
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['كل القوالب1', 'First Dance1'])
    fireEvent.click(screen.getByRole('option', { name: /First Dance/ }))
    fireEvent.click(kind(/فرح/))
    expect(kind(/فرح/)).toHaveTextContent('0')
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('مفيش دعوات مطابقة.')).toBeInTheDocument()
    expect(picker()).toHaveTextContent('First Dance')
    fireEvent.click(kind(/خطوبة/))
    fireEvent.click(screen.getByRole('button', { name: /^المفضلة/ }))
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('lists the latest invitations first, together with the other filters', async () => {
    rows = [
      row(1, { createdAt: '2026-12-05T10:00:00+02:00' }),
      row(2, { templateId: 2, templateName: 'First Dance', createdAt: '2026-12-20T10:00:00+02:00', favorite: true }),
      row(3, { templateId: 2, templateName: 'First Dance', createdAt: '2026-11-02T10:00:00+02:00', favorite: true }),
      row(4, { createdAt: '2026-12-27T10:00:00+02:00', status: 'draft', isLive: false }),
    ]
    await setup()
    const order = () => screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    const latest = screen.getByRole('button', { name: 'آخر الدعوات' })
    expect(document.querySelector('.sample-date')).toBeNull()
    fireEvent.click(latest)
    expect(latest).toHaveAttribute('aria-pressed', 'true')
    expect(order()).toEqual(['/i/demo-4/', '/i/demo-2/', '/i/demo-1/', '/i/demo-3/'])
    expect(document.querySelector('.sample-date')).toHaveTextContent('٢٧ ديسمبر ٢٠٢٦')
    fireEvent.click(screen.getByRole('button', { name: /^المفضلة/ }))
    expect(order()).toEqual(['/i/demo-2/', '/i/demo-3/'])
    fireEvent.click(screen.getByRole('button', { name: /^الكل/ }))
    fireEvent.click(latest)
    expect(order()).toEqual(['/i/demo-1/', '/i/demo-2/', '/i/demo-3/', '/i/demo-4/'])
  })

  it('stars an invitation right away and saves it', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /إضافة White Lace/ }))
    await wait(0)
    expect(screen.getByRole('button', { name: /إزالة White Lace/ })).toHaveAttribute('aria-pressed', 'true')
    expect(patches).toEqual([[expect.stringContaining('/dashboard/invitations/1/'), { favorite: true }]])
    expect(screen.getByRole('button', { name: /^المفضلة/ })).toHaveTextContent('2')
  })

  it('takes the star back when saving fails', async () => {
    patchStatus = 500
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /إضافة White Lace/ }))
    await wait(50)
    expect(screen.getByRole('button', { name: /إضافة White Lace/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
