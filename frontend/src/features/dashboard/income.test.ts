import { describe, expect, it } from 'vitest'

import { bestWeek, inRange, incomeWeeks, presetRange, sum, weekStart } from './income'
import type { IncomeEntry } from './types'

const entry = (date: string, amount: number): IncomeEntry => ({
  invitationId: 1,
  title: 'x',
  amount: String(amount),
  date,
  estimated: false,
})
const TODAY = '2026-12-28' // الاثنين

describe('income', () => {
  it('starts weeks on Saturday', () => {
    expect(weekStart('2026-12-26')).toBe('2026-12-26')
    expect(weekStart('2026-12-25')).toBe('2026-12-19')
    expect(weekStart(TODAY)).toBe('2026-12-26')
    expect(weekStart('2027-01-01')).toBe('2026-12-26')
  })

  it('sums a range with both ends included', () => {
    const entries = [entry('2026-12-01', 100), entry('2026-12-10', 200), entry('2026-12-11', 400)]
    expect(sum(inRange(entries, { from: '2026-12-01', to: '2026-12-10' }))).toBe(300)
  })

  it('knows the presets', () => {
    const entries = [entry('2026-11-08', 1)]
    expect(presetRange('thisWeek', TODAY, entries)).toEqual({ from: '2026-12-26', to: TODAY })
    expect(presetRange('lastWeek', TODAY, entries)).toEqual({ from: '2026-12-19', to: '2026-12-25' })
    expect(presetRange('thisMonth', TODAY, entries)).toEqual({ from: '2026-12-01', to: TODAY })
    expect(presetRange('lastMonth', TODAY, entries)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(presetRange('lastMonth', '2027-01-05', entries)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(presetRange('all', TODAY, entries)).toEqual({ from: '2026-11-08', to: TODAY })
  })

  it('fills empty weeks and picks the best one, latest on a tie', () => {
    const weeks = incomeWeeks([entry('2026-12-06', 500), entry('2026-12-11', 100), entry('2026-12-20', 600)], TODAY)
    expect(weeks.map((w) => [w.from, w.total])).toEqual([
      ['2026-12-05', 600],
      ['2026-12-12', 0],
      ['2026-12-19', 600],
      ['2026-12-26', 0],
    ])
    expect(bestWeek(weeks)?.from).toBe('2026-12-19')
    expect(bestWeek(incomeWeeks([], TODAY))).toBeNull()
  })
})
