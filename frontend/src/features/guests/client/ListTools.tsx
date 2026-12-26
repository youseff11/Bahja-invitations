import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Icon } from './icons'

interface Chip<T extends string> {
  id: T
  label: string
  count: number
}

interface Props<T extends string> {
  placeholder: string
  search: string
  onSearch: (value: string) => void
  chips?: Chip<T>[]
  active?: T
  onPick?: (id: T) => void
}

/** خانة البحث وأزرار الفلترة — نفسها في كل القوايم. */
export function ListTools<T extends string>({ placeholder, search, onSearch, chips, active, onPick }: Props<T>) {
  const { t } = useTranslation()
  return (
    <div className="cf-tools">
      <label className="cf-search">
        <Icon name="search" />
        <input
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </label>
      {chips && chips.length > 1 && (
        <div className="cf-chips" role="group" aria-label={t('guests.client.filter')}>
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className="cf-chip"
              aria-pressed={chip.id === active}
              onClick={() => onPick?.(chip.id)}
            >
              {chip.label}
              <b>{chip.count}</b>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const PAGE = 40

/** القوايم الطويلة (لحد ٢٠٠٠ ضيف) بتتعرض على دفعات، والبحث بيشتغل على الكل. */
export function PagedList<T>({ rows, empty, children }: { rows: T[]; empty: ReactNode; children: (row: T) => ReactNode }) {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(PAGE)
  if (!rows.length) return <p className="cf-empty">{empty}</p>
  return (
    <>
      <ul className="cf-list">{rows.slice(0, limit).map(children)}</ul>
      {rows.length > limit && (
        <button type="button" className="btn btn--ghost cf-show-more" onClick={() => setLimit(limit + PAGE)}>
          {t('guests.client.showMore', { n: rows.length - limit })}
        </button>
      )}
    </>
  )
}
