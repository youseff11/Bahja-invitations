import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent } from 'react'

/** مدة الضغطة المطوّلة، وأقصى حركة للصباع قبل ما نعتبرها تمرير مش ضغط. */
export const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 10

/**
 * ضغطة عادية = الرابط بيفتح زي ما هو، وضغطة مطوّلة = ‎action‎ من غير ما الرابط يفتح.
 *
 * ‎action‎ بترجع ‎true‎ لو نجحت. بتتجرّب والصباع لسه نازل، ولو فشلت بتتجرّب تاني أول ما يترفع:
 * سفاري الآيفون بيرفض النسخ من مؤقّت، ومابيسمحش بيه غير جوه حدث لمس حقيقي.
 */
export function useLongPress(action: (lastTry: boolean) => Promise<boolean>) {
  const [pressing, setPressing] = useState(false)
  const timer = useRef<number | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const held = useRef(false)
  const done = useRef(false)

  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    start.current = null
    setPressing(false)
  }

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  return {
    pressing,
    handlers: {
      draggable: false,
      onPointerDown: (event: PointerEvent) => {
        if (event.button !== 0 || !event.isPrimary) return
        held.current = false
        done.current = false
        start.current = { x: event.clientX, y: event.clientY }
        setPressing(true)
        timer.current = window.setTimeout(() => {
          held.current = true
          setPressing(false)
          void action(false).then((ok) => {
            done.current = ok
          })
        }, LONG_PRESS_MS)
      },
      onPointerMove: (event: PointerEvent) => {
        if (!start.current || held.current) return
        if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > MOVE_TOLERANCE) stop()
      },
      onPointerUp: () => {
        const retry = held.current && !done.current
        stop()
        if (retry) void action(true)
      },
      onPointerCancel: stop,
      onPointerLeave: stop,
      // قايمة «افتح في تبويب جديد» بتاعة الموبايل بتطلع مع الضغطة المطوّلة وبتقطعها؛ كليك يمين بالماوس سايبينه
      onContextMenu: (event: MouseEvent) => {
        if (start.current || held.current) event.preventDefault()
      },
      onClick: (event: MouseEvent) => {
        if (!held.current) return
        held.current = false
        event.preventDefault()
      },
    },
  }
}
