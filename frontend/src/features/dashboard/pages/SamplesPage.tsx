import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { copyText } from '@/features/editor/panels/slug'
import { matches } from '@/features/guests/client/search'

import { useSamples } from '../api'
import type { SampleRow } from '../types'
import { PageHead, Pill, usePageTitle } from '../ui/page'
import { QueryState } from '../ui/table'
import { useToast } from '../ui/Toast'
import { useLongPress } from '../ui/useLongPress'

/**
 * «نماذج»: كل الدعوات باسم قالبها وغلافه. ضغطة بتفتح الدعوة، وضغطة مطوّلة (أو زرار النسخ)
 * بتنسخ رابطها عشان يتبعت لعميل طلب عيّنة. الدعوة المقفولة مابتتنسخش: رابطها مش هيفتح عنده.
 */
export function SamplesPage() {
  const { t } = useTranslation()
  const samples = useSamples()
  const [query, setQuery] = useState('')
  const [template, setTemplate] = useState('')
  usePageTitle(t('dashboard.samples.title'))

  const rows = useMemo(() => samples.data?.results ?? [], [samples.data])
  const templates = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; count: number }>()
    for (const row of rows) {
      const entry = byId.get(row.templateId) ?? { id: row.templateId, name: row.templateName, count: 0 }
      entry.count += 1
      byId.set(row.templateId, entry)
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [rows])
  const visible = rows.filter(
    (row) => (!template || String(row.templateId) === template) && matches(query, row.templateName, row.names, row.eventType),
  )

  return (
    <>
      <PageHead title={t('dashboard.samples.title')} subtitle={t('dashboard.samples.hint')} />
      <div className="toolbar inv-toolbar">
        <label className="inv-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <input
            type="search"
            value={query}
            placeholder={t('dashboard.samples.search')}
            aria-label={t('dashboard.samples.search')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          value={template}
          aria-label={t('dashboard.samples.template')}
          onChange={(event) => setTemplate(event.target.value)}
        >
          <option value="">{t('dashboard.samples.allTemplates')}</option>
          {templates.map(({ id, name, count }) => (
            <option key={id} value={id}>
              {name} ({count})
            </option>
          ))}
        </select>
      </div>

      <QueryState loading={samples.isPending} error={samples.isError} />
      {samples.data && visible.length === 0 && (
        <p className="empty">{rows.length === 0 ? t('dashboard.samples.none') : t('dashboard.samples.noMatch')}</p>
      )}
      {visible.length > 0 && (
        <ul className="sample-grid">
          {visible.map((row) => (
            <SampleCard key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  )
}

function SampleCard({ row }: { row: SampleRow }) {
  const { t } = useTranslation()
  const toast = useToast()
  const url = new URL(row.url, window.location.origin).href

  async function copy(lastTry: boolean): Promise<boolean> {
    if (!row.isLive) {
      toast.warning(t('dashboard.samples.closed', { name: row.templateName }))
      return true
    }
    const ok = await copyText(url)
    if (ok) {
      navigator.vibrate?.(30)
      toast.success(t('dashboard.samples.copied', { name: row.templateName, names: row.names }))
    } else if (lastTry) {
      window.prompt(t('dashboard.invitations.copyPrompt'), url)
    }
    return ok
  }

  const { pressing, handlers } = useLongPress(copy)
  const classes = ['sample-card', pressing && 'is-pressing', !row.isLive && 'is-closed'].filter(Boolean).join(' ')
  return (
    <li className={classes}>
      <a className="sample-link" href={row.url} target="_blank" rel="noopener" {...handlers}>
        <span className="sample-cover">
          {row.cover ? (
            <img src={row.cover} alt="" loading="lazy" decoding="async" draggable={false} />
          ) : (
            <span aria-hidden="true">{Array.from(row.templateName)[0]}</span>
          )}
        </span>
        <span className="sample-body">
          <strong dir="auto">{row.templateName}</strong>
          <span className="muted sample-names" dir="auto">
            {row.names}
          </span>
          {!row.isLive && (
            <Pill kind={row.status === 'published' ? 'archived' : row.status}>
              {row.status === 'published' ? t('dashboard.samples.expired') : t(`dashboard.status.${row.status}`)}
            </Pill>
          )}
        </span>
      </a>
      {row.isLive && (
        <button
          className="sample-copy"
          type="button"
          title={t('dashboard.samples.copy')}
          aria-label={t('dashboard.samples.copyOf', { name: row.templateName, names: row.names })}
          onClick={() => void copy(true)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
            <path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5" />
          </svg>
        </button>
      )}
    </li>
  )
}
