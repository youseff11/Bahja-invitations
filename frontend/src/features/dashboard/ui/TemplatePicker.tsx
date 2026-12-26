import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

export interface TemplateChoice {
  id: number
  name: string
  cover: string | null
  count: number
}

interface Props {
  choices: TemplateChoice[]
  /** ‎null‎ = كل القوالب. */
  value: number | null
  onChange: (id: number | null) => void
}

/** صورة «كل القوالب»: أول كام غلاف جنب بعض. */
const ALL_COVERS = 3

function Thumb({ covers, name }: { covers: (string | null)[]; name: string }) {
  const images = covers.filter((cover): cover is string => !!cover)
  return (
    <span className="tpick-img" aria-hidden="true">
      {images.length > 0
        ? images.map((src) => <img key={src} src={src} alt="" loading="lazy" decoding="async" />)
        : Array.from(name)[0]}
    </span>
  )
}

/**
 * اختيار قالب من قايمة بصور القوالب بدل ‎<select>‎. بتتقفل بالاختيار أو بالضغط برّه أو Escape
 * (والتركيز بيرجع للزرار)، والأسهم بتتنقل بين القوالب.
 */
export function TemplatePicker({ choices, value, onChange }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()

  const all = t('dashboard.samples.allTemplates')
  const allCovers = choices.slice(0, ALL_COVERS).map((choice) => choice.cover)
  const current = choices.find((choice) => choice.id === value)
  const options = [
    { id: null, name: all, covers: allCovers, count: choices.reduce((sum, choice) => sum + choice.count, 0) },
    ...choices.map(({ id, name, cover, count }) => ({ id, name, covers: [cover], count })),
  ]

  useEffect(() => {
    if (!open) return
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const rtl = document.documentElement.dir === 'rtl'
    // عدد الأعمدة الفعلي (٣ على الكمبيوتر، ٢ على الموبايل): أول عنصر نزل لصف جديد
    const row = items.findIndex((item) => item.offsetTop > items[0].offsetTop)
    const columns = row > 0 ? row : items.length
    const target = {
      ArrowRight: at + (rtl ? -1 : 1),
      ArrowLeft: at + (rtl ? 1 : -1),
      ArrowDown: at + columns,
      ArrowUp: at - columns,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (target === undefined) return
    event.preventDefault()
    items[Math.min(Math.max(target, 0), items.length - 1)]?.focus()
  }

  return (
    <div
      ref={root}
      className={open ? 'tpick is-open' : 'tpick'}
      onBlur={(event) => {
        // الخروج بـTab بيقفلها؛ ‎relatedTarget‎ فاضي = ضغطة على مكان مالوش تركيز (جوه أو برّه)
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="tpick-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${t('dashboard.samples.template')}: ${current?.name ?? all}`}
        onClick={() => setOpen(!open)}
      >
        <Thumb covers={current ? [current.cover] : allCovers} name={current?.name ?? all} />
        <span className="tpick-name">{current?.name ?? all}</span>
        <svg className="tpick-caret" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </button>
      {open && (
        <div
          ref={list}
          id={listId}
          className="tpick-pop"
          role="listbox"
          aria-label={t('dashboard.samples.template')}
          onKeyDown={onKeyDown}
        >
          {options.map(({ id, name, covers, count }) => (
            <button
              key={id ?? 'all'}
              type="button"
              role="option"
              className="tpick-opt"
              aria-selected={id === value}
              tabIndex={id === value ? 0 : -1}
              onClick={() => {
                onChange(id)
                close()
              }}
            >
              <Thumb covers={covers} name={name} />
              <span className="tpick-cap">
                <span className="tpick-name" dir="auto">
                  {name}
                </span>
                <small>{count}</small>
              </span>
              {id === value && (
                <svg className="tpick-check" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
