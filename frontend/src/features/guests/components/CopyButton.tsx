import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Icon } from '../client/icons'

interface Props {
  /** النص اللي هيتنسخ. */
  text: string
  className?: string
  title?: string
  /** بعد ما النص يتنسخ فعلاً. */
  onCopied?: () => void
  children: ReactNode
}

/** متصفحات التطبيقات ساعات بتمنع ‎navigator.clipboard‎ — الطريقة القديمة بتشتغل فيها. */
function legacyCopy(text: string): boolean {
  const area = document.createElement('textarea')
  area.value = text
  area.readOnly = true
  area.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'
  document.body.append(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    area.remove()
  }
}

/** زرار نسخ — بيتحوّل لـ«اتنسخ» وعلامة صح لحظة، ولو الحافظة مش متاحة بيعرض النص للنسخ اليدوي. */
export function CopyButton({ text, className, title, onCopied, children }: Props) {
  const { t } = useTranslation()
  const [done, setDone] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  function copied() {
    setDone(true)
    onCopied?.()
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setDone(false), 1600)
  }

  function copy() {
    const fallback = () => {
      if (legacyCopy(text)) copied()
      else window.prompt(t('guests.copyPrompt'), text)
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(copied, fallback)
    } else {
      fallback()
    }
  }

  return (
    <button className={className} type="button" title={title} onClick={copy}>
      {done ? (
        <>
          <Icon name="check" />
          {t('guests.copied')}
        </>
      ) : (
        children
      )}
    </button>
  )
}
