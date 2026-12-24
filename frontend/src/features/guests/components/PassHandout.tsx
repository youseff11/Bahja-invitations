import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMarkPassSent } from '../api'
import { absoluteUrl, passSharePath, qrPngUrl, qrSvgUrl } from '../links'
import type { ClientFollowup } from '../types'
import { CopyButton } from './CopyButton'

interface Props {
  slug: string
  token: string
  rows: ClientFollowup['qrRows']
  canSend: boolean
}

/**
 * تسليم التصاريح: الضيف أكّد حضوره بس، وصاحب الدعوة بينسخ لكل واحد رابط تصريحه (أو ينزّل الـQR) ويبعته.
 * بتظهر مكان جدول الـQR لما «العريس هو اللي يسلّم التصريح» متفعّل في الدعوة.
 */
export function PassHandout({ slug, token, rows, canSend }: Props) {
  const { t } = useTranslation()
  const mark = useMarkPassSent(slug, token)
  const [search, setSearch] = useState('')
  const [unsentOnly, setUnsentOnly] = useState(false)

  const sentCount = rows.filter((row) => row.sent).length
  const needle = search.trim().toLowerCase()
  const shown = rows.filter((row) => (!unsentOnly || !row.sent) && row.name.toLowerCase().includes(needle))
  const delivered = (row: Props['rows'][number]) => {
    if (!row.sent) mark.mutate({ id: row.id, sent: true })
  }

  return (
    <section className="client-followup-section no-print" aria-labelledby="handout-title">
      <div className="client-followup-section-head">
        <div>
          <p className="client-followup-kicker">QR</p>
          <h2 id="handout-title">{t('guests.handout.title')}</h2>
        </div>
        {rows.length > 0 && (
          <span className="client-followup-count">{t('guests.handout.progress', { sent: sentCount, total: rows.length })}</span>
        )}
      </div>

      <div className="guest-manager-body">
        <p className="guest-manager-note">{t('guests.handout.note')}</p>
        {!canSend && <p className="guest-manager-wait">{t('guests.handout.notLive')}</p>}
        {mark.isError && (
          <p className="flash flash--error" role="alert">
            {t('guests.handout.markFailed')}
          </p>
        )}

        {rows.length > 0 && (
          <div className="guest-manager-filter">
            <input
              type="search"
              aria-label={t('guests.manager.search')}
              placeholder={t('guests.manager.search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <label>
              <input type="checkbox" checked={unsentOnly} onChange={(event) => setUnsentOnly(event.target.checked)} />
              {t('guests.handout.unsentOnly')}
            </label>
          </div>
        )}

        <ul className="guest-manager-rows">
          {shown.map((row) => (
            <li key={row.id}>
              <img className="client-followup-qr" src={qrSvgUrl(slug, row.token)} alt={`QR ${row.name}`} loading="lazy" />
              <div className="guest-manager-who pass-handout-who">
                <strong>{row.name}</strong>
                <b className="client-followup-code">{row.passCode}</b>
                <span className="muted">
                  {t('guests.client.entries')}: {row.entriesUsed} / {row.entriesAllowed}
                </span>
              </div>
              {canSend && (
                <div className="guest-manager-buttons">
                  <CopyButton
                    className={`btn btn--sm ${row.sent ? 'btn--ghost guest-manager-sent' : 'btn--gold'}`}
                    text={absoluteUrl(passSharePath(slug, row.token))}
                    onCopied={() => delivered(row)}
                  >
                    {row.sent ? t('guests.handout.copyAgain') : t('guests.handout.copy')}
                  </CopyButton>
                  <a className="btn btn--ghost btn--sm" href={qrPngUrl(slug, row.token)} download onClick={() => delivered(row)}>
                    {t('guests.handout.download')}
                  </a>
                  {row.sent && (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => mark.mutate({ id: row.id, sent: false })}>
                      {t('guests.handout.undo')}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {shown.length === 0 && (
          <p className="client-followup-empty">{rows.length ? t('guests.manager.noMatch') : t('guests.handout.empty')}</p>
        )}
      </div>
    </section>
  )
}
