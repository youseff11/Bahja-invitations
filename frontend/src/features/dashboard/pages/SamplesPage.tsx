import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { copyText } from '@/features/editor/panels/slug'
import { matches } from '@/features/guests/client/search'

import { useSamples, useStarSample } from '../api'
import type { SampleRow } from '../types'
import { useLabels } from '../ui/labels'
import { MAIN_OCCASIONS, occasionsOf } from '../ui/occasions'
import { PageHead, Pill, usePageTitle } from '../ui/page'
import { QueryState } from '../ui/table'
import { TemplatePicker, type TemplateChoice } from '../ui/TemplatePicker'
import { useToast } from '../ui/Toast'
import { useLongPress } from '../ui/useLongPress'

/**
 * «نماذج»: كل الدعوات باسم قالبها وبغلافها هي. ضغطة بتفتح الدعوة، وضغطة مطوّلة (أو زرار النسخ)
 * بتنسخ رابطها عشان يتبعت لعميل طلب عيّنة. النجمة بتحطها في المفضلة، و«المفضلة» بتشتغل مع
 * القالب المختار: مفضلة كل القوالب، أو مفضلة قالب واحد. وفوقهم نوع المناسبة (فرح / خطوبة / كتب كتاب).
 * «آخر الدعوات» بترتّب المختار بتاريخ عمل الدعوة، الأحدث الأول، بدل تجميع القوالب، وبتكتب التاريخ على الكارت.
 * العدد على كل اختيار بيحسب باقي الاختيارات. الدعوة المقفولة مابتتنسخش: رابطها مش هيفتح عنده.
 */
export function SamplesPage() {
  const { t } = useTranslation()
  const samples = useSamples()
  const [query, setQuery] = useState('')
  const [template, setTemplate] = useState<number | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [latest, setLatest] = useState(false)
  const [occasion, setOccasion] = useState<string | null>(null)
  const labels = useLabels()
  usePageTitle(t('dashboard.samples.title'))

  const allRows = useMemo(
    () => (samples.data?.results ?? []).map((row) => ({ ...row, occasions: occasionsOf(row.eventType) })),
    [samples.data],
  )
  const rows = useMemo(
    () => (occasion === null ? allRows : allRows.filter((row) => row.occasions.includes(occasion))),
    [allRows, occasion],
  )
  // التلاتة الأساسيين ظاهرين دايمًا، وأي نوع تاني بيظهر لو فيه دعوة منه
  const occasions = [...new Set([...MAIN_OCCASIONS, ...allRows.flatMap((row) => row.occasions)])]
  const occasionName = (key: string) =>
    (MAIN_OCCASIONS as readonly string[]).includes(key) ? t(`dashboard.samples.occasions.${key}`) : labels.eventType(key)
  const countable = allRows.filter(
    (row) => (template === null || row.templateId === template) && (!favoritesOnly || row.favorite),
  )
  const templates = useMemo(() => {
    const byId = new Map<number, TemplateChoice>()
    for (const row of rows) {
      const entry = byId.get(row.templateId) ?? { id: row.templateId, name: row.templateName, cover: row.templateCover, count: 0 }
      if (!favoritesOnly || row.favorite) entry.count += 1
      byId.set(row.templateId, entry)
    }
    const picked = allRows.find((row) => row.templateId === template)
    if (picked && !byId.has(picked.templateId)) {
      byId.set(picked.templateId, { id: picked.templateId, name: picked.templateName, cover: picked.templateCover, count: 0 })
    }
    // القوالب اللي فيها دعوات من المختار بس، والقالب المختار بيفضل ظاهر حتى لو فاضي
    return [...byId.values()]
      .filter((entry) => entry.count > 0 || entry.id === template)
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [allRows, rows, favoritesOnly, template])
  const inTemplate = rows.filter((row) => template === null || row.templateId === template)
  const favorites = inTemplate.filter((row) => row.favorite)
  const pool = favoritesOnly ? favorites : inTemplate
  const visible = pool.filter((row) => matches(query, row.templateName, row.names, row.eventType, ...row.occasions.map(occasionName)))
  if (latest) visible.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)

  function emptyText() {
    if (allRows.length === 0) return t('dashboard.samples.none')
    if (pool.length > 0 || !favoritesOnly || occasion !== null) return t('dashboard.samples.noMatch')
    const name = templates.find((entry) => entry.id === template)?.name
    return name ? t('dashboard.samples.noFavoritesOf', { name }) : t('dashboard.samples.noFavorites')
  }

  return (
    <>
      <PageHead title={t('dashboard.samples.title')} subtitle={t('dashboard.samples.hint')} />
      <div className="toolbar inv-toolbar sample-toolbar">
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
        <div className="sample-seg" role="group" aria-label={t('dashboard.samples.filterLabel')}>
          <button type="button" aria-pressed={!favoritesOnly} onClick={() => setFavoritesOnly(false)}>
            {t('dashboard.samples.all')} <small>{inTemplate.length}</small>
          </button>
          <button type="button" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(true)}>
            <Star />
            {t('dashboard.samples.favorites')} <small>{favorites.length}</small>
          </button>
        </div>
        <button className="sample-latest" type="button" aria-pressed={latest} title={t('dashboard.samples.latestHint')} onClick={() => setLatest((on) => !on)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8" />
            <path d="M12 7.5V12l3 2" />
          </svg>
          {t('dashboard.samples.latest')}
        </button>
        <TemplatePicker choices={templates} value={template} onChange={setTemplate} />
      </div>
      {allRows.length > 0 && (
        <div className="sample-kinds" role="group" aria-label={t('dashboard.samples.occasion')}>
          <button type="button" aria-pressed={occasion === null} onClick={() => setOccasion(null)}>
            {t('dashboard.samples.allOccasions')} <small>{countable.length}</small>
          </button>
          {occasions.map((key) => (
            <button key={key} type="button" aria-pressed={occasion === key} onClick={() => setOccasion(key)}>
              {occasionName(key)} <small>{countable.filter((row) => row.occasions.includes(key)).length}</small>
            </button>
          ))}
        </div>
      )}

      <QueryState loading={samples.isPending} error={samples.isError} />
      {samples.data && visible.length === 0 && (
        <p className="empty">{emptyText()}</p>
      )}
      {visible.length > 0 && (
        <ul className="sample-grid">
          {visible.map((row) => (
            <SampleCard key={row.id} row={row} showDate={latest} />
          ))}
        </ul>
      )}
    </>
  )
}

function Star() {
  return (
    <svg className="sample-star-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
    </svg>
  )
}

function SampleCard({ row, showDate }: { row: SampleRow; showDate: boolean }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const star = useStarSample()
  const label = { name: row.templateName, names: row.names }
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
          {showDate && (
            <time className="muted sample-date" dateTime={row.createdAt}>
              {new Date(row.createdAt).toLocaleDateString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </time>
          )}
          {!row.isLive && (
            <Pill kind={row.status === 'published' ? 'archived' : row.status}>
              {row.status === 'published' ? t('dashboard.samples.expired') : t(`dashboard.status.${row.status}`)}
            </Pill>
          )}
        </span>
      </a>
      <button
        className={row.favorite ? 'sample-ico sample-star is-on' : 'sample-ico sample-star'}
        type="button"
        aria-pressed={row.favorite}
        aria-label={row.favorite ? t('dashboard.samples.unstar', label) : t('dashboard.samples.star', label)}
        onClick={() => star.mutate({ id: row.id, favorite: !row.favorite }, { onError: toast.fail })}
      >
        <Star />
      </button>
      {row.isLive && (
        <button
          className="sample-ico sample-copy"
          type="button"
          title={t('dashboard.samples.copy')}
          aria-label={t('dashboard.samples.copyOf', label)}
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
