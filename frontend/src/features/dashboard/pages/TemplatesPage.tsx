import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { appPath } from '@/lib/appPath'

import {
  useDeleteTemplate,
  useImportTemplate,
  useRemoveTemplateCover,
  useSetTemplateCover,
  useTemplatesList,
  useToggleTemplate,
  useUpdateTemplate,
} from '../api'
import type { TemplateRow } from '../types'
import { keepColoursTogether } from '../variantOrder'
import { useConfirm } from '../ui/ConfirmDialog'
import { CoverCropper } from '../ui/CoverCropper'
import { InlineEdit } from '../ui/InlineEdit'
import { useLabels } from '../ui/labels'
import { PageHead, Pill, usePageTitle } from '../ui/page'
import { VariantsDialog } from '../ui/VariantsDialog'
import { QueryState } from '../ui/table'
import { useToast } from '../ui/Toast'

const VISIBILITY_FILTERS = ['all', 'shown', 'hidden'] as const
type VisibilityFilter = (typeof VISIBILITY_FILTERS)[number]

/** قايمة «الإجراءات» بتاعة كارت القالب — بتتقفل بالضغط بره أو Escape أو اختيار رابط. */
function TemplateActionMenu({ template, rows }: { template: TemplateRow; rows: TemplateRow[] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const toggle = useToggleTemplate()
  const remove = useDeleteTemplate()
  const setCover = useSetTemplateCover()
  const removeCover = useRemoveTemplateCover()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const coverInput = useRef<HTMLInputElement>(null)
  const [cropping, setCropping] = useState<File | null>(null)
  const [colors, setColors] = useState(false)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onClick = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function onToggle() {
    toggle.mutate(template.id, {
      onSuccess: (result) =>
        toast.success(
          t(result.isActive ? 'dashboard.templates.shown' : 'dashboard.templates.hiddenDone', {
            name: template.name,
          }),
        ),
      onError: toast.fail,
    })
    setOpen(false)
  }

  function onCoverPicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // نفس الملف يتختار تاني لو فشل الرفع
    if (file) setCropping(file)
  }

  /** الملف جاي من نافذة القص (٣:٤)؛ ما بنقفلهاش إلا لما الرفع ينجح عشان القص مايضيعش. */
  function onCropped(file: File) {
    setCover.mutate(
      { id: template.id, file },
      {
        onSuccess: () => {
          setCropping(null)
          toast.success(t('dashboard.templates.coverSaved', { name: template.name }))
        },
        onError: toast.fail,
      },
    )
  }

  async function onRemoveCover() {
    setOpen(false)
    const message = t('dashboard.templates.confirmRemoveCover', { name: template.name })
    if (!(await confirm({ message, danger: true, confirmLabel: t('dashboard.common.delete') }))) return
    removeCover.mutate(template.id, {
      onSuccess: () => toast.success(t('dashboard.templates.coverRemoved', { name: template.name })),
      onError: toast.fail,
    })
  }

  async function onDelete() {
    setOpen(false)
    const message = t('dashboard.templates.confirmDelete', { name: template.name })
    if (!(await confirm({ message, danger: true, confirmLabel: t('dashboard.common.delete') }))) return
    remove.mutate(template.id, {
      onSuccess: () => toast.success(t('dashboard.templates.deleted', { name: template.name })),
      onError: toast.fail,
    })
  }

  return (
    <div className="tpl-action-menu" ref={root}>
      <button
        className="btn btn--ghost btn--sm tpl-action-trigger"
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        ⋯ <span>{t('dashboard.templates.actions')}</span>
      </button>
      <input
        ref={coverInput}
        type="file"
        accept="image/*"
        hidden
        aria-label={t('dashboard.templates.addCover')}
        onChange={onCoverPicked}
      />
      {cropping && (
        <CoverCropper
          file={cropping}
          onCancel={() => !setCover.isPending && setCropping(null)}
          onDone={onCropped}
        />
      )}
      {colors && <VariantsDialog template={template} rows={rows} onClose={() => setColors(false)} />}
      <div
        className="tpl-action-panel"
        id={panelId}
        hidden={!open}
        role="menu"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) setOpen(false)
        }}
      >
        <Link to={appPath(template.editorUrl)} role="menuitem">
          {t('dashboard.templates.edit')}
        </Link>
        <a href={template.adminUrl} role="menuitem">
          {t('dashboard.templates.editData')}
        </a>
        <a href={template.previewUrl} target="_blank" rel="noopener" role="menuitem">
          {t('dashboard.templates.preview')}
        </a>
        <button
          type="button"
          role="menuitem"
          disabled={setCover.isPending}
          onClick={() => {
            setOpen(false)
            coverInput.current?.click()
          }}
        >
          {template.cover ? t('dashboard.templates.changeCover') : t('dashboard.templates.addCover')}
        </button>
        {template.cover && (
          <button type="button" role="menuitem" onClick={() => void onRemoveCover()}>
            {t('dashboard.templates.removeCover')}
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpen(false)
            setColors(true)
          }}
        >
          {t('dashboard.templates.variants.menu')}
        </button>
        <button type="button" role="menuitem" onClick={onToggle}>
          {template.isActive ? t('dashboard.templates.hide') : t('dashboard.templates.show')}
        </button>
        {!template.uses && (
          <button type="button" role="menuitem" onClick={() => void onDelete()}>
            {t('dashboard.templates.delete')}
          </button>
        )}
      </div>
    </div>
  )
}

/** سطر تحت القالب بيقول هو لون من مين، أو كام لون متجمّع تحته. */
function VariantNote({ template, rows }: { template: TemplateRow; rows: TemplateRow[] }) {
  const { t } = useTranslation()
  const main = rows.find((row) => row.id === template.variantOf)
  const colors = rows.filter((row) => row.variantOf === template.id).length
  if (!main && !colors) return null
  return (
    <span className="tpl-meta tpl-variant">
      <i style={{ background: template.color || undefined }} aria-hidden="true" />
      {main
        ? t('dashboard.templates.variants.of', { name: main.name })
        : t('dashboard.templates.variants.count', { count: colors + 1 })}
    </span>
  )
}

/** مكتبة القوالب + استيراد HTML/ZIP (‎templates/dashboard/templates.html‎). */
export function TemplatesPage() {
  const { t } = useTranslation()
  const labels = useLabels()
  const toast = useToast()
  const { data, isPending, isError } = useTemplatesList()
  const importer = useImportTemplate()
  const update = useUpdateTemplate()
  usePageTitle(t('dashboard.templates.pageTitle'))
  const [visibility, setVisibility] = useState<VisibilityFilter>('all')

  const rows = data?.results
  const counts = useMemo(
    () => ({
      all: rows?.length ?? 0,
      shown: rows?.filter((row) => row.isActive).length ?? 0,
      hidden: rows?.filter((row) => !row.isActive).length ?? 0,
    }),
    [rows],
  )
  const shown = useMemo(
    () =>
      keepColoursTogether(
        (rows ?? [])
          .filter((row) => visibility === 'all' || (visibility === 'shown' ? row.isActive : !row.isActive))
          // الأحدث فوق: الـid بيزيد مع كل قالب جديد، وألوان القالب جنبه في مكانه
          .sort((a, b) => b.id - a.id),
      ),
    [rows, visibility],
  )

  /** حفظ الاسم أو الوصف أو التصنيف من الكارت — الرفض بيتعرض توست والمحرر بيفضل مفتوح. */
  async function saveText(template: TemplateRow, body: { name?: string; description?: string; category?: string }) {
    try {
      const saved = await update.mutateAsync({ id: template.id, body })
      toast.success(t('dashboard.templates.textSaved', { name: saved.name }))
    } catch (error) {
      toast.fail(error)
      throw error
    }
  }

  function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const body = new FormData()
    body.set('file', values.get('file') ?? '')
    body.set('name', String(values.get('name') ?? '').trim())
    body.set('category', String(values.get('category') ?? ''))
    importer.mutate(body, {
      onSuccess: (result) => {
        let message = t('dashboard.templates.imported', {
          name: result.name,
          blocks: result.blocks,
          chars: result.chars,
        })
        if (result.tracks) message += ` ${t('dashboard.templates.importedTracks', { n: result.tracks })}`
        if (result.scripts) message += ` ${t('dashboard.templates.importedScripts', { n: result.scripts })}`
        toast.success(`${message} ${t('dashboard.templates.importedOpen')}`)
        // ملف صغير بيعدّي، بس ننبّه عشان يراجع المعاينة
        if (result.thinContent) toast.warning(t('dashboard.templates.thinContent', { chars: result.chars }))
        form.reset()
      },
      onError: toast.fail,
    })
  }

  return (
    <>
      <PageHead title={t('dashboard.templates.title')}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <Link className="btn btn--gold" to="/dashboard/templates/new">
            {t('dashboard.templates.create')}
          </Link>
          <Link className="btn btn--ghost" to="/dashboard/invitations/new">
            {t('dashboard.common.newInvitation')}
          </Link>
        </div>
      </PageHead>

      <div className="card" style={{ marginBottom: 22 }}>
        <h3 style={{ marginTop: 0 }}>{t('dashboard.templates.howTitle')}</h3>
        <p className="muted" style={{ margin: 0 }}>
          <Trans i18nKey="dashboard.templates.howBody" components={{ strong: <strong /> }} />
        </p>
      </div>

      <div className="card" style={{ marginBottom: 22 }}>
        <h3 style={{ marginTop: 0 }}>{t('dashboard.templates.importTitle')}</h3>
        <p className="muted" style={{ fontSize: 13.5 }}>
          <Trans i18nKey="dashboard.templates.importBody" components={{ code: <code /> }} />
        </p>
        <p
          className="muted"
          style={{ fontSize: 13, borderInlineStart: '3px solid var(--accent)', paddingInlineStart: 10 }}
        >
          <Trans i18nKey="dashboard.templates.importLimits" components={{ strong: <strong /> }} />
        </p>
        <form className="toolbar tpl-import" onSubmit={onImport}>
          <input type="file" name="file" required accept=".html,.htm,.zip,text/html,application/zip" />
          <input
            type="text"
            name="name"
            placeholder={t('dashboard.templates.importName')}
            maxLength={120}
          />
          <select name="category" defaultValue="none">
            {data?.categories.map((category) => (
              <option key={category.value} value={category.value}>
                {labels.category(category.value, category.label)}
              </option>
            ))}
          </select>
          <button className="btn btn--gold btn--sm" type="submit" disabled={importer.isPending}>
            {importer.isPending ? t('dashboard.templates.importing') : t('dashboard.templates.import')}
          </button>
        </form>
      </div>

      <div className="toolbar" style={{ alignItems: 'center' }}>
        <div className="image-filters" role="group" aria-label={t('dashboard.templates.filtersLabel')}>
          {VISIBILITY_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              className={visibility === value ? 'btn btn--sm btn--gold' : 'btn btn--sm btn--ghost'}
              aria-pressed={visibility === value}
              onClick={() => setVisibility(value)}
            >
              {t(`dashboard.templates.filters.${value}`)}
              {data && ` (${counts[value]})`}
            </button>
          ))}
        </div>
      </div>

      <QueryState loading={isPending} error={isError} />
      {data && (
        <div className="grid grid--4 grid--gallery grid--admin-5">
          {shown.map((template) => (
            <article className="tpl-card" key={template.id}>
              {/* الضغط على الصورة بيفتح المحرر على طول */}
              <Link
                to={appPath(template.editorUrl)}
                className="tpl-cover"
                style={template.cover ? { backgroundImage: `url('${template.cover}')` } : undefined}
                aria-label={template.name}
              >
                {!template.cover && template.name.slice(0, 1)}
                {(!template.isActive || template.blocks === 0) && (
                  <div className="tpl-badges">
                    {!template.isActive && <Pill kind="archived">{t('dashboard.common.hidden')}</Pill>}
                    {template.blocks === 0 && <Pill kind="archived">{t('dashboard.templates.empty')}</Pill>}
                  </div>
                )}
              </Link>
              <div className="tpl-body">
                <h3>
                  <InlineEdit
                    value={template.name}
                    label={t('dashboard.templates.editName')}
                    maxLength={120}
                    required
                    onSave={(name) => saveText(template, { name })}
                  />
                </h3>
                <InlineEdit
                  className="tpl-desc"
                  value={template.description}
                  label={t('dashboard.templates.editDescription')}
                  placeholder={t('dashboard.templates.addDescription')}
                  multiline
                  onSave={(description) => saveText(template, { description })}
                />
                <span className="tpl-meta" title={labels.source(template.source, template.sourceLabel)}>
                  {t('dashboard.templates.meta', { blocks: template.blocks, uses: template.uses })}
                </span>
                <VariantNote template={template} rows={data.results} />
                <div className="tpl-foot">
                  <select
                    className="tpl-category"
                    aria-label={t('dashboard.templates.category')}
                    value={template.category}
                    disabled={update.isPending}
                    onChange={(event) => void saveText(template, { category: event.target.value }).catch(() => {})}
                  >
                    {data.categories.map((category) => (
                      <option key={category.value} value={category.value}>
                        {labels.category(category.value, category.label)}
                      </option>
                    ))}
                  </select>
                  <TemplateActionMenu template={template} rows={data.results} />
                </div>
              </div>
            </article>
          ))}
          {shown.length === 0 && (
            <p className="empty">
              {data.results.length === 0 ? t('dashboard.templates.none') : t('dashboard.templates.noneFiltered')}
            </p>
          )}
        </div>
      )}
    </>
  )
}
