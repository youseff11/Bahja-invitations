import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, describe, expect, it } from 'vitest'

import type { SiteInfo } from '@/api/types'
import { initI18n } from '@/i18n'
import { HomeTemplateCard } from './sections/TemplatesSection'
import { TemplatesShowcase } from './sections/TemplatesShowcase'
import type { PublicTemplate } from './types'
import { groupTemplates } from './variants'

const tpl = (id: number, name: string, extra: Partial<PublicTemplate> = {}): PublicTemplate => ({
  id,
  slug: `t${id}`,
  name,
  nameEn: '',
  displayName: name,
  description: '',
  descriptionEn: '',
  displayDescription: '',
  category: 'none',
  categoryLabel: '',
  collection: '',
  cover: `/media/${id}.webp`,
  variantOf: null,
  color: '',
  colorName: '',
  colorNameEn: '',
  ...extra,
})

const red = tpl(1, 'Lace Red', { variantOf: 3, color: '#8b1020', colorName: 'أحمر' })
const dance = tpl(2, 'First Dance')
const lace = tpl(3, 'White Lace', { color: '#f4efe6', colorName: 'أبيض' })

const wrap = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  )

beforeAll(() => {
  initI18n('ar')
})

describe('groupTemplates', () => {
  it('puts colours of one design together at the place of the main template', () => {
    const groups = groupTemplates([red, dance, lace])
    expect(groups.map((g) => g.members.map((m) => m.id))).toEqual([[2], [3, 1]])
  })

  it('keeps the colours together when the main template is hidden', () => {
    const blue = tpl(4, 'Lace Blue', { variantOf: 3 })
    const groups = groupTemplates([red, dance, blue])
    expect(groups.map((g) => [g.main.id, g.members.length])).toEqual([[1, 2], [2, 1]])
  })
})

describe('colour swatches', () => {
  it('switches the cover and preview link of a gallery card', () => {
    wrap(<HomeTemplateCard group={groupTemplates([lace, red])[0]} />)
    const link = () => screen.getByRole('link', { name: 'معاينة التصميم' })
    expect(link()).toHaveAttribute('href', '/templates/t3/preview/')
    fireEvent.click(screen.getByRole('button', { name: 'أحمر' }))
    expect(link()).toHaveAttribute('href', '/templates/t1/preview/')
    expect(screen.getByRole('button', { name: 'أحمر', pressed: true })).toBeInTheDocument()
    expect(document.querySelector('.tpl-cover')?.getAttribute('style')).toContain('/media/1.webp')
  })

  it('shows no swatches for a template without other colours', () => {
    wrap(<HomeTemplateCard group={groupTemplates([dance])[0]} />)
    expect(screen.queryByRole('group', { name: 'الألوان المتاحة' })).toBeNull()
  })

  it('switches the phone, the links and the WhatsApp message in the showcase', () => {
    const site = { whatsapp: { base: 'https://wa.me/20' } } as unknown as SiteInfo
    wrap(<TemplatesShowcase site={site} templates={[lace, red, dance]} chosen={[]} error={null} />)
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('White Lace')

    const colours = screen.getByRole('group', { name: 'الألوان المتاحة' })
    fireEvent.click(within(colours).getByRole('button', { name: 'أحمر' }))
    expect(screen.getByRole('link', { name: 'افتحوه بالحجم الكامل' })).toHaveAttribute('href', '/templates/t1/preview/')
    expect(decodeURIComponent(screen.getByRole('link', { name: 'اطلبوه على واتساب' }).getAttribute('href') ?? '')).toContain(
      'Lace Red (أحمر)',
    )
    // لسه نفس الكارت، والسهم بينقل للتصميم اللي بعده مش للون التاني
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('White Lace')
    fireEvent.click(screen.getByRole('button', { name: 'القالب اللي بعده' }))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('First Dance')
  })
})
