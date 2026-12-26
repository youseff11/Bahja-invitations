import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { ApiError } from '@/api/client'
import type { SiteInfo } from '@/api/types'
import { copyText } from '@/features/editor/panels/slug'
import { warmPreview } from '@/features/invite/previewPrefetch'
import { useHistoryState } from '@/lib/useHistoryState'
import { ColorSwatches } from '../ColorSwatches'
import { pick, useLang } from '../text'
import { groupTemplates, swatchStyle } from '../variants'
import { DynamicIsland } from './DynamicIsland'
import { PhoneHints } from './PhoneHints'
import type { ComposeTemplate, PublicTemplate } from '../types'

/**
 * عرض القوالب في الرئيسية (لما الأدمن يختار «تلفون بيشغّل القالب»):
 * تلفون بيشغّل معاينة القالب الحقيقية نفسها (iframe متصغّر من ‎390×720‎ — مقاس المتصفح
 * على التلفون بعد شريط العنوان، فكل قسم بيملا الشاشة زي ما الضيف بيشوفه)،
 * وجنبه اسم القالب وأزراره وكروت كل القوالب للاختيار.
 * القوالب: كلها دايمًا — اللي الأدمن رتّبها (‎compose‎) الأول، والباقي بعدها بترتيب المعرض.
 */

const PHONE_W = 390
const PHONE_H = 720
/** أزرار المعاينة اللي بتخرّج برّه (رجوع، نسخ الرابط، شريط التواصل، التمرير التلقائي) بتستخبى جوه التلفون بس */
const HIDE_IN_PHONE =
  '.lb-back,.lb-share-fab,.lb-cta,.lb-autoscroll,.lb-music{display:none!important}' +
  // زرار المزيكا مستخبي: المشغّل بقى في الـ Dynamic Island (DynamicIsland.tsx)
  'html{scrollbar-width:none;-webkit-tap-highlight-color:transparent}html::-webkit-scrollbar{display:none}' +
  // المسافة اللي المعاينة بتسيبها تحت عشان شريط التواصل — الشريط مستخبي هنا، فآخر حاجة تبقى «صُممت بواسطة بهجة»
  '.lb-doc .lb-stage{margin-block-end:0!important}' +
  '.lb-doc .lb-music,.lb-doc .lb-autoscroll{inset-block-end:18px!important}.lb-doc .lb-intro-play{translate:none!important}'

const previewPath = (slug: string) => `/templates/${slug}/preview/`

interface Props {
  site: SiteInfo
  templates: PublicTemplate[] | undefined
  chosen: ComposeTemplate[] | undefined
  error: unknown
}

export function TemplatesShowcase({ site, templates, chosen, error }: Props) {
  const { t } = useTranslation()
  const lang = useLang()
  const all = templates ?? []
  const picked = (chosen ?? []).map((c) => all.find((tpl) => tpl.slug === c.slug)).filter(Boolean) as PublicTemplate[]
  // كل القوالب المفعّلة بتظهر دايمًا: اللي الأدمن اختارها الأول بترتيبه، والباقي بعدها بترتيب المعرض
  // ألوان نفس التصميم كارت واحد، والعميل بيبدّل بينها من دواير الألوان
  const list = groupTemplates([...picked, ...all.filter((tpl) => !picked.includes(tpl))])

  // محفوظ في خانة التاريخ: الرجوع من المعاينة الكاملة بيلاقي نفس القالب
  const [stored, setStored] = useHistoryState('showcaseTemplate', '')
  const [near, setNear] = useState(false)
  const [loading, setLoading] = useState(true)
  const [scale, setScale] = useState(0.7)
  const [loaded, setLoaded] = useState(0)
  const section = useRef<HTMLElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const rail = useRef<HTMLDivElement>(null)

  const index = Math.max(
    0,
    list.findIndex((group) => group.members.some((tpl) => tpl.slug === stored)),
  )
  const group = list[index]
  const current = group && (group.members.find((tpl) => tpl.slug === stored) ?? group.main)

  // المعاينة بتتحمّل بس لما القسم يقرب من الشاشة
  useEffect(() => {
    const el = section.current
    if (!el || near) return
    if (!('IntersectionObserver' in window)) {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '500px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [list.length, near])

  // القالب بيترسم على ٣٩٠×٧٢٠ وبيتصغّر على عرض شاشة التلفون
  useEffect(() => {
    const el = screen.current
    if (!el) return
    const fit = () => el.clientWidth && setScale(el.clientWidth / PHONE_W)
    fit()
    const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [list.length])

  // الكارت المختار يفضل باين في الشريط (على التلفون الشريط بيتسحب بالعرض)
  useEffect(() => {
    const box = rail.current
    const card = box?.querySelector<HTMLElement>('.sc-card.is-active')
    if (!box || !card || box.scrollWidth <= box.clientWidth) return
    box.scrollTo({
      left: card.offsetLeft - (box.clientWidth - card.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [current?.slug])

  // على التلفون الكروت شريط بيتسحب: بنعرف فيه حاجة مستخبية يمين/شمال عشان الأطراف تبهت
  // والأسهم تظهر، وشريط تقدّم صغير تحته. (حسابات فيزيائية: RTL في كروم scrollLeft بيبقى سالب)
  const [edges, setEdges] = useState({
    left: false,
    right: false,
    thumb: 1,
    at: 0,
  })
  useEffect(() => {
    const box = rail.current
    if (!box) return
    const measure = () => {
      const max = box.scrollWidth - box.clientWidth
      if (max <= 4) return setEdges({ left: false, right: false, thumb: 1, at: 0 })
      const rtl = getComputedStyle(box).direction === 'rtl'
      const fromStart = Math.min(max, Math.abs(box.scrollLeft))
      const hiddenStart = fromStart > 4
      const hiddenEnd = fromStart < max - 4
      setEdges({
        left: rtl ? hiddenEnd : hiddenStart,
        right: rtl ? hiddenStart : hiddenEnd,
        thumb: box.clientWidth / box.scrollWidth,
        at: fromStart / max,
      })
    }
    measure()
    box.addEventListener('scroll', measure, { passive: true })
    const ro = 'ResizeObserver' in window ? new ResizeObserver(measure) : null
    ro?.observe(box)
    return () => {
      box.removeEventListener('scroll', measure)
      ro?.disconnect()
    }
  }, [list.length])

  // أول ما الشريط يبان: يتزق شوية لقدّام ويرجع، عشان الزائر يفهم إنه بيتسحب
  const nudged = useRef(false)
  useEffect(() => {
    const box = rail.current
    if (!near || nudged.current || !box || box.scrollWidth - box.clientWidth <= 4) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    nudged.current = true
    const forward = getComputedStyle(box).direction === 'rtl' ? -1 : 1
    let back = 0
    const go = window.setTimeout(() => {
      box.scrollBy({ left: forward * 90, behavior: 'smooth' })
      back = window.setTimeout(() => box.scrollBy({ left: -forward * 90, behavior: 'smooth' }), 650)
    }, 900)
    return () => {
      window.clearTimeout(go)
      window.clearTimeout(back)
    }
  }, [near, list.length])

  // ضغطة مطوّلة على كارت = نسخ لينك القالب. النسخ بيحصل لحظة رفع الصباع (سفاري على الآيفون
  // بيرفض الكتابة في الحافظة برّه حدث لمس، فمايتعملش من جوّه التايمر)؛ التايمر بيجهّز بس.
  const press = useRef<{ slug: string; x: number; y: number; timer: number; armed: boolean } | null>(null)
  const swallowClick = useRef(false)
  const [armed, setArmed] = useState('')
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('')
  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(''), 2200)
    return () => window.clearTimeout(id)
  }, [copied])

  function endPress() {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
    setArmed('')
  }
  function startPress(event: ReactPointerEvent, slug: string) {
    if (event.button !== 0) return
    endPress()
    const timer = window.setTimeout(() => {
      if (!press.current) return
      press.current.armed = true
      setArmed(slug)
      navigator.vibrate?.(18)
    }, 480)
    press.current = { slug, x: event.clientX, y: event.clientY, timer, armed: false }
  }
  function movePress(event: ReactPointerEvent) {
    const p = press.current
    if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) endPress()
  }
  function releasePress() {
    const p = press.current
    endPress()
    if (!p?.armed) return
    swallowClick.current = true // الضغطة المطوّلة مش اختيار للقالب
    void copyText(window.location.origin + previewPath(p.slug)).then((ok) => setCopied(ok ? 'ok' : 'fail'))
  }

  const slide = (dir: -1 | 1) => {
    const box = rail.current
    if (box) box.scrollBy({ left: dir * box.clientWidth * 0.75, behavior: 'smooth' })
  }

  const failure = !!error && (
    <p className="empty" role="alert">
      {error instanceof ApiError && error.message ? error.message : t('public.loadError')}
    </p>
  )

  function choose(slug: string) {
    if (slug === current?.slug) return
    setLoading(true)
    setStored(slug)
  }
  const step = (by: number) => list.length && choose(list[(index + by + list.length) % list.length].main.slug)

  function onFrameLoad() {
    setLoading(false)
    setLoaded((n) => n + 1)
    try {
      const doc = frame.current?.contentDocument
      if (doc && !doc.getElementById('bahja-phone-hide')) {
        const style = doc.createElement('style')
        style.id = 'bahja-phone-hide'
        style.textContent = HIDE_IN_PHONE
        doc.head.appendChild(style)
      }
    } catch {
      /* نفس الموقع دايمًا — لو حصل أي حاجة المعاينة بتفضل شغّالة بأزرارها */
    }
  }

  const nameOf = (tpl: PublicTemplate) => pick(lang, tpl.name, tpl.nameEn)
  const name = current ? nameOf(current) : ''
  // في رسالة الواتساب: اسم اللون مع القالب عشان الطلب يوصل واضح
  const colorName = current && group.members.length > 1 ? pick(lang, current.colorName ?? '', current.colorNameEn ?? '') : ''
  const description = current ? pick(lang, current.description, current.descriptionEn) : ''
  const orderUrl =
    current && site.whatsapp.base
      ? `${site.whatsapp.base}?text=${encodeURIComponent(t('public.showcase.orderMessage', { name: colorName ? `${name} (${colorName})` : name }))}`
      : ''

  return (
    <section className="section section--showcase" id="templates" ref={section}>
      <div className="wrap">
        <div className="section-head" data-reveal>
          <p className="eyebrow">{t('public.showcase.eyebrow')}</p>
          <h2>{t('public.showcase.title')}</h2>
          <p>{t('public.showcase.sub')}</p>
        </div>

        {failure}
        {current && (
          <div className="sc" data-reveal>
            <div className="sc-stage">
              <button
                type="button"
                className="sc-arrow sc-arrow--prev"
                onClick={() => step(-1)}
                aria-label={t('public.showcase.prev')}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
              <div className="sc-phone">
                <DynamicIsland key={current.slug} frame={frame} loaded={loaded} cover={current.cover} name={name} />
                <div className="sc-screen" ref={screen}>
                  {near && (
                    <iframe
                      key={current.slug}
                      ref={frame}
                      className="sc-frame"
                      src={previewPath(current.slug)}
                      title={name}
                      onLoad={onFrameLoad}
                      style={{
                        width: PHONE_W,
                        height: PHONE_H,
                        transform: `scale(${scale})`,
                      }}
                    />
                  )}
                  <PhoneHints frame={frame} loaded={loaded} slug={current.slug} />
                  <div className={'sc-loading' + (loading ? ' is-on' : '')} aria-hidden="true">
                    {/* الغلاف مربّع: بيظهر كامل في النص فوق نسخة منه مغبّشة مالية الشاشة */}
                    {current.cover && <img className="sc-loading-bg" src={current.cover} alt="" />}
                    {current.cover && <img className="sc-loading-fg" src={current.cover} alt="" />}
                    <span className="sc-spin" />
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="sc-arrow sc-arrow--next"
                onClick={() => step(1)}
                aria-label={t('public.showcase.next')}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <p className="sc-tip">{t('public.showcase.tip')}</p>
            </div>

            <div className="sc-panel">
              <div className="sc-info" aria-live="polite">
                <p className="sc-count">
                  {String(index + 1).padStart(2, '0')} <span>/ {String(list.length).padStart(2, '0')}</span>
                </p>
                <h3 className="sc-name">{nameOf(group.main)}</h3>
                {current.category !== 'none' && current.categoryLabel && (
                  <p className="sc-cat">{current.categoryLabel}</p>
                )}
                {description && <p className="sc-desc">{description}</p>}
              </div>

              <ColorSwatches
                className="sc-swatches"
                members={group.members}
                current={current}
                onPick={(tpl) => choose(tpl.slug)}
              />

              {/* على الكمبيوتر تحت الاسم، وعلى التلفون تحت التلفون على طول */}
              <div className="sc-actions">
                {orderUrl && (
                  <a className="btn btn--gold" href={orderUrl} target="_blank" rel="noopener">
                    {t('public.showcase.order')}
                  </a>
                )}
                <Link
                  className="btn btn--ghost"
                  to={previewPath(current.slug)}
                  onPointerEnter={() => warmPreview(current.slug)}
                  onFocus={() => warmPreview(current.slug)}
                >
                  {t('public.showcase.open')}
                </Link>
              </div>

              <p className="sc-hold-hint">{t('public.showcase.holdHint')}</p>
              <div className={'sc-rail-wrap' + (edges.left ? ' is-left' : '') + (edges.right ? ' is-right' : '')}>
                <div className="sc-rail" ref={rail} role="listbox" aria-label={t('public.showcase.pick')}>
                  {list.map(({ key, main, members }) => {
                    const on = key === group.key
                    const tpl = on ? current : main
                    return (
                      <button
                        key={key}
                        type="button"
                        role="option"
                        aria-selected={on}
                        className={'sc-card' + (on ? ' is-active' : '') + (armed === tpl.slug ? ' is-armed' : '')}
                        onClick={() => {
                          if (swallowClick.current) {
                            swallowClick.current = false
                            return
                          }
                          choose(tpl.slug)
                        }}
                        onPointerEnter={() => warmPreview(tpl.slug)}
                        onPointerDown={(event) => startPress(event, tpl.slug)}
                        onPointerMove={movePress}
                        onPointerUp={releasePress}
                        onPointerCancel={endPress}
                        onPointerLeave={endPress}
                        onContextMenu={(event) => press.current && event.preventDefault()}
                      >
                        <span className="sc-card-img">
                          {tpl.cover ? (
                            <img src={tpl.cover} alt="" loading="lazy" />
                          ) : (
                            <span className="sc-card-ph">{nameOf(tpl).charAt(0)}</span>
                          )}
                          {members.some((item) => item.isNew) && (
                            <span className="sc-new">{t('public.templates.new')}</span>
                          )}
                          {members.length > 1 && (
                            <span className="sc-card-dots" aria-hidden="true">
                              {members.map((item) => (
                                <i key={item.id} style={swatchStyle(item)} />
                              ))}
                            </span>
                          )}
                        </span>
                        <span className="sc-card-name">{nameOf(main)}</span>
                      </button>
                    )
                  })}
                </div>
                {edges.thumb < 1 && (
                  <>
                    <button
                      type="button"
                      className="sc-rail-btn sc-rail-btn--left"
                      onClick={() => slide(-1)}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M15 5l-7 7 7 7" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="sc-rail-btn sc-rail-btn--right"
                      onClick={() => slide(1)}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                    <div className="sc-rail-bar" aria-hidden="true">
                      <span
                        style={{
                          width: `${edges.thumb * 100}%`,
                          insetInlineStart: `${edges.at * (1 - edges.thumb) * 100}%`,
                        }}
                      />
                    </div>
                    <p className="sc-rail-hint">{t('public.showcase.swipe', { count: list.length })}</p>
                  </>
                )}
              </div>

              {copied && (
                <p className={'sc-copied' + (copied === 'fail' ? ' is-fail' : '')} role="status">
                  {t(copied === 'ok' ? 'public.showcase.linkCopied' : 'public.showcase.linkCopyFailed')}
                </p>
              )}
              <p className="sc-tip sc-tip--below">{t('public.showcase.tip')}</p>
              <Link className="sc-all" to="/templates">
                {t('public.showcase.all')} <span aria-hidden="true">←</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
