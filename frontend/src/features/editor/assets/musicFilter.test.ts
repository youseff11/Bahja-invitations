import { describe, expect, it } from 'vitest'

import { ALL_MUSIC, filterMusic, type MusicFilter } from './musicFilter'

const NOW = new Date(2026, 11, 28, 15)
const on = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).toISOString()
const songs = [
  { name: 'Ehsasy Maak - Ramy Sabry إحساسي معاك', createdAt: on(12, 1) },
  { name: 'زفة', note: 'اترفعت من دعوة «أحمد»', createdAt: on(12, 22, 0) },
  { name: 'Makany El Sah', createdAt: on(12, 28, 1) },
  { name: 'من غير تاريخ' },
]
const names = (change: Partial<MusicFilter>) => filterMusic(songs, { ...ALL_MUSIC, ...change }, NOW).map((s) => s.name.split(' ')[0])

describe('filterMusic', () => {
  it('returns the list untouched when nothing is filtered', () => {
    expect(filterMusic(songs, { ...ALL_MUSIC, query: '  ' })).toBe(songs)
    expect(filterMusic(songs, { ...ALL_MUSIC, period: 'custom' })).toBe(songs)
  })
  it('matches every word in any order, ignoring case and hamza, and looks in the note', () => {
    expect(names({ query: 'sabry ramy' })).toEqual(['Ehsasy'])
    expect(names({ query: 'احساسي' })).toEqual(['Ehsasy'])
    expect(names({ query: 'احمد' })).toEqual(['زفة'])
    expect(names({ query: 'ramy makany' })).toEqual([])
  })
  it('filters by calendar days in local time, newest first', () => {
    expect(names({ period: 'today' })).toEqual(['Makany'])
    expect(names({ period: 'week' })).toEqual(['Makany', 'زفة'])
    expect(names({ period: 'month' })).toEqual(['Makany', 'زفة', 'Ehsasy'])
  })
  it('takes an inclusive, open-ended or reversed date range', () => {
    expect(names({ period: 'custom', from: '2026-12-01', to: '2026-12-22' })).toEqual(['زفة', 'Ehsasy'])
    expect(names({ period: 'custom', from: '2026-12-22', to: '2026-12-01' })).toEqual(['زفة', 'Ehsasy'])
    expect(names({ period: 'custom', from: '2026-12-22' })).toEqual(['Makany', 'زفة'])
  })
})
