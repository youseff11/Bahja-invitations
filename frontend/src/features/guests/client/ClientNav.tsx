import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import { Icon } from './icons'
import { activeNav, navViews, viewSearch, type ClientView } from './tabs'

interface Props {
  views: ClientView[]
  view: ClientView
  names: string
  siteName: string
}

/** بار التنقل: ثابت تحت على الموبايل، وعمود جانبي على الكمبيوتر (نفس العنصر، الشكل من الـCSS). */
export function ClientNav({ views, view, names, siteName }: Props) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const active = activeNav(view, views)

  return (
    <nav className="cf-nav" aria-label={t('guests.client.tabs.nav')}>
      <div className="cf-nav-brand">
        <Link className="cf-logo" to="/">
          <span className="visually-hidden">{siteName}</span>
        </Link>
        {names && <p>{names}</p>}
      </div>
      <ul>
        {navViews(views).map((item) => (
          <li key={item}>
            <Link
              to={{ search: viewSearch(params, item) }}
              aria-current={item === active ? 'page' : undefined}
              // نفس التبويب تاني: طلوع لأول الصفحة، زي التطبيقات
              onClick={() => item === active && window.scrollTo({ top: 0 })}
            >
              <Icon name={item} />
              <span>{t(`guests.client.tabs.${item}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
