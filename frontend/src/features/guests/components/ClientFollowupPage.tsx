import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom'

import { ApiError } from '@/api/client'
import { useSite } from '@/api/hooks'
import { restoreScroll, savedScroll } from '@/lib/scrollMemory'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { useClientFollowup } from '../api'
import { ClientNav } from '../client/ClientNav'
import { HomeSummary, HomeTab } from '../client/HomeTab'
import { Icon } from '../client/icons'
import { MoreTab } from '../client/MoreTab'
import { PassList } from '../client/PassList'
import { PrintSheet, type PrintMode } from '../client/PrintSheet'
import { RepliesTab } from '../client/RepliesTab'
import { clientViews, readView, viewSearch, type ClientView } from '../client/tabs'
import { WishesTab } from '../client/WishesTab'
import type { ClientFollowup } from '../types'
import { useNoIndex } from '../useNoIndex'
import { GuestManager } from './GuestManager'
import { PassHandout } from './PassHandout'
import '../styles/base.css'
import '../styles/client.css'

/**
 * التبويب الجديد بيبدأ من فوق، والرجوع بالسهم أو التحديث بيرجّع نفس المكان.
 * تغيير الفلتر (‎REPLACE‎) مابيحرّكش الصفحة.
 */
function useTabScroll() {
  const { key } = useLocation()
  const type = useNavigationType()

  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    return () => {
      window.history.scrollRestoration = 'auto'
    }
  }, [])

  useLayoutEffect(() => {
    if (type === 'POP') return restoreScroll(savedScroll(key) ?? 0)
    if (type === 'PUSH') window.scrollTo({ top: 0, behavior: 'instant' })
  }, [key, type])
}

/** الترويسة: اللوجو وعنوان الشاشة. في الرئيسية معاها ملخص الحضور. */
function PageHead({ siteName, title, action, children }: { siteName: string; title: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <header className="cf-head">
      <div className="cf-head-top">
        <Link className="cf-logo" to="/">
          <span className="visually-hidden">{siteName}</span>
        </Link>
        {action}
      </div>
      <h1>{title}</h1>
      {children}
    </header>
  )
}

function viewTitle(view: Exclude<ClientView, 'home'>, data: ClientFollowup) {
  if (view === 'passes') return data.passByHost ? 'guests.handout.title' : 'guests.client.qrTitle'
  return {
    replies: 'guests.client.rsvpTitle',
    guests: 'guests.manager.title',
    wishes: 'guests.client.wishesTitle',
    more: 'guests.client.tabs.more',
  }[view]
}

/**
 * ‎/i/:slug/responses/:token‎ — صفحة صاحب الدعوة: الردود والمعازيم والتصاريح والتهاني، كل قسم في
 * تبويب، والتبويبات حسب المفعّل في الدعوة. بيفتحها العميل نفسه، فمفيش فيها كلام موجّه لينا.
 */
export function ClientFollowupPage() {
  const { slug = '', token = '' } = useParams()
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const { data, error, isFetching, refetch } = useClientFollowup(slug, token)
  const siteName = useSite().data?.displayName ?? ''
  const [printing, setPrinting] = useState<PrintMode | null>(null)

  const views = data ? clientViews(data) : []
  const view = readView(params, views)
  const docTitle = t('guests.client.docTitle', { site: siteName })

  useNoIndex()
  useTabScroll()
  useDocumentTitle(view === 'home' ? docTitle : `${t(`guests.client.tabs.${view}`)} | ${docTitle}`)

  if (!data) {
    const invalid = error instanceof ApiError && error.status === 404
    return (
      <div className="gw cf-page cf-page--bare">
        <main className="cf-main">
          <PageHead siteName={siteName} title={t('guests.client.welcome')} />
          {error ? (
            <div className="cf-empty cf-card" role="alert">
              <h2>{t(invalid ? 'guests.client.invalid' : 'guests.client.failed')}</h2>
              {invalid ? (
                <p>{t('guests.client.invalidHelp')}</p>
              ) : (
                <button type="button" className="btn btn--gold" disabled={isFetching} onClick={() => void refetch()}>
                  {t('guests.client.retry')}
                </button>
              )}
            </div>
          ) : (
            <div className="cf-skeleton" role="status">
              <span className="visually-hidden">{t('guests.client.loading')}</span>
              <i />
              <i />
              <i />
              <i />
            </div>
          )}
        </main>
      </div>
    )
  }

  const { invitation, guestManager } = data
  const names = invitation.nameTwo ? `${invitation.nameOne} ${t('guests.client.and')}${invitation.nameTwo}` : invitation.nameOne

  /** عنوان الصفحة وقت الطباعة هو اسم ملف الـPDF الافتراضي. */
  function print(mode: PrintMode) {
    flushSync(() => setPrinting(mode))
    const previous = document.title
    const section = t(mode === 'replies' ? 'guests.client.rsvpTitle' : 'guests.client.wishesTitle')
    document.title = `${section} - ${names || invitation.slug}`
    window.addEventListener('afterprint', () => (document.title = previous), { once: true })
    window.print()
  }
  const printReplies = () => print('replies')
  const printWishes = () => print('wishes')

  return (
    <div className={`gw cf-page${views.length === 1 ? ' cf-page--bare' : ''}`}>
      {views.length > 1 && <ClientNav views={views} view={view} names={names} siteName={siteName} />}
      <main className="cf-main">
        <PageHead
          siteName={siteName}
          title={
            view !== 'home' ? (
              t(viewTitle(view, data))
            ) : (
              <>
                {invitation.nameOne ? t('guests.client.welcomeNamed', { names }) : t('guests.client.welcome')}
                <svg className="cf-heart" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 20.5C5.5 15.8 3 12.4 3 8.9A4.9 4.9 0 0 1 12 6.2a4.9 4.9 0 0 1 9 2.7c0 3.5-2.5 6.9-9 11.6Z" />
                </svg>
              </>
            )
          }
          action={
            <button
              type="button"
              className="cf-refresh"
              aria-label={t('guests.client.refresh')}
              title={t('guests.client.refresh')}
              aria-busy={isFetching}
              onClick={() => void refetch()}
            >
              <Icon name="refresh" />
            </button>
          }
        >
          {view === 'home' && <p className="cf-head-note">{t('guests.client.subtitle')}</p>}
          {view === 'home' && data.hasRsvp && <HomeSummary data={data} />}
        </PageHead>

        {error && (
          <p className="flash flash--error cf-stale" role="alert">
            {t('guests.client.stale')}
          </p>
        )}

        {guestManager && data.hasQr && (view === 'guests' || view === 'passes') && (
          <div className="cf-segment">
            {(['guests', 'passes'] as const).map((item) => (
              <Link
                key={item}
                to={{ search: viewSearch(params, item) }}
                replace
                aria-current={item === view ? 'true' : undefined}
              >
                {t(item === 'guests' ? 'guests.manager.title' : 'guests.client.tabs.passes')}
              </Link>
            ))}
          </div>
        )}

        {view === 'home' && <HomeTab data={data} views={views} />}
        {view === 'replies' && <RepliesTab data={data} onPrint={printReplies} />}
        {/* بيفضل موجود وهو مستخبي: كشف متلصق نصه مايضيعش لو صاحب الدعوة بصّ على تبويب تاني */}
        {guestManager && (
          <div hidden={view !== 'guests'}>
            <GuestManager slug={slug} token={token} manager={guestManager} />
          </div>
        )}
        {view === 'passes' &&
          (data.passByHost ? (
            <PassHandout slug={slug} token={token} rows={data.qrRows} canSend={data.canSendPasses} />
          ) : (
            <PassList slug={invitation.slug} rows={data.qrRows} />
          ))}
        {view === 'wishes' && <WishesTab rows={data.messageRows} onPrint={printWishes} />}
        {view === 'more' && (
          <MoreTab
            data={data}
            onPrintReplies={data.rsvpRows.length ? printReplies : undefined}
            onPrintWishes={data.messageRows.length ? printWishes : undefined}
            onLanguageSaved={() => void refetch()}
          />
        )}
      </main>
      {printing && <PrintSheet mode={printing} data={data} names={names} />}
    </div>
  )
}
