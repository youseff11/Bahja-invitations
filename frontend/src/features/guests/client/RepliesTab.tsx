import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { rsvpLabel } from '../scanner/useScanFlow'
import type { ClientFollowup } from '../types'
import { Icon } from './icons'
import { ListTools, PagedList } from './ListTools'
import { ReplyRow } from './ReplyRow'
import { matches } from './search'
import { readStatus, STATUSES, viewSearch, type StatusFilter } from './tabs'

interface Props {
  data: ClientFollowup
  onPrint: () => void
}

export function RepliesTab({ data: { rsvpRows, stats, hasCompanions }, onPrint }: Props) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const status = readStatus(params)

  if (!rsvpRows.length) return <p className="cf-empty cf-card">{t('guests.client.noReplies')}</p>

  const shown = rsvpRows.filter(
    (row) => (status === 'all' || row.status === status) && matches(search, row.name, row.message),
  )
  const chips: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: t('guests.client.all'), count: stats.rsvpTotal },
    ...STATUSES.filter((id) => stats[id] > 0 || id === status).map((id) => ({
      id,
      label: rsvpLabel(t, id),
      count: stats[id],
    })),
  ]

  return (
    <section className="cf-card">
      <ListTools
        placeholder={t('guests.client.searchReplies')}
        search={search}
        onSearch={setSearch}
        chips={chips}
        active={status}
        onPick={(id) => setParams(viewSearch(params, 'replies', id), { replace: true })}
      />
      <div className="cf-bar">
        <span className="cf-meta" role="status">
          {t('guests.client.repliesCount', { n: shown.length })}
        </span>
        <button type="button" className="btn btn--ghost" onClick={onPrint}>
          <Icon name="print" />
          {t('guests.client.printReplies')}
        </button>
      </div>
      <PagedList rows={shown} empty={t('guests.client.noMatch')}>
        {(row) => <ReplyRow key={row.id} row={row} hasCompanions={hasCompanions} />}
      </PagedList>
    </section>
  )
}
