import { useTranslation } from 'react-i18next'

import { warmPreview } from '@/features/invite/previewPrefetch'
import { pick, useLang } from './text'
import type { PublicTemplate } from './types'
import { swatchStyle } from './variants'

interface Props {
  members: PublicTemplate[]
  current: PublicTemplate
  onPick: (template: PublicTemplate) => void
  className?: string
}

/** دواير ألوان نفس التصميم: الضغط على لون بيبدّل القالب المعروض. لون واحد = مفيش حاجة تتعرض. */
export function ColorSwatches({ members, current, onPick, className = '' }: Props) {
  const { t } = useTranslation()
  const lang = useLang()
  if (members.length < 2) return null
  const colorName = (template: PublicTemplate) => pick(lang, template.colorName ?? '', template.colorNameEn ?? '')
  const label = (template: PublicTemplate) =>
    colorName(template) || pick(lang, template.name, template.nameEn)
  return (
    <div className={`swatches ${className}`.trim()} role="group" aria-label={t('public.templates.colors')}>
      {members.map((template) => (
        <button
          key={template.id}
          type="button"
          className="swatch"
          aria-pressed={template.id === current.id}
          aria-label={label(template)}
          title={label(template)}
          onClick={() => onPick(template)}
          onPointerEnter={() => warmPreview(template.slug)}
        >
          <i style={swatchStyle(template)} />
        </button>
      ))}
      {colorName(current) && <span className="swatches-name">{colorName(current)}</span>}
    </div>
  )
}
