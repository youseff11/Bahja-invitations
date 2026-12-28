import { useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/api/client'

import { useEditor } from '../store'
import type { AssetKind, AssetRow, IntroRow, MusicRow } from '../types'
import { useEditorUi } from '../ui'
import { bulkDeleteAssets, deleteAsset, fetchAssets, renameTrack, uploadAsset, type DeletableKind } from './api'
import { ALL_MUSIC, filterMusic, isFiltering, type MusicFilter } from './musicFilter'
import { errorText } from './errors'
import { Modal } from './Modal'
import { MusicFilterBar } from './MusicFilterBar'
import { cssUrl, realThumb } from './util'
import { makeClientVideoThumbnail, waitForFrame } from './video'

/** اللي بيرجع للحقل مع الرابط: غلاف الفيديو (بيضبط ‎intro_poster‎ لما الحقل يكون فيديو الافتتاحية). */
export interface PickMeta {
  poster?: string
  thumb?: string
}
export type PickHandler = (url: string, meta: PickMeta) => void

const ACCEPT: Record<AssetKind, string> = {
  image: 'image/*',
  video: 'video/mp4,video/webm,video/*',
  audio: 'audio/*',
}

type UsageFilter = 'all' | 'used' | 'unused'

interface Upload {
  key: number
  name: string
  progress: number
  error: string
}

// ---------------------------------------------------------------- مكتبة مشتركة (موسيقى / افتتاحيات)
type LibraryItem = (MusicRow | IntroRow) & { poster?: string; seconds?: number; createdAt?: string }

/** خانة تعديل اسم الأغنية مكان صفها: Enter أو «حفظ» بيحفظ، وEsc بيلغي من غير ما يقفل النافذة. */
function TrackNameForm({ track, onDone }: { track: LibraryItem; onDone: () => void }) {
  const { t } = useTranslation()
  const ui = useEditorUi()
  const renameMusic = useEditor((s) => s.renameMusic)
  const [name, setName] = useState(track.name)
  const [saving, setSaving] = useState(false)
  const clean = name.trim()

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!clean || saving) return
    if (clean === track.name) return onDone()
    setSaving(true)
    try {
      const saved = await renameTrack(track.id, clean)
      renameMusic(track.id, saved.name)
      ui.toast(t('editorAssets.toast.renamed', { name: saved.name }), 'ok')
      onDone()
    } catch (error) {
      ui.toast(errorText(error, t, 'editorAssets.errors.rename'), 'error')
      setSaving(false)
    }
  }

  return (
    <form className="ed-track" onSubmit={(event) => void save(event)}>
      <input
        className="ed-input ed-track-name"
        dir="auto"
        autoFocus
        maxLength={120}
        value={name}
        aria-label={t('editorAssets.audio.name')}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          event.nativeEvent.stopImmediatePropagation()
          onDone()
        }}
      />
      <button type="submit" className="ed-btn ed-btn--primary ed-btn--sm" disabled={!clean || saving}>
        {t('editorAssets.save')}
      </button>
      <button type="button" className="ed-btn ed-btn--sm" disabled={saving} onClick={onDone}>
        {t('editorAssets.cancel')}
      </button>
    </form>
  )
}

function LibraryRow({ item, kind, onPick }: { item: LibraryItem; kind: 'audio' | 'video'; onPick: PickHandler }) {
  const { t, i18n } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  const choose = async () => {
    if (kind === 'audio') return onPick(item.url, {})
    // لو الافتتاحية مالهاش غلاف محفوظ: نخلّي أول فريم هو الغلاف (بيتعرض ملء الشاشة)
    setBusy(true)
    const poster = item.poster || (video.current ? await waitForFrame(video.current) : '')
    setBusy(false)
    onPick(item.url, { poster, thumb: poster })
  }

  if (editing) return <TrackNameForm track={item} onDone={() => setEditing(false)} />
  return (
    <div className="ed-track">
      <div className="ed-track-main">
        <button type="button" className="ed-track-pick" title={item.note || item.name} disabled={busy} onClick={() => void choose()}>
          {item.name}
          {item.seconds ? ` · ${Math.round(item.seconds)}s` : ''}
        </button>
        {item.createdAt && (
          <time className="ed-track-date" dateTime={item.createdAt} title={t('editorAssets.audio.addedOn')}>
            {new Date(item.createdAt).toLocaleDateString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </time>
        )}
      </div>
      {kind === 'audio' ? (
        <>
          <button
            type="button"
            className="ed-btn ed-btn--icon"
            title={t('editorAssets.audio.rename')}
            aria-label={t('editorAssets.audio.renameOne', { name: item.name })}
            onClick={() => setEditing(true)}
          >
            ✎
          </button>
          <audio src={item.url} controls preload="none" />
        </>
      ) : (
        <video
          ref={video}
          src={item.url}
          poster={item.poster || undefined}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          disablePictureInPicture
        />
      )}
    </div>
  )
}

/** ‎ownOnly‎: سطر «أو ارفع ملفاً لهذه الدعوة» اللي تحت المكتبة المشتركة (الموسيقى بس — الفيديو ليه تبويب لوحده). */
function SharedLibrary({ kind, onPick, ownOnly = true, filter = ALL_MUSIC }: { kind: 'audio' | 'video'; onPick: PickHandler; ownOnly?: boolean; filter?: MusicFilter }) {
  const { t } = useTranslation()
  const all = useEditor((s) => (kind === 'audio' ? s.lib.music : s.lib.intros)) as LibraryItem[]
  const items = filterMusic(all, filter)
  if (!items.length) return kind === 'audio' ? null : <p className="ed-empty">{t('editorAssets.video.introsEmpty')}</p>
  return (
    <div className="ed-lib">
      <p className="ed-lib-label">{t(`editorAssets.${kind}.shared`)}</p>
      {items.map((item) => (
        <LibraryRow key={item.id} item={item} kind={kind} onPick={onPick} />
      ))}
      {ownOnly && <p className="ed-lib-label">{t('editorAssets.ownOnly')}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- مصدر الفيديو
type VideoSource = 'library' | 'intros'

/** أول خطوة لما حقل فيديو يفتح المكتبة: من مكتبة الفيديوهات ولا من قايمة الافتتاحيات؟ */
function SourceChooser({ libraryCount, introsCount, onChoose }: { libraryCount: number; introsCount: number; onChoose: (source: VideoSource) => void }) {
  const { t } = useTranslation()
  return (
    <div className="ed-source">
      <p className="ed-lib-label">{t('editorAssets.video.chooseTitle')}</p>
      {([['library', libraryCount], ['intros', introsCount]] as const).map(([source, count]) => (
        <button key={source} type="button" className="ed-source-card" onClick={() => onChoose(source)}>
          <strong>{t(`editorAssets.video.source.${source}`)}</strong>
          <span>{t(`editorAssets.video.source.${source}Hint`)}</span>
          <em>{t('editorAssets.video.source.count', { count })}</em>
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- بطاقة أصل
interface TileProps {
  asset: AssetRow
  checked: boolean
  deleting: boolean
  onToggle: (id: number) => void
  onPick: (asset: AssetRow) => void
  onDelete: (asset: AssetRow) => void
}

function AssetTile({ asset, checked, deleting, onToggle, onPick, onDelete }: TileProps) {
  const { t } = useTranslation()
  const thumb = realThumb(asset)
  const classes = ['ed-asset']
  let style: CSSProperties | undefined
  let inner = null
  if (asset.kind === 'image') {
    style = cssUrl(asset.thumb || asset.url)
  } else if (asset.kind === 'video' && thumb) {
    classes.push('ed-asset--video-thumb')
    style = cssUrl(thumb)
    inner = <span className="ed-asset-name">{asset.name}</span>
  } else if (asset.kind === 'video') {
    // فيديو قديم من غير مصغّرة: المتصفح بيعرض أول فريم
    classes.push('ed-asset--file', 'ed-asset--video-preview')
    inner = (
      <>
        <video src={`${asset.url}#t=0.01`} muted playsInline preload="metadata" aria-hidden="true" disablePictureInPicture />
        <span className="ed-asset-name">{asset.name}</span>
      </>
    )
  } else {
    classes.push('ed-asset--file')
    inner = (
      <>
        <span className="ed-asset-ico">♪</span>
        <span className="ed-asset-name">{asset.name}</span>
      </>
    )
  }
  const deletable = asset.kind !== 'audio'

  return (
    <div className={`ed-asset-wrap${checked ? ' is-selected' : ''}`} data-asset-id={asset.id}>
      <button type="button" className={classes.join(' ')} style={style} title={asset.name} onClick={() => onPick(asset)}>
        {inner}
      </button>
      {asset.used && (
        <span className="ed-asset-used" title={t('editorAssets.usedHint')}>
          {t('editorAssets.used')}
        </span>
      )}
      {deletable && (
        <input
          type="checkbox"
          className="ed-asset-check"
          checked={checked}
          disabled={asset.used}
          title={t('editorAssets.selectForDelete')}
          aria-label={t('editorAssets.select', { name: asset.name })}
          onChange={() => onToggle(asset.id)}
        />
      )}
      {deletable && !asset.used && (
        <button
          type="button"
          className="ed-asset-delete"
          disabled={deleting}
          title={t(`editorAssets.${asset.kind}.deleteOne`)}
          aria-label={t(`editorAssets.${asset.kind}.deleteOne`)}
          onClick={() => onDelete(asset)}
        >
          ×
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- النافذة
interface Props {
  kind: AssetKind
  /** لما النافذة بتتفتح من حقل: الاختيار (أو أول رفع ناجح) بيرجع الرابط ويقفل النافذة */
  onPick?: PickHandler
  onClose: () => void
}

/** مكتبة الأصول: شبكة بفلتر الاستخدام، رفع بتقدّم، اختيار متعدد وحذف جماعي، ومكتبات الموسيقى/الافتتاحيات المشتركة. */
export function AssetLibrary({ kind, onPick, onClose }: Props) {
  const { t } = useTranslation()
  const ui = useEditorUi()
  const mode = useEditor((s) => s.mode)
  const id = useEditor((s) => s.id)
  const all = useEditor((s) => s.lib.assets)
  const addAsset = useEditor((s) => s.addAsset)
  const addMusic = useEditor((s) => s.addMusic)
  const removeAssets = useEditor((s) => s.removeAssets)
  const setAssets = useEditor((s) => s.setAssets)

  // فيديو: الخطوة الأولى اختيار المصدر (مكتبة الفيديوهات / الافتتاحيات)؛ باقي الأنواع على المكتبة مباشرة
  const [source, setSource] = useState<VideoSource | null>(kind === 'video' ? null : 'library')
  const introsCount = useEditor((s) => s.lib.intros.length)
  const music = useEditor((s) => s.lib.music)
  const [musicFilter, setMusicFilter] = useState<MusicFilter>(ALL_MUSIC)
  const [usage, setUsage] = useState<UsageFilter>('all')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [uploads, setUploads] = useState<Upload[]>([])
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const counter = useRef(0)

  let rows = all.filter((a) => a.kind === kind)
  if (kind === 'image' && usage !== 'all') rows = rows.filter((a) => (usage === 'used' ? a.used : !a.used))
  // البحث والتاريخ بيمشوا على المكتبة المشتركة وعلى الملفات المرفوعة للدعوة مع بعض
  const filtering = kind === 'audio' && isFiltering(musicFilter)
  const hasSongs = kind === 'audio' && (music.length > 0 || rows.length > 0)
  if (filtering) rows = filterMusic(rows, musicFilter)
  const found = filtering ? filterMusic(music, musicFilter).length + rows.length : 0
  const canDelete = kind !== 'audio'
  const allSelected = rows.length > 0 && rows.every((a) => selected.has(a.id))
  // «تحديد الكل» للفيديو أو الصور غير المستخدمة بس — عشان ماحدش يحدد كل المكتبة بالغلط
  const showSelectAll = kind === 'video' || (kind === 'image' && usage === 'unused')

  const finish: PickHandler = (url, meta) => {
    onPick?.(url, meta)
    onClose()
  }

  const refresh = () =>
    fetchAssets(mode, id)
      .then((res) => setAssets(res.assets))
      .catch(() => undefined)

  const uploadFiles = async (files: File[]) => {
    // الرفع بيروح لمكتبة الفيديوهات — نعرضها عشان الملف الجديد يبان
    setSource('library')
    let picked = false
    for (const file of files) {
      const key = ++counter.current
      const patch = (change: Partial<Upload>) =>
        setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)))
      setUploads((list) => [...list, { key, name: file.name, progress: 0, error: '' }])
      try {
        const thumb = await makeClientVideoThumbnail(file)
        const asset = await uploadAsset(mode, id, file, thumb, (progress) => patch({ progress }))
        addAsset(asset)
        if (asset.musicTrack) addMusic(asset.musicTrack)
        setUploads((list) => list.filter((u) => u.key !== key))
        ui.toast(t(asset.musicTrack ? 'editorAssets.toast.uploadedToMusic' : 'editorAssets.toast.uploaded', { name: asset.name }), 'ok')
        if (onPick && !picked && asset.kind === kind) {
          picked = true
          finish(asset.url, { poster: realThumb(asset), thumb: realThumb(asset) })
        }
      } catch (error) {
        const message = errorText(error, t, 'editorAssets.errors.upload')
        patch({ error: message })
        ui.toast(message, 'error')
      }
    }
  }

  const onFiles = (list: FileList | null) => {
    if (list?.length) void uploadFiles(Array.from(list))
    if (input.current) input.current.value = ''
  }

  const toggle = (assetId: number) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(assetId)) next.add(assetId)
      return next
    })

  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(rows.filter((a) => !a.used).map((a) => a.id)))

  const onFailedDelete = (error: unknown) => {
    ui.toast(errorText(error, t, 'editorAssets.errors.delete'), 'error')
    // 409 = الأصل بقى مستخدم من بعد ما القايمة اتحمّلت: نحدّث علامات «مستخدم»
    if (error instanceof ApiError && error.status === 409) void refresh()
  }

  const deleteOne = async (asset: AssetRow) => {
    if (!(await ui.confirm(t(`editorAssets.${asset.kind}.confirmOne`), { danger: true }))) return
    setDeleting(asset.id)
    try {
      await deleteAsset(mode, id, asset.id, asset.kind as DeletableKind)
      removeAssets([asset.id])
      setSelected((current) => new Set([...current].filter((x) => x !== asset.id)))
      ui.toast(t('editorAssets.toast.deleted'), 'ok')
    } catch (error) {
      onFailedDelete(error)
    } finally {
      setDeleting(null)
    }
  }

  const deleteSelected = async () => {
    const ids = [...selected]
    if (!ids.length || !canDelete) return
    if (!(await ui.confirm(t(`editorAssets.${kind}.confirmMany`, { count: ids.length }), { danger: true }))) return
    setBusy(true)
    try {
      const res = await bulkDeleteAssets(mode, id, ids, kind as DeletableKind)
      removeAssets(res.deleted)
      setSelected(new Set())
      ui.toast(t('editorAssets.toast.deletedMany'), 'ok')
    } catch (error) {
      onFailedDelete(error)
    } finally {
      setBusy(false)
    }
  }

  const title = t(`editorAssets.${kind}.title`)
  return (
    <Modal library label={title} onClose={onClose}>
      <h3>{title}</h3>
      <p>{t(`editorAssets.${kind}.hint`)}</p>
      <div className="ed-modal-actions ed-modal-actions--top">
        <button type="button" className="ed-btn ed-btn--primary" onClick={() => input.current?.click()}>
          {t('editorAssets.upload')}
        </button>
        <button type="button" className="ed-btn" onClick={onClose}>
          {t('editorAssets.close')}
        </button>
      </div>
      <input ref={input} type="file" accept={ACCEPT[kind]} multiple hidden data-testid="asset-file-input" onChange={(e) => onFiles(e.target.files)} />

      {uploads.length > 0 && (
        <ul className="ed-uploads" aria-live="polite">
          {uploads.map((upload) => (
            <li key={upload.key} className={upload.error ? 'is-error' : undefined}>
              <span className="ed-upload-name">{upload.name}</span>
              {upload.error ? (
                <>
                  <span className="ed-upload-error">{upload.error}</span>
                  <button type="button" className="ed-icon-btn" aria-label={t('editorAssets.dismiss')} onClick={() => setUploads((list) => list.filter((u) => u.key !== upload.key))}>
                    ✕
                  </button>
                </>
              ) : (
                <progress max={1} value={upload.progress} aria-label={t('editorAssets.uploading', { name: upload.name })} />
              )}
            </li>
          ))}
        </ul>
      )}

      {hasSongs && <MusicFilterBar value={musicFilter} found={found} onChange={setMusicFilter} />}

      <div
        className="ed-asset-scroll"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          onFiles(e.dataTransfer.files)
        }}
      >
        {kind === 'video' && source === null && (
          <SourceChooser
            libraryCount={rows.length}
            introsCount={introsCount}
            onChoose={(next) => setSource(next)}
          />
        )}
        {kind === 'video' && source !== null && (
          <div className="ed-seg ed-source-tabs" role="tablist" aria-label={t('editorAssets.video.chooseTitle')}>
            {(['library', 'intros'] as const).map((tab) => (
              <button key={tab} type="button" role="tab" aria-selected={source === tab} className={source === tab ? 'is-active' : undefined} onClick={() => setSource(tab)}>
                {t(`editorAssets.video.source.${tab}`)}
              </button>
            ))}
          </div>
        )}
        {kind === 'audio' && <SharedLibrary kind="audio" onPick={finish} filter={musicFilter} ownOnly={!filtering || rows.length > 0} />}
        {kind === 'video' && source === 'intros' && <SharedLibrary kind="video" onPick={finish} ownOnly={false} />}
        {source === 'library' && !(filtering && rows.length === 0 && found > 0) && (
          <div className="ed-assets">
            {kind === 'image' && (
              <select
                className="ed-asset-filter"
                aria-label={t('editorAssets.filter.label')}
                value={usage}
                onChange={(e) => {
                  setUsage(e.target.value as UsageFilter)
                  setSelected(new Set())
                }}
              >
                <option value="all">{t('editorAssets.filter.all')}</option>
                <option value="used">{t('editorAssets.filter.used')}</option>
                <option value="unused">{t('editorAssets.filter.unused')}</option>
              </select>
            )}
            {canDelete && (
              <div className="ed-asset-bulk">
                <span className="ed-asset-bulk-count">
                  {selected.size ? t(`editorAssets.${kind}.selected`, { count: selected.size }) : t('editorAssets.noneSelected')}
                </span>
                {showSelectAll && (
                  <button type="button" className="ed-btn ed-btn--sm" onClick={toggleAll}>
                    {allSelected ? t('editorAssets.deselectAll') : t('editorAssets.selectAll')}
                  </button>
                )}
                <button type="button" className="ed-btn ed-btn--sm ed-btn--danger" disabled={!selected.size || busy} onClick={() => void deleteSelected()}>
                  {t('editorAssets.deleteSelected')}
                </button>
              </div>
            )}
            {rows.length === 0 ? (
              <p className="ed-empty">{t(filtering ? 'editorAssets.audio.noMatch' : `editorAssets.${kind}.empty`)}</p>
            ) : (
              rows.map((asset) => (
                <AssetTile
                  key={asset.id}
                  asset={asset}
                  checked={selected.has(asset.id)}
                  deleting={deleting === asset.id}
                  onToggle={toggle}
                  onPick={(a) => finish(a.url, { poster: realThumb(a), thumb: realThumb(a) })}
                  onDelete={(a) => void deleteOne(a)}
                />
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
