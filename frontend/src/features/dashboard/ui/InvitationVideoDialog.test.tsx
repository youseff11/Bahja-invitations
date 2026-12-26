import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import type { InvitationVideoInfo } from '../types'
import { InvitationVideoDialog } from './InvitationVideoDialog'
import { ToastProvider } from './Toast'

const none: InvitationVideoInfo = {
  configured: true, state: 'none', progress: 0, error: '', file: null, outdated: false, clientEnabled: false,
}
const file = { url: '/media/invitation_videos/a.mp4', name: 'one.mp4', size: 14_700_000, duration: 47, madeAt: null }

/** سيرفر صغير: ‎POST‎ بيبدأ الفيديو و‎PATCH‎ بيغيّر سويتش العميل. */
function open(start: InvitationVideoInfo) {
  let info = start
  const calls: [string, unknown][] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      if (method !== 'GET') calls.push([method, body])
      if (method === 'POST') info = { ...info, state: 'queued' }
      if (method === 'PATCH') info = { ...info, clientEnabled: body.clientEnabled }
      return Promise.resolve(new Response(JSON.stringify(info), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <InvitationVideoDialog id={7} title="ليلى وأحمد" onClose={vi.fn()} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return calls
}

beforeAll(() => {
  initI18n('ar')
})
afterEach(() => vi.unstubAllGlobals())

it('requests a video and shows its progress', async () => {
  const calls = open(none)
  // أول رندر في الملف بيبقى أبطأ والجهاز مشغول
  fireEvent.click(await screen.findByRole('button', { name: 'اعمل الفيديو' }, { timeout: 5000 }))
  expect(await screen.findByRole('status')).toBeTruthy()
  expect(calls).toEqual([['POST', undefined]])
  expect(screen.getByRole('button', { name: 'اعمل الفيديو' })).toHaveProperty('disabled', true)
})

it('offers the download and opens it for the client', async () => {
  const calls = open({ ...none, state: 'ready', file, outdated: true })
  const link = await screen.findByRole('link', { name: 'تنزيل الفيديو' })
  expect([link.getAttribute('href'), link.getAttribute('download')]).toEqual([file.url, 'one.mp4'])
  expect(screen.getByText(/اتعدّلت بعد الفيديو/)).toBeTruthy()
  const share = screen.getByRole('switch')
  expect(share.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(share)
  await waitFor(() => expect(share.getAttribute('aria-checked')).toBe('true'))
  expect(calls).toEqual([['PATCH', { clientEnabled: true }]])
})

it('explains a failure and a missing key', async () => {
  open({ ...none, state: 'failed', error: 'capture', configured: false })
  expect((await screen.findByRole('alert')).textContent).toContain('ماكملش')
  expect(screen.getByText(/مفتاح GitHub/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'اعمل الفيديو' })).toHaveProperty('disabled', true)
})
