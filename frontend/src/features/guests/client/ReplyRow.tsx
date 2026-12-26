import { useTranslation } from 'react-i18next'

import { rsvpLabel } from '../scanner/useScanFlow'
import type { ClientRsvpRow, RsvpStatus } from '../types'

export function StatusPill({ status }: { status: RsvpStatus }) {
  const { t } = useTranslation()
  return <span className={`cf-pill cf-pill--${status}`}>{rsvpLabel(t, status)}</span>
}

/** رد واحد. ‎brief‎ = نسخة الرئيسية: الرسالة سطر واحد ومن غير إجابات. */
export function ReplyRow({ row, hasCompanions, brief }: { row: ClientRsvpRow; hasCompanions: boolean; brief?: boolean }) {
  const { t } = useTranslation()
  return (
    <li className={`cf-reply${brief ? ' cf-reply--brief' : ''}`}>
      <div className="cf-reply-who">
        <strong>{row.name}</strong>
        <time>{row.createdAt}</time>
      </div>
      <div className="cf-reply-status">
        <StatusPill status={row.status} />
        {hasCompanions && row.companions > 0 && (
          <span className="cf-meta">{t('guests.client.companionsCount', { n: row.companions })}</span>
        )}
      </div>
      {row.message && <p className="cf-reply-message" dir="auto">{row.message}</p>}
      {!brief && row.answers.length > 0 && (
        <dl className="cf-answers">
          {row.answers.map((answer, index) => (
            <div key={index} dir="auto">
              <dt>{answer.q}</dt>
              <dd>{answer.a || '-'}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  )
}
