import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { rsvpLabel } from '../scanner/useScanFlow'
import type { ClientFollowup } from '../types'
import { expectedPeople } from './tabs'

export type PrintMode = 'replies' | 'wishes'

/**
 * ورقة الطباعة: نسخة مستقلة كاملة (مش متأثرة بالبحث ولا التبويب) بتبان في الطباعة بس، والمتصفح
 * بيحفظها PDF بالخط العربي الصح من غير مكتبات. بتفضل موجودة بعد الطباعة عن قصد: ‎afterprint‎
 * على الآيفون بييجي قبل ما المعاينة تترسم، فشيلها وقتها بيطلّع ورقة فاضية.
 */
export function PrintSheet({ mode, data, names }: { mode: PrintMode; data: ClientFollowup; names: string }) {
  const { t } = useTranslation()
  const { rsvpRows, messageRows, stats, hasCompanions, hasAnswers } = data

  useEffect(() => {
    document.body.classList.add('cf-has-print')
    return () => document.body.classList.remove('cf-has-print')
  }, [])

  return createPortal(
    <div className="cf-print">
      <header>
        <h1>{t(mode === 'replies' ? 'guests.client.rsvpTitle' : 'guests.client.wishesTitle')}</h1>
        <p>{names}</p>
        <p>
          {mode === 'replies'
            ? [
                t('guests.client.repliesCount', { n: stats.rsvpTotal }),
                `${rsvpLabel(t, 'attending')}: ${stats.attending}`,
                ...(hasCompanions ? [`${t('guests.client.people')}: ${expectedPeople(rsvpRows)}`] : []),
              ].join(' · ')
            : t('guests.client.wishesCount', { n: stats.messages })}
        </p>
      </header>
      {mode === 'replies' ? (
        <table>
          <thead>
            <tr>
              <th>{t('guests.rsvp.name')}</th>
              <th>{t('guests.rsvp.status')}</th>
              {hasCompanions && <th>{t('guests.client.companions')}</th>}
              <th>{t('guests.client.comment')}</th>
              {hasAnswers && <th>{t('guests.client.answers')}</th>}
              <th>{t('guests.rsvp.date')}</th>
            </tr>
          </thead>
          <tbody>
            {rsvpRows.map((row) => (
              <tr key={row.id}>
                <td>
                  <strong>{row.name}</strong>
                </td>
                <td className="cf-print-fit">{rsvpLabel(t, row.status)}</td>
                {hasCompanions && <td>{row.companions}</td>}
                <td dir="auto">{row.message}</td>
                {hasAnswers && (
                  <td>
                    {row.answers.map((answer, index) => (
                      <span key={index}>
                        {answer.q} <b>{answer.a}</b>
                      </span>
                    ))}
                  </td>
                )}
                <td className="cf-print-fit">{row.createdAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        messageRows.map((row) => (
          <article key={row.id}>
            <p dir="auto">{row.message}</p>
            <footer>
              <strong>{row.name}</strong> <time>{row.createdAt}</time>
            </footer>
          </article>
        ))
      )}
    </div>,
    document.body,
  )
}
