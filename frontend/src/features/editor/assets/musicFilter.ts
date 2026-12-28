import { normalizeText as norm } from '@/features/guests/client/search'

/** ‎days‎: آخر كام يوم (١ = النهارده بس). */
export const PERIODS = { today: 1, week: 7, month: 30 } as const
export type Period = 'all' | keyof typeof PERIODS | 'custom'

export interface MusicFilter {
  query: string
  period: Period
  /** ‎YYYY-MM-DD‎ — لـ‎custom‎ بس، والطرف الفاضي معناه من غير حد */
  from: string
  to: string
}

export const ALL_MUSIC: MusicFilter = { query: '', period: 'all', from: '', to: '' }

/** اليوم بتوقيت جهاز المستخدم بصيغة خانة التاريخ. */
function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function range(filter: MusicFilter, now: Date): [string, string] {
  if (filter.period === 'all') return ['', '']
  if (filter.period === 'custom') {
    const { from, to } = filter
    // التاريخين معكوسين: نفس الفترة، مش قايمة فاضية
    return from && to && from > to ? [to, from] : [from, to]
  }
  return [dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - PERIODS[filter.period] + 1)), '']
}

const hasDates = (filter: MusicFilter) => filter.period !== 'all' && (filter.period !== 'custom' || Boolean(filter.from || filter.to))

export const isFiltering = (filter: MusicFilter) => Boolean(norm(filter.query)) || hasDates(filter)

/** كل كلمات البحث لازم تكون في الاسم أو الملاحظة بأي ترتيب؛ ومع فلتر التاريخ الأحدث بيبقى الأول. */
export function filterMusic<T extends { name: string; note?: string; createdAt?: string }>(items: T[], filter: MusicFilter, now = new Date()): T[] {
  if (!isFiltering(filter)) return items
  const words = norm(filter.query).split(/\s+/).filter(Boolean)
  const [from, to] = range(filter, now)
  const dated = hasDates(filter)
  const rows = items.filter((item) => {
    const text = norm(`${item.name} ${item.note ?? ''}`)
    if (!words.every((word) => text.includes(word))) return false
    if (!dated) return true
    if (!item.createdAt) return false
    const day = dayKey(new Date(item.createdAt))
    return (!from || day >= from) && (!to || day <= to)
  })
  return dated ? rows.sort((a, b) => Date.parse(b.createdAt!) - Date.parse(a.createdAt!)) : rows
}
