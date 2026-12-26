import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { ClientFollowup } from '../types'
import { Icon } from './icons'
import { ListTools, PagedList } from './ListTools'
import { matches } from './search'

type WishRow = ClientFollowup['messageRows'][number]

export function WishCard({ row }: { row: WishRow }) {
  return (
    <li className="cf-wish">
      <p dir="auto">{row.message}</p>
      <div>
        <strong>{row.name}</strong>
        <time>{row.createdAt}</time>
      </div>
    </li>
  )
}

export function WishesTab({ rows, onPrint }: { rows: WishRow[]; onPrint: () => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  if (!rows.length) return <p className="cf-empty cf-card">{t('guests.client.noWishes')}</p>
  const shown = rows.filter((row) => matches(search, row.name, row.message))

  return (
    <section className="cf-card cf-wishes">
      <ListTools placeholder={t('guests.client.searchWishes')} search={search} onSearch={setSearch} />
      <div className="cf-bar">
        <span className="cf-meta" role="status">
          {t('guests.client.wishesCount', { n: shown.length })}
        </span>
        <button type="button" className="btn btn--ghost" onClick={onPrint}>
          <Icon name="download" />
          {t('guests.client.wishesPdf')}
        </button>
      </div>
      <PagedList rows={shown} empty={t('guests.client.noMatch')}>
        {(row) => <WishCard key={row.id} row={row} />}
      </PagedList>
    </section>
  )
}
