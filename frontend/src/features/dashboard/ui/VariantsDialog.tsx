import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { useSaveTemplateVariants } from '../api'
import type { TemplateRow, VariantMember } from '../types'
import { useToast } from './Toast'

const MAX = 8
const DEFAULT_COLOR = '#e9dfcf'

const asMember = (row: TemplateRow): VariantMember => ({
  id: row.id,
  color: row.color || DEFAULT_COLOR,
  colorName: row.colorName,
  colorNameEn: row.colorNameEn,
})

interface Props {
  template: TemplateRow
  /** كل القوالب: منها بنعرف المجموعة الحالية واللي ينفع يتضاف */
  rows: TemplateRow[]
  onClose: () => void
}

/**
 * ألوان نفس التصميم: الأدمن بيجمع القوالب اللي هي نفس الشكل بلون مختلف، ويحدد لون الدايرة
 * واسمه، ومين فيهم الأساسي (كارته اللي بيظهر). أول عضو في القايمة = الأساسي.
 */
export function VariantsDialog({ template, rows, onClose }: Props) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveTemplateVariants()
  const root = template.variantOf ?? template.id
  const [members, setMembers] = useState<VariantMember[]>(() => {
    const group = rows.filter((row) => row.id === root || row.variantOf === root)
    return group.sort((a, b) => Number(b.id === root) - Number(a.id === root)).map(asMember)
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const byId = new Map(rows.map((row) => [row.id, row]))
  // اللي ينفع يتضاف: مش هنا ومش في مجموعة ألوان تانية
  const otherLeads = new Set(rows.map((row) => row.variantOf).filter((id) => id !== null && id !== root))
  const available = rows.filter(
    (row) =>
      !members.some((member) => member.id === row.id) &&
      (row.variantOf === null || row.variantOf === root) &&
      !otherLeads.has(row.id),
  )

  const patch = (id: number, change: Partial<VariantMember>) =>
    setMembers((list) => list.map((member) => (member.id === id ? { ...member, ...change } : member)))

  const makeMain = (id: number) =>
    setMembers((list) => [...list.filter((m) => m.id === id), ...list.filter((m) => m.id !== id)])

  function add(id: number) {
    const row = byId.get(id)
    if (row) setMembers((list) => [...list, asMember(row)])
  }

  function onSave() {
    save.mutate(
      { id: template.id, members },
      {
        onSuccess: (result) => {
          toast.success(t('dashboard.templates.variants.saved', { name: result.name }))
          onClose()
        },
        onError: toast.fail,
      },
    )
  }

  return createPortal(
    <div
      className="dash-dialog-veil"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="dash-dialog variants-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('dashboard.templates.variants.title')}
      >
        <h3>{t('dashboard.templates.variants.title')}</h3>
        <p className="muted">{t('dashboard.templates.variants.hint')}</p>

        <ul className="variants-list">
          {members.map((member, index) => {
            const row = byId.get(member.id)
            if (!row) return null
            return (
              <li key={member.id}>
                <div className="variants-head">
                  {row.cover ? <img src={row.cover} alt="" /> : <span className="variants-ph" />}
                  <strong>
                    {row.name}
                    {!row.isActive && <em className="muted"> {t('dashboard.templates.variants.hidden')}</em>}
                  </strong>
                  <label>
                    <input
                      type="radio"
                      name="variant-main"
                      checked={index === 0}
                      onChange={() => makeMain(member.id)}
                    />
                    {t('dashboard.templates.variants.main')}
                  </label>
                  {members.length > 1 && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      aria-label={t('dashboard.templates.variants.remove', { name: row.name })}
                      onClick={() => setMembers((list) => list.filter((m) => m.id !== member.id))}
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="variants-fields">
                  <input
                    type="color"
                    value={member.color}
                    aria-label={t('dashboard.templates.variants.color')}
                    onChange={(event) => patch(member.id, { color: event.target.value })}
                  />
                  <input
                    type="text"
                    maxLength={40}
                    value={member.colorName}
                    placeholder={t('dashboard.templates.variants.colorName')}
                    aria-label={t('dashboard.templates.variants.colorName')}
                    onChange={(event) => patch(member.id, { colorName: event.target.value })}
                  />
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={40}
                    value={member.colorNameEn}
                    placeholder={t('dashboard.templates.variants.colorNameEn')}
                    aria-label={t('dashboard.templates.variants.colorNameEn')}
                    onChange={(event) => patch(member.id, { colorNameEn: event.target.value })}
                  />
                </div>
              </li>
            )
          })}
        </ul>

        {members.length < MAX && available.length > 0 && (
          <select
            className="variants-add"
            value=""
            aria-label={t('dashboard.templates.variants.add')}
            onChange={(event) => add(Number(event.target.value))}
          >
            <option value="">{t('dashboard.templates.variants.add')}</option>
            {available.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {row.isActive ? '' : ` ${t('dashboard.templates.variants.hidden')}`}
              </option>
            ))}
          </select>
        )}

        <div className="dash-dialog-actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            {t('dashboard.common.cancel')}
          </button>
          <button type="button" className="btn btn--gold btn--sm" disabled={save.isPending} onClick={onSave}>
            {t('dashboard.templates.variants.save')}
          </button>
        </div>
      </div>
    </div>,
    // جوه جذر اللوحة عشان متغيّرات الألوان والأزرار تتطبّق
    document.querySelector('.dash-root') ?? document.body,
  )
}
