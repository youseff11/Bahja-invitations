import { useInvite } from './context'
import { parseStyle } from './style'

/**
 * «دعوة خاصة إلى <الاسم>» أول الصفحة للي فاتح رابطه الشخصي. طبقتها فوق الافتتاحية
 * (أكواد الافتتاحية بتغطي ‎.lb-intro‎ كلها)، ولما تتفتح بتفضل في مكانها أول الدعوة.
 */
export function GuestPlate({ name, nameStyle }: { name: string; nameStyle?: string }) {
  const { t } = useInvite()
  return (
    <div className="lb-guest-plate">
      <p>
        <small>{t('guestFor')}</small>
        <bdi className="lb-guest-plate-name" style={parseStyle(nameStyle)}>
          {name}
        </bdi>
      </p>
    </div>
  )
}
