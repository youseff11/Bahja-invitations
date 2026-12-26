import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { passPath, qrPngUrl, qrSvgUrl } from '../links'
import type { ClientFollowup } from '../types'
import { ListTools, PagedList } from './ListTools'
import { matches } from './search'

export type PassRowData = ClientFollowup['qrRows'][number]

/** سطر تصريح: الرمز والاسم والكود والدخول، والأزرار حسب الشاشة. */
export function PassRow({ slug, row, badge, children }: { slug: string; row: PassRowData; badge?: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <li className="cf-pass">
      <img className="cf-qr" src={qrSvgUrl(slug, row.token)} alt={`QR ${row.name}`} loading="lazy" width={64} height={64} />
      <div className="cf-pass-who">
        <strong>{row.name}</strong>
        <span className="cf-meta">
          <b className="cf-code">{row.passCode}</b>
          <span>
            {t('guests.client.entries')}: {row.entriesUsed} / {row.entriesAllowed}
          </span>
        </span>
        {badge}
      </div>
      {children && <div className="cf-actions">{children}</div>}
    </li>
  )
}

type Filter = 'all' | 'arrived' | 'waiting'

/** الضيوف وتصاريحهم لما الضيف بيستلم تصريحه من الدعوة نفسها (غير كده: ‎PassHandout‎). */
export function PassList({ slug, rows }: { slug: string; rows: PassRowData[] }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  if (!rows.length) return <p className="cf-empty cf-card">{t('guests.client.noGuests')}</p>

  const arrived = rows.filter((row) => row.entriesUsed > 0).length
  const shown = rows.filter(
    (row) =>
      (filter === 'all' || (filter === 'arrived') === row.entriesUsed > 0) && matches(search, row.name, row.passCode),
  )

  return (
    <section className="cf-card">
      <ListTools
        placeholder={t('guests.client.searchPasses')}
        search={search}
        onSearch={setSearch}
        chips={[
          { id: 'all', label: t('guests.client.all'), count: rows.length },
          { id: 'arrived', label: t('guests.client.arrived'), count: arrived },
          { id: 'waiting', label: t('guests.client.waiting'), count: rows.length - arrived },
        ]}
        active={filter}
        onPick={setFilter}
      />
      <PagedList rows={shown} empty={t('guests.client.noMatch')}>
        {(row) => (
          <PassRow key={row.id} slug={slug} row={row}>
            <Link className="btn btn--ghost" to={passPath(slug, row.token)} target="_blank" rel="noopener">
              {t('guests.client.view')}
            </Link>
            <a className="btn btn--ghost" href={qrPngUrl(slug, row.token)}>
              {t('guests.client.download')}
            </a>
          </PassRow>
        )}
      </PagedList>
    </section>
  )
}
