import { useTranslation } from 'react-i18next'

import { ApiError } from '@/api/client'
import { useClientAccess } from '../api'
import type { Flash } from './flash'

interface Props {
  invitationId: string
  enabled: boolean
  onNotify: (kind: Flash['kind'], text: string) => void
}

/** تشغيل/إيقاف إدارة المعازيم لصاحب الدعوة من رابط العميل. */
export function ClientAccessCard({ invitationId, enabled, onNotify }: Props) {
  const { t } = useTranslation()
  const access = useClientAccess(invitationId)
  const checked = access.isPending ? access.variables : enabled

  return (
    <div className="gw-card gw-card--spaced">
      <label className="gw-switch">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={access.isPending}
          onChange={(event) => {
            const next = event.target.checked
            access.mutate(next, {
              onSuccess: () => onNotify('success', t(next ? 'guests.access.on' : 'guests.access.off')),
              onError: (error) =>
                onNotify('error', error instanceof ApiError ? error.message || t('errors.generic') : t('errors.network')),
            })
          }}
        />
        <span>
          <b>{t('guests.access.title')}</b>
          <small className="muted">{t('guests.access.help')}</small>
        </span>
      </label>
    </div>
  )
}
