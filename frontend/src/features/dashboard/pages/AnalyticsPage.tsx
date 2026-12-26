import { useTranslation } from 'react-i18next'

import { useAnalytics } from '../api'
import type { AnalyticsResponse } from '../types'
import { useLabels } from '../ui/labels'
import { PageHead, Pill, usePageTitle } from '../ui/page'
import { QueryState, Table } from '../ui/table'

/**
 * أكثر الدعوات مشاهدة: شريط لكل دعوة بنسبة مشاهداتها لأعلى واحدة. على الموبايل الاسم والأرقام
 * في سطر والشريط تحتهم بعرض الكارت كله.
 */
function ViewsChart({ rows }: { rows: AnalyticsResponse['invitations'] }) {
  const { t } = useTranslation()
  if (rows.length === 0) return <div data-chart>{t('dashboard.analytics.noChart')}</div>
  const max = Math.max(...rows.map((row) => row.views)) || 1
  return (
    <div className="views-chart" data-chart>
      {rows.map((row) => (
        <div className="views-row" key={row.id}>
          <span className="views-name">
            <bdi>{row.title}</bdi>
          </span>
          <span className="views-nums">
            <b>{row.views}</b> {t('dashboard.analytics.cols.views')} · {row.rsvps} {t('dashboard.analytics.cols.rsvps')}
          </span>
          <div className="views-bar">
            <div style={{ width: `${Math.round((row.views / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** الإحصائيات (‎templates/dashboard/analytics.html‎). */
export function AnalyticsPage() {
  const { t } = useTranslation()
  const labels = useLabels()
  const { data, isPending, isError } = useAnalytics()
  usePageTitle(t('dashboard.analytics.pageTitle'))

  return (
    <>
      <PageHead title={t('dashboard.analytics.title')} />
      <QueryState loading={isPending} error={isError} />
      {data && (
        <>
          <div className="stats stats--three">
            <div className="stat">
              <b>{data.totals.views}</b>
              <span>{t('dashboard.analytics.totalViews')}</span>
            </div>
            <div className="stat">
              <b>{data.totals.attending}</b>
              <span>{t('dashboard.analytics.attending')}</span>
            </div>
            <div className="stat">
              <b>{data.totals.declined}</b>
              <span>{t('dashboard.analytics.declined')}</span>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>{t('dashboard.analytics.topTitle')}</h3>
            <ViewsChart rows={data.invitations} />
          </div>

          <Table
            cards
            className="home-cards home-cards--even"
            style={{ marginTop: 20 }}
            head={[
              t('dashboard.analytics.cols.invitation'),
              t('dashboard.analytics.cols.status'),
              t('dashboard.analytics.cols.views'),
              t('dashboard.analytics.cols.rsvps'),
              t('dashboard.analytics.cols.guests'),
            ]}
            empty={t('dashboard.analytics.none')}
            isEmpty={data.invitations.length === 0}
          >
            {data.invitations.map((invitation) => (
              <tr key={invitation.id}>
                <td className="cell--title">
                  <bdi>{invitation.title}</bdi>
                </td>
                <td className="cell--status">
                  <Pill kind={invitation.status}>{labels.status(invitation.status)}</Pill>
                </td>
                <td data-label={t('dashboard.analytics.cols.views')}>{invitation.views}</td>
                <td data-label={t('dashboard.analytics.cols.rsvps')}>{invitation.rsvps}</td>
                <td data-label={t('dashboard.analytics.cols.guests')}>{invitation.guests}</td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </>
  )
}
