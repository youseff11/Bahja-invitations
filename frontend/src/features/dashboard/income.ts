/** حساب الدخل من مبالغ مؤرّخة: مجموع أي فترة، والأسابيع (السبت → الجمعة).
 *  التواريخ نصوص ‎YYYY-MM-DD‎ بتوقيت القاهرة من السيرفر، فالمقارنة بينها نصّية ومفيش مناطق زمنية. */
import type { IncomeEntry } from './types'

const DAY = 86_400_000

export interface Range {
  from: string
  to: string
}

export interface IncomeWeek extends Range {
  total: number
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
}

/** السبت اللي بيبدأ بيه أسبوع اليوم ده */
export function weekStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay() // الأحد = 0 … السبت = 6
  return addDays(date, -((day + 1) % 7))
}

export const PRESETS = ['thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'all'] as const
export type Preset = (typeof PRESETS)[number]

export function presetRange(preset: Preset, today: string, entries: IncomeEntry[]): Range {
  const monthStart = `${today.slice(0, 7)}-01`
  switch (preset) {
    case 'thisWeek':
      return { from: weekStart(today), to: today }
    case 'lastWeek': {
      const from = addDays(weekStart(today), -7)
      return { from, to: addDays(from, 6) }
    }
    case 'thisMonth':
      return { from: monthStart, to: today }
    case 'lastMonth': {
      const to = addDays(monthStart, -1)
      return { from: `${to.slice(0, 7)}-01`, to }
    }
    case 'all':
      return { from: entries.reduce((min, e) => (e.date < min ? e.date : min), today), to: today }
  }
}

export function inRange(entries: IncomeEntry[], { from, to }: Range) {
  return entries.filter((e) => e.date >= from && e.date <= to)
}

export function sum(entries: IncomeEntry[]) {
  return entries.reduce((total, e) => total + Number(e.amount), 0)
}

/** كل الأسابيع من أول دفعة لحد النهارده (الأسبوع الفاضي بصفر). */
export function incomeWeeks(entries: IncomeEntry[], today: string): IncomeWeek[] {
  if (!entries.length) return []
  const totals = new Map<string, number>()
  for (const e of entries) {
    const start = weekStart(e.date)
    totals.set(start, (totals.get(start) ?? 0) + Number(e.amount))
  }
  const weeks: IncomeWeek[] = []
  const first = [...totals.keys()].reduce((a, b) => (a < b ? a : b))
  for (let from = first; from <= weekStart(today); from = addDays(from, 7)) {
    weeks.push({ from, to: addDays(from, 6), total: totals.get(from) ?? 0 })
  }
  return weeks
}

/** أكسب أسبوع — ولو اتنين متساويين، الأحدث. */
export function bestWeek(weeks: IncomeWeek[]) {
  return weeks.reduce<IncomeWeek | null>((best, w) => (w.total > 0 && w.total >= (best?.total ?? 0) ? w : best), null)
}
