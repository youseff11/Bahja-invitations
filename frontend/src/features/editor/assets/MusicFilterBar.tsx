import { useTranslation } from 'react-i18next'

import { ALL_MUSIC, isFiltering, type MusicFilter, type Period } from './musicFilter'

const PERIOD_OPTIONS: Period[] = ['all', 'today', 'week', 'month', 'custom']

/** بحث بالاسم وفلتر بتاريخ الإضافة فوق مكتبة الموسيقى. */
export function MusicFilterBar({ value, found, onChange }: { value: MusicFilter; found: number; onChange: (next: MusicFilter) => void }) {
  const { t } = useTranslation()
  const set = (change: Partial<MusicFilter>) => onChange({ ...value, ...change })
  return (
    <div className="ed-music-filter" role="search">
      <input
        type="search"
        className="ed-input ed-music-search"
        dir="auto"
        value={value.query}
        placeholder={t('editorAssets.audio.search')}
        aria-label={t('editorAssets.audio.search')}
        onChange={(event) => set({ query: event.target.value })}
      />
      <select
        className="ed-input ed-music-period"
        aria-label={t('editorAssets.audio.period.label')}
        value={value.period}
        onChange={(event) => set({ period: event.target.value as Period })}
      >
        {PERIOD_OPTIONS.map((period) => (
          <option key={period} value={period}>
            {t(`editorAssets.audio.period.${period}`)}
          </option>
        ))}
      </select>
      {value.period === 'custom' && (
        <div className="ed-music-dates">
          {(['from', 'to'] as const).map((edge) => (
            <label key={edge}>
              <span>{t(`editorAssets.audio.${edge}`)}</span>
              <input type="date" className="ed-input" value={value[edge]} onChange={(event) => set({ [edge]: event.target.value })} />
            </label>
          ))}
        </div>
      )}
      {isFiltering(value) && (
        <p className="ed-music-found">
          <span role="status">{t('editorAssets.audio.found', { n: found })}</span>
          <button type="button" className="ed-btn ed-btn--sm" onClick={() => onChange(ALL_MUSIC)}>
            {t('editorAssets.audio.clear')}
          </button>
        </p>
      )}
    </div>
  )
}
