import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import { rsvpLabel } from '../scanner/useScanFlow'
import type { ClientFollowup } from '../types'
import { Icon, type IconName } from './icons'
import { ReplyRow } from './ReplyRow'
import { expectedPeople, STATUSES, viewSearch, type ClientView } from './tabs'
import { VideoCard } from './VideoCard'
import { WishCard } from './WishesTab'

const RECENT_REPLIES = 4
const RECENT_WISHES = 2

/** ملخص الحضور جوّه الترويسة: الرقم الكبير، والتقسيمة، وكل رقم بيفتح الردود متفلترة. */
export function HomeSummary({ data: { stats, hasCompanions, rsvpRows } }: { data: ClientFollowup }) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const present = STATUSES.filter((status) => stats[status] > 0)

  return (
    <section className="cf-summary" aria-label={t('guests.client.summary')}>
      <Link className="cf-summary-main" to={{ search: viewSearch(params, 'replies', 'attending') }}>
        <strong>{stats.attending}</strong>
        <span>{t('guests.client.attending')}</span>
      </Link>
      <div className="cf-summary-side">
        <Link to={{ search: viewSearch(params, 'replies') }}>
          <strong>{stats.rsvpTotal}</strong>
          <span>{t('guests.client.allReplies')}</span>
        </Link>
        {hasCompanions && (
          <p>
            <strong>{expectedPeople(rsvpRows)}</strong>
            <span>{t('guests.client.people')}</span>
          </p>
        )}
      </div>
      {present.length > 0 && (
        <div className="cf-split">
          <div className="cf-split-bar" aria-hidden="true">
            {present.map((status) => (
              <i key={status} className={`cf-split--${status}`} style={{ flexGrow: stats[status] }} />
            ))}
          </div>
          <ul>
            {present.map((status) => (
              <li key={status}>
                <Link to={{ search: viewSearch(params, 'replies', status) }}>
                  <i className={`cf-split--${status}`} aria-hidden="true" />
                  {rsvpLabel(t, status)} <b>{stats[status]}</b>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Panel({ title, to, linkLabel, children }: { title: string; to?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <section className="cf-card cf-panel">
      <div className="cf-panel-head">
        <h2>{title}</h2>
        {to !== undefined && (
          <Link to={{ search: to }}>
            {linkLabel}
            <Icon name="chevron" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

export function HomeTab({ data, views }: { data: ClientFollowup; views: ClientView[] }) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const { stats, guestManager, qrRows, rsvpRows, messageRows } = data
  const go = (view: ClientView) => viewSearch(params, view)

  if (views.length === 1) {
    return (
      <div className="cf-home">
        {data.video && <VideoCard video={data.video} />}
        <section className="cf-empty cf-card">
          <h2>{t('guests.client.emptyTitle')}</h2>
          <p>{t('guests.client.emptyText')}</p>
        </section>
      </div>
    )
  }

  const tiles: { view: ClientView; icon: IconName; label: string; value: number }[] = []
  if (data.hasQr) {
    tiles.push(
      { view: 'passes', icon: 'passes', label: t('guests.client.guestsQr'), value: stats.guests },
      { view: 'passes', icon: 'door', label: t('guests.client.checkedIn'), value: stats.checkedIn },
    )
  }
  if (data.hasGuestbook) tiles.push({ view: 'wishes', icon: 'wishes', label: t('guests.client.wishes'), value: stats.messages })

  const tasks: { view: ClientView; icon: IconName; title: string; note: string }[] = []
  if (guestManager) {
    const sent = guestManager.rows.filter((row) => row.sent).length
    tasks.push({
      view: 'guests',
      icon: 'guests',
      title: t('guests.client.taskGuests'),
      note: guestManager.rows.length
        ? t('guests.manager.progress', { sent, total: guestManager.rows.length })
        : t('guests.manager.empty'),
    })
  }
  if (data.passByHost) {
    const sent = qrRows.filter((row) => row.sent).length
    tasks.push({
      view: 'passes',
      icon: 'passes',
      title: t('guests.handout.title'),
      note: qrRows.length ? t('guests.handout.progress', { sent, total: qrRows.length }) : t('guests.handout.empty'),
    })
  }
  if (data.hasQr) {
    tasks.push({ view: 'more', icon: 'door', title: t('guests.client.venueTitle'), note: t('guests.client.venueShort') })
  }

  return (
    <div className="cf-home">
      {tiles.length > 0 && (
        <ul className="cf-tiles">
          {tiles.map((tile) => (
            <li key={tile.icon}>
              <Link to={{ search: go(tile.view) }}>
                <Icon name={tile.icon} />
                <strong>{tile.value}</strong>
                <span>{tile.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.hasRsvp && (
        <Panel title={t('guests.client.latestReplies')} to={rsvpRows.length ? go('replies') : undefined} linkLabel={t('guests.client.seeAll')}>
          {rsvpRows.length ? (
            <ul className="cf-list">
              {rsvpRows.slice(0, RECENT_REPLIES).map((row) => (
                <ReplyRow key={row.id} row={row} hasCompanions={data.hasCompanions} brief />
              ))}
            </ul>
          ) : (
            <p className="cf-empty">{t('guests.client.waitingReplies')}</p>
          )}
        </Panel>
      )}
      {tasks.length > 0 && (
        <Panel title={t('guests.client.tasks')}>
          <ul className="cf-links">
            {tasks.map((task) => (
              <li key={task.title}>
                <Link to={{ search: go(task.view) }}>
                  <Icon name={task.icon} />
                  <span>
                    <strong>{task.title}</strong>
                    <small>{task.note}</small>
                  </span>
                  <Icon name="chevron" className="cf-chevron" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {data.video && <VideoCard video={data.video} />}
      {messageRows.length > 0 && (
        <Panel title={t('guests.client.latestWishes')} to={go('wishes')} linkLabel={t('guests.client.seeAll')}>
          <ul className="cf-list cf-list--wishes">
            {messageRows.slice(0, RECENT_WISHES).map((row) => (
              <WishCard key={row.id} row={row} />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
