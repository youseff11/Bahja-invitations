import { useTranslation } from 'react-i18next'

import type { ClientFollowup } from '../types'
import { Icon } from './icons'

/** فيديو الدعوة للتنزيل — بيظهر بس لو اتفتح للعميل من لوحة التحكم. */
export function VideoCard({ video }: { video: NonNullable<ClientFollowup['video']> }) {
  const { t } = useTranslation()
  return (
    <section className="cf-card cf-panel cf-video">
      <video src={`${video.url}#t=3`} controls playsInline preload="metadata" aria-label={t('guests.client.videoTitle')} />
      <div>
        <h2>{t('guests.client.videoTitle')}</h2>
        <p className="cf-note">{t('guests.client.videoNote')}</p>
        <a className="btn btn--gold" href={video.url} download={video.name}>
          <Icon name="download" />
          {t('guests.client.videoDownload')}
        </a>
      </div>
    </section>
  )
}
