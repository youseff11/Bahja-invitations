import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { BlockView } from '@/features/invite/blocks'
import { BrandFooter, hasOwnBranding } from '@/features/invite/BrandFooter'
import { prefetchBlocks } from '@/features/invite/blocks/lazy'
import { InviteContext } from '@/features/invite/context'
import { syncHeadStyles } from '@/features/invite/head'
import { Intro } from '@/features/invite/Intro'
import { makeT } from '@/features/invite/strings'

import type { PreviewPayload, ToFrame } from '../types'
import { parseMessage, sendToParent, shortcutKey } from './bridge'
import { hasRuntime, installImported, markPicked, patchNode, prepareImported, revealPicked } from '../imported/frame'
import { installExtraDrags, prepareExtras } from './extraDrags'
import { installIntroClicks } from './introClicks'
import { setIntroTrial } from './introTrial'
import { clearBounds, showBounds, type Bounds } from './sectionBounds'
import { clearDragVars, editingNode, installInteractions, markEditable, patchText } from './interactions'
import { installNoHover, stripHover } from './noHover'
import { patchOverlays } from './overlayStyle'
import { installReveal, keepRevealed } from './reveal'
import { restartTemplateRuntime, stopTemplateRuntime } from './templateRuntime'

const EDITOR_MOD_KEYS = new Set(['s', 'z', 'y'])
const ELEMENT_MOD_KEYS = new Set(['c', 'v', 'd'])
const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
const DATA_ATTR = /^data-[a-zA-Z0-9_-]{1,64}$/
/** إعادة تشغيل سكربتات القالب بعد ما الرسمة تهدى (كل تعديل في قسم مستورد بيبني الـDOM من جديد) */
const RUNTIME_FIRST_MS = 50
const RUNTIME_AGAIN_MS = 400

/**
 * مفتاح تركيب الافتتاحية: HTML وستايل الكود مش فيه — تعديلهم بيتطبّق في مكانه (Raw morph) من غير ما الافتتاحية تتعاد من الأول.
 * سكربت الكود فيه، لأنه لو اتغيّر لازم يتشغّل من جديد. نفس الدالة بتحسب «توقيع» الافتتاحية اللي اتفتحت: لو اتحسب
 * بشكل تاني المفتاح بيتغيّر لحظة الفتح والافتتاحية بتتركّب وتظهر من جديد (كانت بتحصل مع كود الافتتاحية).
 */
function introKey(intro: PreviewPayload['intro'] | undefined): string {
  return intro ? JSON.stringify({ ...intro, code: intro.code ? { js: intro.code.js } : null }) : ''
}

/** ‎data-block‎ للقسم اللي اتضغط عليه (أو أقرب أب ليه). */
export function blockIdAt(target: EventTarget | null): string | null {
  const node = target instanceof Element ? target.closest('[data-block]') : null
  return node?.getAttribute('data-block') ?? null
}

/** لغة الصفحة واتجاهها ومتغيّرات الثيم على ‎<body>‎ — نسخة ‎applyPageMeta‎ من غير عنوان/وصف الدعوة. */
function applyBody(payload: PreviewPayload) {
  document.documentElement.setAttribute('lang', payload.lang)
  document.documentElement.setAttribute('dir', payload.dir)
  if ((document.body.getAttribute('style') || '') !== payload.bodyStyle) {
    document.body.setAttribute('style', payload.bodyStyle)
  }
}

/** علامة العنصر فوق القسم المحدَّد (‎.lb-ovl-picked‎) — بتتعاد بعد كل رسمة زي ‎markPicked‎. */
function markOverlay(picked: { id: string; index: number } | null) {
  document.querySelectorAll('.lb-ovl-picked').forEach((n) => n.classList.remove('lb-ovl-picked'))
  if (!picked) return
  const block = Array.from(document.querySelectorAll('[data-block]')).find((n) => n.getAttribute('data-block') === picked.id)
  block?.querySelector(`[data-section-text][data-section-text-index="${picked.index}"]`)?.classList.add('lb-ovl-picked')
}

function markSelected(id: string | null) {
  for (const node of document.querySelectorAll('[data-block]')) {
    node.classList.toggle('is-selected', node.getAttribute('data-block') === id)
  }
}

/**
 * المعاينة جوّه المحرر. الصفحة الأم بتبعت الحمولة (‎lb-editor:render‎) والـframe بيرسمها بنفس
 * مكوّنات عارض الدعوة، وبيرجّع الضغطات (تحديد قسم) واختصارات لوحة المفاتيح. مفيش شبكة هنا.
 * الافتتاحية بتتعرض فوق المسرح؛ ولما تتفتح بتفضل مقفولة مهما اتعدّل، وزرار «الافتتاحية» يعيدها.
 * سكربتات القالب المستورد (Tilda) وحركات الظهور شغّالة هنا؛ لسه من غير الموسيقى.
 */
export function FrameApp() {
  const [state, setState] = useState<{ payload: PreviewPayload; selected: string | null } | null>(null)
  // الافتتاحية بتقرا إعداداتها مرة عند التركيب، فبنعيد تركيبها (key) مع كل تعديل في محتواها —
  // إلا بعد ما تتفتح: مفتاحها يتجمّد على آخر محتوى عشان ماترجعش تغطي المعاينة مع كل حرف
  const [introRun, setIntroRun] = useState(0)
  // أقسام بنعيد تركيبها (مفتاح جديد) بعد تراجع/إعادة وهو بيكتب فيها
  const [remount, setRemount] = useState<Record<string, number>>({})
  const [introClosedAt, setIntroClosedAt] = useState<string | null>(null)
  const [introTry, setIntroTry] = useState(false)
  const introSignature = useRef('')
  // آخر حمولة (لتفاعلات السحب والكتابة) + رد اتأجّل لأن المستخدم بيكتب في نص دلوقتي
  const payloadRef = useRef<PreviewPayload | null>(null)
  const pending = useRef<Extract<ToFrame, { type: 'lb-editor:render' }> | null>(null)
  // العنصر المحدَّد جوّه قسم مستورد (علامته بتتعاد بعد كل رسمة)
  const picked = useRef<{ id: string; slot: string } | null>(null)
  // العنصر فوق القسم المحدَّد (نص/صورة/زرار) — علامته بتتعاد بعد كل رسمة
  const pickedOverlay = useRef<{ id: string; index: number } | null>(null)
  // آخر حمولة اترسمت (عشان تغيّر التحديد لوحده مايمسحش إزاحة سحب مستنية رد السيرفر)
  const drawn = useRef<PreviewPayload | null>(null)
  // إطار حدود القسم المطلوب (الأم هي اللي بتحدّده) — بيتعاد بعد كل رسمة لأن القسم ممكن يتركّب من جديد
  const bounds = useRef<Bounds | null>(null)

  function applyRender(message: Extract<ToFrame, { type: 'lb-editor:render' }>) {
    const next = message.payload as PreviewPayload
    introSignature.current = introKey(next.intro)
    // اتقفلت من الإعدادات: المرة الجاية اللي تتفعّل فيها لازم تظهر من جديد
    if (!next.intro) {
      setIntroClosedAt(null)
      setIntroTrial(false)
      setIntroTry(false)
    }
    setState({ payload: next, selected: message.selected })
  }
  const applyRenderRef = useRef(applyRender)
  applyRenderRef.current = applyRender

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const message = parseMessage<ToFrame>(event, window.parent)
      if (!message) return
      if (message.type === 'lb-editor:render') {
        // بيكتب في نص؟ الرد فيه النص القديم وتطبيقه كان هيمسح اللي اتكتب — نأجّله لحد ما يسيب النص.
        // إلا التراجع/الإعادة: هو اللي بيغيّر النص قصداً، فمايستناش
        const editing = editingNode()
        if (editing && !message.force) {
          pending.current = message
          return
        }
        if (editing) {
          // الكتابة غيّرت الـDOM من وراء React (ورسمتها اتأجّلت)، فلو النص بعد التراجع زي اللي React فاكره
          // مش هيكتب حاجة وكلامك يفضل ظاهر: نعيد تركيب القسم ده بس
          const id = blockIdAt(editing)
          if (id) setRemount((r) => ({ ...r, [id]: (r[id] ?? 0) + 1 }))
        }
        pending.current = null
        applyRender(message)
      } else if (message.type === 'lb-editor:element') {
        picked.current = message.id && message.slot ? { id: message.id, slot: message.slot } : null
        markPicked(picked.current)
        revealPicked() // اتحدّد من الطبقات وهو برّه الشاشة؟ ننزل له
      } else if (message.type === 'lb-editor:overlay-pick') {
        pickedOverlay.current = message.id && message.index !== null ? { id: message.id, index: message.index } : null
        markOverlay(pickedOverlay.current)
      } else if (message.type === 'lb-editor:bounds') {
        bounds.current = message.bounds
        showBounds(bounds.current, sendToParent)
      } else if (message.type === 'lb-editor:node') {
        patchNode(message.id, message.slot, message.edit)
      } else if (message.type === 'lb-editor:patch') {
        patchText(message.id, message.key, message.value)
      } else if (message.type === 'lb-editor:overlays') {
        patchOverlays(message.id, message.items)
      } else if (message.type === 'lb-editor:intro' || message.type === 'lb-editor:intro-try') {
        // «تجربة الافتتاحية»: تتعاد من الأول وتشتغل زي ما هتشتغل عند الضيف (ضغطة الزرار تفتح، والفيديو مايتخطّاش)
        const trying = message.type === 'lb-editor:intro-try' && message.on
        setIntroTrial(trying)
        setIntroTry(trying)
        setIntroClosedAt(null)
        setIntroRun((n) => n + 1)
      } else if (message.type === 'lb-editor:intro-skip') {
        window.__lbIntro?.open() // نفس التلات ضغطات (introClicks) — لو الافتتاحية مش ظاهرة مفيش حاجة تتعمل
      } else if (message.type === 'lb-editor:select') {
        setState((current) => (current ? { ...current, selected: message.id } : current))
        if (message.scroll && message.id) {
          const node = Array.from(document.querySelectorAll('[data-block]')).find(
            (n) => n.getAttribute('data-block') === message.id,
          )
          node?.scrollIntoView({ block: 'center' })
        }
      }
    }
    window.addEventListener('message', onMessage)
    sendToParent({ type: 'lb-editor:ready' })
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // الكتابة المباشرة وسحب العناصر (تفويض أحداث على الصفحة) + تطبيق الرد المتأجّل لما المؤشر يسيب النص
  useEffect(() => {
    const flush = () =>
      setTimeout(() => {
        if (editingNode() || !pending.current) return
        const message = pending.current
        pending.current = null
        applyRenderRef.current(message)
      }, 0)
    document.addEventListener('focusout', flush)
    const stop = installInteractions({ payload: () => payloadRef.current, send: sendToParent })
    const stopExtra = installExtraDrags({ send: sendToParent })
    const stopIntroClicks = installIntroClicks({ payload: () => payloadRef.current, send: sendToParent })
    const stopNoHover = installNoHover() // مفيش hover في المحرر — لا تأثيرات القالب ولا إطارات المحرر
    const stopImported = installImported({
      payload: () => payloadRef.current,
      send: sendToParent,
      onPick: (next) => {
        picked.current = next
        markPicked(next)
      },
    })
    return () => {
      document.removeEventListener('focusout', flush)
      stop()
      stopImported()
      stopExtra()
      stopIntroClicks()
      clearBounds()
      stopNoHover()
    }
  }, [])

  // ضغطة على قسم = تحديده، ومفيش تنقّل ولا إرسال فورم جوّه المحرر
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href], button[type="submit"]')) event.preventDefault()
      const id = blockIdAt(event.target)
      if (id) sendToParent({ type: 'lb-editor:select', id })
      // ضغطة على أي حاجة غير العنصر فوق القسم بتلغي تحديده
      if (pickedOverlay.current && !(event.target instanceof Element && event.target.closest('[data-section-text]'))) {
        pickedOverlay.current = null
        markOverlay(null)
        sendToParent({ type: 'lb-editor:overlay-pick', id: null, index: null })
      }
    }
    const onSubmit = (event: Event) => event.preventDefault()
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.isContentEditable
      const mod = event.ctrlKey || event.metaKey
      // اختصارات المحرر بس (حفظ/تراجع/إعادة) — باقي Ctrl+حرف (تحديد الكل، نسخ، لصق…) للمتصفح جوّه النص.
      // استثناء: عنصر محدَّد مش بنكتب فيه — Ctrl+C/V/D بتنسخ/تلصق/تكرّر العنصر نفسه
      const pressed = mod ? shortcutKey(event) : event.key
      const lower = pressed.toLowerCase()
      const forElement = !typing && !!picked.current && !event.shiftKey && ELEMENT_MOD_KEYS.has(lower)
      if (mod && !EDITOR_MOD_KEYS.has(lower) && !forElement) return
      // الأسهم بتحرّك العنصر المحدَّد جوّه القسم المستورد (من غيره بتمرّر الصفحة زي العادي)
      const arrow = ARROWS.has(event.key) && !!picked.current
      if (!mod && (typing || !(arrow || ['Delete', 'Backspace', 'Escape'].includes(event.key)))) return
      if (mod || arrow) event.preventDefault()
      sendToParent({ type: 'lb-editor:key', key: pressed, shiftKey: event.shiftKey, mod })
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('submit', onSubmit, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('submit', onSubmit, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const payload = state?.payload
  const introJson = useMemo(() => introKey(payload?.intro), [payload])

  // الافتتاحية اتفتحت (لمسة، زرار، عدّاد، نهاية الفيديو): نفتكر محتواها عشان مانركّبهاش تاني
  useEffect(() => {
    const onOpen = () => {
      setIntroTrial(false)
      setIntroTry(false)
      setIntroClosedAt(introSignature.current)
    }
    document.addEventListener('lb:intro-open', onOpen)
    return () => {
      document.removeEventListener('lb:intro-open', onOpen)
      setIntroTrial(false)
    }
  }, [])

  // الأم محتاجة تعرف الافتتاحية مغطّية المعاينة ولا لأ (زرار «تخطّي الافتتاحية»)
  const introShown = Boolean(payload?.intro) && introClosedAt === null
  useEffect(() => {
    sendToParent({ type: 'lb-editor:intro-visible', visible: introShown })
  }, [introShown])

  const ctx = useMemo(
    () =>
      payload
        ? { lang: payload.lang, t: makeT(payload.lang), maxWidth: payload.maxWidth, demo: true, hasIntro: Boolean(payload.intro) }
        : null,
    [payload],
  )

  // الستايل والتحديد بعد كل رسمة: React بيكتب ‎className‎ كاملة لو اتغيّرت فبيمسح ‎is-selected‎ و‎is-in‎
  useLayoutEffect(() => {
    if (!payload) return
    if (payload.css) syncHeadStyles(payload.css)
    stripHover() // ستايل جديد (قسم اتبدّل / CSS اتحدّث) بيتنضّف من الـhover
    applyBody(payload)
    keepRevealed() // اللي ظهر قبل كده يفضل ظاهر من غير ما حركته تتعاد مع كل رسمة
    payloadRef.current = payload
    markEditable(payload.blocks)
    prepareImported(payload, sendToParent)
    prepareExtras()
    if (bounds.current) showBounds(bounds.current, sendToParent)
    markPicked(picked.current)
    markOverlay(pickedOverlay.current)
    // الإزاحة الدايمة جاية من ستايل layout في الرأس (syncHeadStyles فوق) — بنمسح المؤقتة مع رسمة جديدة بس، مش مع تغيّر التحديد
    if (drawn.current !== payload) clearDragVars(document, payload.blocks)
    drawn.current = payload
    markSelected(state.selected)
  }, [payload, state?.selected, introRun, introClosedAt])

  useEffect(() => {
    if (payload) prefetchBlocks(new Set(payload.blocks.map((b) => b.type)))
  }, [payload])

  // حركات الظهور: القسم بيتحرّك أول ما يقرّب من الشاشة وهو بيتمرّر
  useEffect(() => installReveal(), [])

  // سكربتات القالب المستورد: بتتشغّل أول مرة وبتتعاد لما جذور الأقسام المستوردة تتبني من جديد.
  // الحفظ مابيتأثرش بيها: القسم بيتسلسل من لقطة اتاخدت قبلها (imported/pristine)
  const runtimeRoots = useRef<Element[] | null>(null)
  const scripts = payload && hasRuntime(payload) ? payload.runtimeScripts : null
  useEffect(() => {
    if (!scripts) return
    const roots = Array.from(document.querySelectorAll('.lb-custom'))
    const last = runtimeRoots.current
    if (last && roots.length === last.length && roots.every((r, i) => r === last[i])) return
    const timer = setTimeout(
      () => {
        runtimeRoots.current = Array.from(document.querySelectorAll('.lb-custom'))
        void restartTemplateRuntime(scripts)
      },
      last ? RUNTIME_AGAIN_MS : RUNTIME_FIRST_MS,
    )
    return () => clearTimeout(timer)
  }, [payload, scripts])
  useEffect(() => () => stopTemplateRuntime(), [])

  // عدّاد القسم المستورد (لو ليه موعد من الإعدادات): نفس اللي بيعمله عارض الدعوة، فالمصمّم يشوف الأرقام شغّالة وهو بيغيّر الموعد.
  const blocks = payload?.blocks
  useEffect(() => {
    if (!blocks?.some((b) => b.type === 'custom_html')) return
    let cancelled = false
    let stop = () => {}
    void import('@/features/invite/runtime/imported').then((m) => {
      if (!cancelled) stop = m.initImportedCountdowns()
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [blocks])

  if (!payload || !ctx) return null
  const { stage } = payload
  const scripted = hasRuntime(payload)
  const stageClass = [
    'lb-stage',
    scripted && 'lb-stage--runtime t-records t-records_animated t-records_visible',
    stage.full && 'lb-stage--full',
    stage.pattern && `lb-pattern lb-pattern--${stage.pattern}`,
  ]
    .filter(Boolean)
    .join(' ')
  // غلاف Tilda اللي مكتباتها بتدوّر عليه (نفس عارض الدعوة)
  const rootAttrs: Record<string, string> = {}
  if (scripted) {
    rootAttrs.id = 'allrecords'
    for (const [key, value] of Object.entries(stage.rootAttrs)) if (DATA_ATTR.test(key)) rootAttrs[key] = String(value)
  }

  return (
    <InviteContext.Provider value={ctx}>
      {payload.intro && <Intro key={`${introRun}:${introClosedAt ?? introJson}`} data={payload.intro} lockSkip={introTry} />}
      <div {...rootAttrs} className={stageClass}>
        {payload.blocks.map((block) => (
          <BlockView key={`${block.id}:${remount[block.id] ?? 0}`} block={block} />
        ))}
        {payload.showBranding && !hasOwnBranding(payload.blocks) && (
          <BrandFooter label={ctx.t('footer.designedBy')} siteUrl={payload.siteUrl} />
        )}
      </div>
    </InviteContext.Provider>
  )
}
