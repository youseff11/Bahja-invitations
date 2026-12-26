import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'
import type { TemplateRow } from '../types'
import { ToastProvider } from './Toast'
import { VariantsDialog } from './VariantsDialog'

const row = (id: number, name: string, extra: Partial<TemplateRow> = {}) =>
  ({ id, name, isActive: true, cover: null, variantOf: null, color: '', colorName: '', colorNameEn: '', ...extra }) as TemplateRow

beforeAll(() => {
  initI18n('ar')
})
afterEach(() => vi.unstubAllGlobals())

it('groups templates and sends the main one first', async () => {
  const fetchMock = vi.fn((..._args: unknown[]) =>
    Promise.resolve(
      new Response(JSON.stringify({ id: 2, name: 'Red', count: 2, csrfToken: 'x' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  const onClose = vi.fn()
  const rows = [row(1, 'White'), row(2, 'Red'), row(3, 'Other'), row(4, 'Other blue', { variantOf: 3 })]
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <VariantsDialog template={rows[0]} rows={rows} onClose={onClose} />
      </ToastProvider>
    </QueryClientProvider>,
  )

  const add = screen.getByRole('combobox')
  // المتجمّعين مع قالب تاني مش معروضين للإضافة
  expect(Array.from(add.querySelectorAll('option')).map((o) => o.value)).toEqual(['', '2'])
  fireEvent.change(add, { target: { value: '2' } })
  fireEvent.click(screen.getAllByRole('radio')[1])
  fireEvent.change(screen.getAllByLabelText(/^اسم اللون \(/)[0], { target: { value: 'أحمر' } })
  fireEvent.click(screen.getByRole('button', { name: 'حفظ الألوان' }))

  await waitFor(() => expect(onClose).toHaveBeenCalled())
  const put = fetchMock.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === 'PUT')
  expect(String(put?.[0])).toContain('/dashboard/templates/1/variants/')
  const body = JSON.parse(String((put?.[1] as RequestInit).body)) as { members: { id: number; colorName: string }[] }
  expect(body.members.map((m) => [m.id, m.colorName])).toEqual([[2, 'أحمر'], [1, '']])
})
