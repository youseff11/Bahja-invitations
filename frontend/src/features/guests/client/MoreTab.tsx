import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useSite } from '@/api/hooks'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { useTheme } from '@/lib/theme'
import { CopyButton } from '../components/CopyButton'
import { absoluteUrl, venuePath, venueSharePath } from '../links'
import type { ClientFollowup } from '../types'
import { Icon } from './icons'

interface Props {
  data: ClientFollowup
  /** ‎undefined‎ = مفيش حاجة تتطبع. */
  onPrintReplies?: () => void
  onPrintWishes?: () => void
  onLanguageSaved: () => void
}

export function MoreTab({ data, onPrintReplies, onPrintWishes, onLanguageSaved }: Props) {
  const { t } = useTranslation()
  const darkAllowed = useSite().data?.darkModeEnabled
  const { theme, toggle } = useTheme()
  const { slug, venueToken } = data.invitation
  const venueLink = absoluteUrl(venueSharePath(slug, venueToken))

  return (
    <div className="cf-more">
      {data.hasQr && (
        <section className="cf-card" aria-labelledby="venue-title">
          <h2 id="venue-title">{t('guests.client.venueTitle')}</h2>
          <p className="cf-note">{t('guests.client.venueNote')}</p>
          <input
            className="cf-venue-link"
            type="text"
            value={venueLink}
            readOnly
            dir="ltr"
            onFocus={(event) => event.currentTarget.select()}
            aria-label={t('guests.client.venueLink')}
          />
          <div className="cf-actions">
            <CopyButton className="btn btn--gold" text={venueLink}>
              {t('guests.client.copyLink')}
            </CopyButton>
            <a
              className="btn btn--ghost"
              target="_blank"
              rel="noopener"
              href={`https://wa.me/?text=${encodeURIComponent(venueLink)}`}
            >
              {t('guests.client.whatsapp')}
            </a>
            <Link className="btn btn--ghost" to={venuePath(slug, venueToken)} target="_blank" rel="noopener">
              {t('guests.client.open')}
            </Link>
          </div>
        </section>
      )}

      {(onPrintReplies || onPrintWishes || data.canSendPasses) && (
        <section className="cf-card" aria-labelledby="files-title">
          <h2 id="files-title">{t('guests.client.files')}</h2>
          <ul className="cf-links">
            {onPrintReplies && (
              <li>
                <button type="button" onClick={onPrintReplies}>
                  <Icon name="print" />
                  <span>
                    <strong>{t('guests.client.printReplies')}</strong>
                    <small>{t('guests.client.printRepliesNote')}</small>
                  </span>
                </button>
              </li>
            )}
            {onPrintWishes && (
              <li>
                <button type="button" onClick={onPrintWishes}>
                  <Icon name="download" />
                  <span>
                    <strong>{t('guests.client.wishesPdfTop')}</strong>
                    <small>{t('guests.client.wishesPdfNote')}</small>
                  </span>
                </button>
              </li>
            )}
            {data.canSendPasses && (
              <li>
                <a href={`/i/${slug}/`} target="_blank" rel="noopener">
                  <Icon name="open" />
                  <span>
                    <strong>{t('guests.client.openInvitation')}</strong>
                    <small>{t('guests.client.openInvitationNote')}</small>
                  </span>
                </a>
              </li>
            )}
          </ul>
        </section>
      )}

      <section className="cf-card" aria-labelledby="display-title">
        <h2 id="display-title">{t('guests.client.display')}</h2>
        <ul className="cf-links">
          <li className="cf-setting">
            <Icon name="language" />
            <strong>{t('guests.client.language')}</strong>
            <LanguageSwitch onSaved={onLanguageSaved} />
          </li>
          {darkAllowed && (
            <li>
              <button type="button" role="switch" aria-checked={theme === 'dark'} onClick={toggle}>
                <Icon name="theme" />
                <span>
                  <strong>{t('guests.client.darkMode')}</strong>
                </span>
                <i className="cf-switch" aria-hidden="true" />
              </button>
            </li>
          )}
        </ul>
      </section>
    </div>
  )
}
