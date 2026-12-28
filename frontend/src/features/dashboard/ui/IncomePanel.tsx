import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useIncome } from '../api'
import { bestWeek, incomeWeeks, inRange, PRESETS, presetRange, sum, type Preset, type Range } from '../income'
import { QueryState } from './table'

const same = (a: Range, b: Range) => a.from === b.from && a.to === b.to
const money = (n: number) => n.toLocaleString('en-US')

/** «جمعت كام»: مجموع المدفوع من يوم ليوم، وعمود لكل أسبوع (السبت → الجمعة) والأكسب فيهم متعلّم.
 *  الضغط على أسبوع بيختاره كفترة. */
export function IncomePanel() {
  const { t, i18n } = useTranslation()
  const { data, isPending, isError } = useIncome()
  const [picked, setPicked] = useState<Preset | Range>('thisMonth')
  const chart = useRef<HTMLDivElement>(null)

  const entries = data?.entries ?? []
  const today = data?.today ?? ''
  const weeks = data ? incomeWeeks(entries, today) : []
  const best = bestWeek(weeks)

  // أحدث أسبوع هو اللي يبان الأول لما الأسابيع تزيد عن العرض
  useEffect(() => {
    const el = chart.current
    if (el) el.scrollLeft = el.scrollWidth * (getComputedStyle(el).direction === 'rtl' ? -1 : 1)
  }, [weeks.length])

  if (!data) return <QueryState loading={isPending} error={isError} />

  const range = typeof picked === 'string' ? presetRange(picked, today, entries) : picked
  const found = inRange(entries, range)
  const total = sum(found)
  const invitations = new Set(found.map((e) => e.invitationId)).size

  const locale = i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  const day = (date: string, year = false) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: year ? 'numeric' : undefined,
      timeZone: 'UTC',
    })
  const span = (r: Range) => t('dashboard.invitations.income.span', { from: day(r.from), to: day(r.to) })
  const currency = t('dashboard.invitations.currency')

  /** تاريخ البداية بعد النهاية: التاني يتحرّك معاه بدل ما الفترة تبقى فاضية. */
  function setEdge(edge: keyof Range, value: string) {
    if (!value) return
    const next = { ...range, [edge]: value }
    if (next.from > next.to) next[edge === 'from' ? 'to' : 'from'] = value
    setPicked(next)
  }

  return (
    <section className="income" id="income-panel" aria-label={t('dashboard.invitations.income.title')}>
      <div className="income__range">
        <h2>{t('dashboard.invitations.income.title')}</h2>
        <div className="income__presets">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={picked === preset}
              className={picked === preset ? 'is-active' : undefined}
              onClick={() => setPicked(preset)}
            >
              {t(`dashboard.invitations.income.presets.${preset}`)}
            </button>
          ))}
        </div>
        <div className="income__dates">
          {(['from', 'to'] as const).map((edge) => (
            <label key={edge}>
              <span>{t(`dashboard.invitations.income.${edge}`)}</span>
              <input type="date" value={range[edge]} max={today} onChange={(event) => setEdge(edge, event.target.value)} />
            </label>
          ))}
        </div>
        <p className="income__total" aria-live="polite">
          <strong>
            {money(total)} <small>{currency}</small>
          </strong>
          <span>{t('dashboard.invitations.income.fromInvitations', { n: invitations })}</span>
        </p>
        {found.length > 0 && (
          <details className="income__list">
            <summary>{t('dashboard.invitations.income.details')}</summary>
            <ul>
              {found.map((e, i) => (
                <li key={`${e.invitationId}-${e.date}-${i}`}>
                  <span>{e.title}</span>
                  <time dateTime={e.date}>{day(e.date)}</time>
                  <b>{money(Number(e.amount))}</b>
                </li>
              ))}
            </ul>
          </details>
        )}
        {found.some((e) => e.estimated) && <p className="income__note">{t('dashboard.invitations.income.estimated')}</p>}
      </div>

      <div className="income__weeks">
        {best ? (
          <>
            <p className="income__best">
              <span>{t('dashboard.invitations.income.best')}</span>
              <strong>{span(best)}</strong>
              <em>
                {money(best.total)} {currency}
              </em>
            </p>
            <div className="income__chart" ref={chart}>
              {weeks.map((week) => {
                const on = week.from <= range.to && week.to >= range.from
                const label = `${span(week)}: ${money(week.total)} ${currency}`
                return (
                  <button
                    key={week.from}
                    type="button"
                    className={`income__week${on ? ' is-on' : ''}${week === best ? ' is-best' : ''}`}
                    aria-pressed={same(range, week)}
                    aria-label={label}
                    title={label}
                    onClick={() => setPicked({ from: week.from, to: week.to })}
                  >
                    <span className="income__plot">
                      <b>{week.total ? money(week.total) : ''}</b>
                      {/* ‎26px‎ = مكان الرقم فوق العمود */}
                      <i style={{ height: `calc((100% - 26px) * ${week.total / best.total})` }} />
                    </span>
                    <small>{day(week.from)}</small>
                  </button>
                )
              })}
            </div>
            <p className="income__note">{t('dashboard.invitations.income.weekHint')}</p>
          </>
        ) : (
          <p className="income__note">{t('dashboard.invitations.income.empty')}</p>
        )}
      </div>
    </section>
  )
}
