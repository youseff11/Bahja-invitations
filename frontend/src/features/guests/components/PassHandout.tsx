import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMarkPassSent } from '../api'
import { Icon } from '../client/icons'
import { ListTools, PagedList } from '../client/ListTools'
import { PassRow, type PassRowData } from '../client/PassList'
import { matches } from '../client/search'
import { absoluteUrl, passSharePath, qrPngUrl } from '../links'
import { CopyButton } from './CopyButton'

interface Props {
  slug: string
  token: string
  rows: PassRowData[]
  canSend: boolean
}

/**
 * تسليم التصاريح: الضيف أكّد حضوره بس، وصاحب الدعوة بينسخ لكل واحد رابط تصريحه (أو ينزّل الـQR) ويبعته.
 * بتظهر مكان ‎PassList‎ لما «العريس هو اللي يسلّم التصريح» متفعّل في الدعوة.
 */
export function PassHandout({ slug, token, rows, canSend }: Props) {
  const { t } = useTranslation()
  const mark = useMarkPassSent(slug, token)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'unsent'>('all')

  const sentCount = rows.filter((row) => row.sent).length
  const shown = rows.filter((row) => (filter === 'all' || !row.sent) && matches(search, row.name, row.passCode))
  const delivered = (row: PassRowData) => {
    if (!row.sent) mark.mutate({ id: row.id, sent: true })
  }

  /** «اتسلّم» وجنبها الرجوع فيها، بعيد عن أزرار الإرسال. */
  const done = (row: PassRowData) =>
    row.sent && (
      <span className="cf-badge">
        <span className="cf-done">
          <Icon name="check" />
          {t('guests.handout.sent')}
        </span>
        {canSend && (
          <button type="button" className="cf-undo" onClick={() => mark.mutate({ id: row.id, sent: false })}>
            {t('guests.handout.undo')}
          </button>
        )}
      </span>
    )

  return (
    <section className="cf-card">
      <p className="cf-note">{t('guests.handout.note')}</p>
      {!canSend && <p className="cf-wait">{t('guests.handout.notLive')}</p>}
      {mark.isError && (
        <p className="flash flash--error" role="alert">
          {t('guests.handout.markFailed')}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <ListTools
            placeholder={t('guests.client.searchPasses')}
            search={search}
            onSearch={setSearch}
            chips={[
              { id: 'all', label: t('guests.client.all'), count: rows.length },
              { id: 'unsent', label: t('guests.handout.unsentOnly'), count: rows.length - sentCount },
            ]}
            active={filter}
            onPick={setFilter}
          />
          <div className="cf-bar">
            <span className="cf-meta">{t('guests.handout.progress', { sent: sentCount, total: rows.length })}</span>
          </div>
        </>
      )}
      <PagedList rows={shown} empty={rows.length ? t('guests.manager.noMatch') : t('guests.handout.empty')}>
        {(row) => (
          <PassRow key={row.id} slug={slug} row={row} badge={done(row)}>
            {canSend && (
              <>
                <CopyButton
                  className={`btn ${row.sent ? 'btn--ghost' : 'btn--gold'}`}
                  text={absoluteUrl(passSharePath(slug, row.token))}
                  onCopied={() => delivered(row)}
                >
                  {row.sent ? t('guests.handout.copyAgain') : t('guests.handout.copy')}
                </CopyButton>
                <a className="btn btn--ghost" href={qrPngUrl(slug, row.token)} download onClick={() => delivered(row)}>
                  {t('guests.handout.download')}
                </a>
              </>
            )}
          </PassRow>
        )}
      </PagedList>
    </section>
  )
}
