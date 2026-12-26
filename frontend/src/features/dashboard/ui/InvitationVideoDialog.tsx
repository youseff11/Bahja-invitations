import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { useCreateInvitationVideo, useInvitationVideo, useShareInvitationVideo } from '../api'
import { useToast } from './Toast'

const REASONS = ['timeout', 'music', 'github_denied', 'github_error']

/** فيديو الدعوة: يتطلب من هنا، يتصوّر على سيرفر GitHub، وبعدها يتعرض ويتنزّل ويتفتح للعميل أو لأ. */
export function InvitationVideoDialog({ id, title, onClose }: { id: number; title: string; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { data, isError } = useInvitationVideo(id)
  const create = useCreateInvitationVideo(id)
  const share = useShareInvitationVideo(id)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const working = data?.state === 'queued' || data?.state === 'running'
  const file = data?.file
  const tr = (key: string, values?: Record<string, unknown>) => t(`dashboard.invitations.video.${key}`, values)

  return createPortal(
    <div
      className="dash-dialog-veil"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dash-dialog inv-video" role="dialog" aria-modal="true" aria-label={tr('title')}>
        <header>
          <div>
            <h3>{tr('title')}</h3>
            <span className="muted">{title}</span>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" aria-label={t('dashboard.common.close')} onClick={onClose}>
            ✕
          </button>
        </header>

        {isError && <p role="alert">{tr('loadFailed')}</p>}
        {!data && !isError && <p className="muted">{t('dashboard.common.loading')}</p>}

        {data && (
          <>
            {file ? (
              <>
                <video key={file.url} className="inv-video-player" src={`${file.url}#t=3`} controls playsInline preload="metadata" />
                <p className="muted inv-video-meta">
                  {tr('meta', { seconds: file.duration, size: (file.size / 1e6).toFixed(1) })}
                </p>
              </>
            ) : (
              !working && <p className="muted">{tr('intro')}</p>
            )}

            {working && (
              <div className="inv-video-work" role="status">
                <p>{tr(data.state === 'queued' ? 'queued' : 'running')}</p>
                <progress max={100} value={data.progress} aria-label={tr('progress')} />
                <small className="muted">{tr('canClose')}</small>
              </div>
            )}
            {data.state === 'failed' && (
              <p className="inv-video-note is-error" role="alert">
                {tr(`errors.${REASONS.includes(data.error) ? data.error : 'other'}`)}
              </p>
            )}
            {!data.configured && <p className="inv-video-note">{tr('notConfigured')}</p>}
            {file && data.outdated && !working && <p className="inv-video-note">{tr('outdated')}</p>}

            <button
              type="button"
              role="switch"
              className="inv-video-share"
              aria-checked={data.clientEnabled}
              disabled={share.isPending}
              onClick={() => share.mutate(!data.clientEnabled, { onError: toast.fail })}
            >
              <span>
                <strong>{tr('share')}</strong>
                <small className="muted">{tr(data.clientEnabled ? 'shareOn' : 'shareOff')}</small>
              </span>
              <i aria-hidden="true" />
            </button>

            <div className="dash-dialog-actions">
              <button
                type="button"
                className={`btn btn--sm ${file ? 'btn--ghost' : 'btn--gold'}`}
                disabled={working || create.isPending || !data.configured}
                onClick={() => create.mutate(undefined, { onError: toast.fail })}
              >
                {tr(file ? 'remake' : 'make')}
              </button>
              {file && (
                <a className="btn btn--gold btn--sm" href={file.url} download={file.name}>
                  {tr('download')}
                </a>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    // جوه جذر اللوحة عشان متغيّرات الألوان والأزرار تتطبّق
    document.querySelector('.dash-root') ?? document.body,
  )
}
