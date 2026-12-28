import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { appPath } from '@/lib/appPath'

import {
  useDeleteInvitation,
  useDuplicateInvitation,
  useInvitations,
  useInvitationsTrash,
  usePurgeInvitation,
  useRestoreInvitation,
  useSetInvitationPaid,
  useSetInvitationPaymentStatus,
  useSetInvitationStatus,
  useSettle,
} from '../api'
import type { InvitationFilters, InvitationRow, PaymentStatus, SettlementInfo, TrashRow } from '../types'
import { useConfirm } from '../ui/ConfirmDialog'
import { IncomePanel } from '../ui/IncomePanel'
import { useLabels } from '../ui/labels'
import { usePageTitle } from '../ui/page'
import { RowMenu, RowMenuButton, RowMenuCopy, RowMenuLink, RowMenuTitle } from '../ui/RowMenu'
import { QueryState, Table } from '../ui/table'
import { useToast } from '../ui/Toast'

/** الدعوات: بحث + فلتر الحالة والقالب + قايمة الروابط والإجراءات (‎templates/dashboard/invitations.html‎).
 *  ‎?view=trash‎ بيعرض سلة المحذوفات بدل الجدول. */
export function InvitationsPage() {
  const [params] = useSearchParams()
  return params.get('view') === 'trash' ? <TrashView /> : <InvitationsList />
}

function InvitationsList() {
  const { t } = useTranslation()
  const labels = useLabels()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const duplicate = useDuplicateInvitation()
  const remove = useDeleteInvitation()
  usePageTitle(t('dashboard.invitations.pageTitle'))

  const [incomeOpen, setIncomeOpen] = useState(false)

  const filters: InvitationFilters = {
    q: params.get('q') ?? '',
    status: params.get('status') ?? '',
    template: params.get('template') ?? '',
  }
  const { data, isPending, isError } = useInvitations(filters)
  const host = window.location.origin
  const rows = data?.results ?? []
  const paidCount = rows.filter((row) => Number(row.paidAmount) > 0).length
  const stats: [string, number][] = [
    ['invitations', rows.length],
    ['published', rows.filter((row) => row.status === 'published').length],
    ['guests', rows.reduce((sum, row) => sum + row.guests, 0)],
    ['rsvps', rows.reduce((sum, row) => sum + row.rsvps, 0)],
    ['views', rows.reduce((sum, row) => sum + row.views, 0)],
  ]

  function applyFilters(form: HTMLFormElement) {
    const values = new FormData(form)
    const next = new URLSearchParams()
    for (const key of ['q', 'status', 'template'] as const) {
      const value = String(values.get(key) ?? '').trim()
      if (value) next.set(key, value)
    }
    setParams(next)
  }

  function onDuplicate(invitation: InvitationRow) {
    duplicate.mutate(invitation.id, {
      onSuccess: (copy) =>
        toast.success(t('dashboard.invitations.duplicated', { title: invitation.title, copy: copy.title })),
      onError: toast.fail,
    })
  }

  async function onDelete(invitation: InvitationRow) {
    let message = t('dashboard.invitations.confirmDelete', { title: invitation.title })
    if (invitation.guests) {
      message += `\n${t('dashboard.invitations.confirmGuests', { guests: invitation.guests, rsvps: invitation.rsvps })}`
    }
    if (invitation.status === 'published') message += `\n${t('dashboard.invitations.confirmPublished')}`
    message += `\n${t('dashboard.invitations.confirmTrashNote')}`
    if (!(await confirm({ message, danger: true, confirmLabel: t('dashboard.common.delete') }))) return
    remove.mutate(invitation.id, {
      onSuccess: () => toast.success(t('dashboard.invitations.deleted', { title: invitation.title })),
      onError: toast.fail,
    })
  }

  return (
    <>
      <section className="inv-hero">
        <div className="inv-hero__text">
          <span className="inv-hero__kicker">BAHJA · INVITATIONS</span>
          <h1>{t('dashboard.invitations.title')}</h1>
          <div className="inv-hero__orn" aria-hidden="true">
            <i />
            <b />
            <i />
          </div>
          <p>{t('dashboard.invitations.heroSubtitle')}</p>
          <Link className="btn btn--gold inv-hero__new" to="/dashboard/invitations/new">
            {t('dashboard.common.newInvitation')}
          </Link>
        </div>
        <div className="inv-hero__money">
          <div className="inv-hero__total">
            <span>{t('dashboard.invitations.totalPaid')}</span>
            <strong>
              {data ? formatMoney(data.totalPaid) : '—'}
              <small>{t('dashboard.invitations.currency')}</small>
            </strong>
            {data && <em>{t('dashboard.invitations.totalPaidFrom', { n: paidCount, total: data.results.length })}</em>}
            <button
              type="button"
              className="inv-settle-btn"
              aria-expanded={incomeOpen}
              onClick={() => setIncomeOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 20v-7M12 20V5M19 20v-10" />
              </svg>
              {t(`dashboard.invitations.income.${incomeOpen ? 'close' : 'open'}`)}
            </button>
          </div>
          <SettlementBox info={data?.settlement} />
        </div>
      </section>

      <div className="inv-stats">
        {stats.map(([key, value]) => (
          <div className="inv-stat" key={key}>
            <strong>{data ? formatMoney(String(value)) : '—'}</strong>
            <span>{t(`dashboard.invitations.stats.${key}`)}</span>
          </div>
        ))}
      </div>

      {incomeOpen && <IncomePanel />}

      <form
        className="toolbar inv-toolbar"
        key={params.toString()}
        onSubmit={(event) => {
          event.preventDefault()
          applyFilters(event.currentTarget)
        }}
      >
        <label className="inv-search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder={t('dashboard.invitations.searchPlaceholder')}
            aria-label={t('dashboard.invitations.searchPlaceholder')}
          />
        </label>
        <select name="status" defaultValue={filters.status}>
          <option value="">{t('dashboard.invitations.allStatuses')}</option>
          {data?.statusChoices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {labels.status(choice.value)}
            </option>
          ))}
        </select>
        <select name="template" defaultValue={data?.filters.template ?? filters.template}>
          <option value="">{t('dashboard.invitations.allTemplates')}</option>
          {data?.templateChoices.map((choice) => (
            <option key={choice.id} value={String(choice.id)}>
              {choice.name}
            </option>
          ))}
        </select>
        <button className="btn btn--ghost btn--sm" type="submit">
          {t('dashboard.invitations.search')}
        </button>
        <Link className="btn btn--ghost btn--sm inv-trash-link" to="/dashboard/invitations?view=trash">
          <TrashIcon />
          {t('dashboard.invitations.trash.open')}
          {data && data.trashCount > 0 && <b className="inv-trash-count">{data.trashCount}</b>}
        </Link>
      </form>

      <QueryState loading={isPending} error={isError} />
      {data && (
        <Table
          cards="lg"
          className="inv-table inv-lux"
          head={[
            t('dashboard.invitations.cols.invitation'),
            t('dashboard.invitations.cols.customer'),
            t('dashboard.invitations.cols.template'),
            t('dashboard.invitations.cols.status'),
            t('dashboard.invitations.cols.guests'),
            t('dashboard.invitations.cols.rsvps'),
            t('dashboard.invitations.cols.views'),
            t('dashboard.invitations.cols.paid'),
            t('dashboard.invitations.cols.account'),
            t('dashboard.invitations.cols.created'),
            t('dashboard.invitations.cols.actions'),
          ]}
          empty={t('dashboard.invitations.empty')}
          isEmpty={data.results.length === 0}
        >
          {data.results.map((invitation) => (
            <tr key={invitation.id}>
              <td className="cell--title">
                <strong>{invitation.title}</strong>
                <small className="muted">/i/{invitation.slug}/</small>
              </td>
              <td className="cell--text cell--customer" data-label={t('dashboard.invitations.cols.customer')}>
                {invitation.customerName}
              </td>
              <td className="cell--text cell--template" data-label={t('dashboard.invitations.cols.template')}>
                {invitation.templateName}
              </td>
              <td className="cell--status" data-label={t('dashboard.invitations.cols.status')}>
                <StatusSelect invitation={invitation} choices={data.statusChoices.map((choice) => choice.value)} />
              </td>
              <td className="cell--stat" data-label={t('dashboard.invitations.cols.guests')}>{invitation.guests}</td>
              <td className="cell--stat" data-label={t('dashboard.invitations.cols.rsvps')}>{invitation.rsvps}</td>
              <td className="cell--stat" data-label={t('dashboard.invitations.cols.views')}>{invitation.views}</td>
              <td className="cell--paid" data-label={t('dashboard.invitations.cols.paid')}>
                <PaidInput invitation={invitation} />
              </td>
              <td className="cell--account" data-label={t('dashboard.invitations.cols.account')}>
                <AccountSelect invitation={invitation} choices={data.paymentChoices} />
              </td>
              <td className="cell--created" data-label={t('dashboard.invitations.cols.created')}>
                <time dateTime={invitation.createdAt ?? undefined} title={invitation.createdTitle}>
                  {invitation.createdLabel}
                </time>
              </td>
              <td className="cell--actions">
                <div className="row-actions">
                  <Link className="btn btn--gold btn--sm" to={appPath(invitation.editorUrl)}>
                    {t('dashboard.common.editor')}
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to={`/dashboard/invitations/${invitation.id}/guests`}>
                    {t('dashboard.invitations.guests')}
                  </Link>
                  <RowMenu label={t('dashboard.invitations.links')}>
                    <RowMenuTitle>{t('dashboard.invitations.menu.invitation')}</RowMenuTitle>
                    <RowMenuLink href={invitation.url}>{t('dashboard.invitations.menu.openInvitation')}</RowMenuLink>
                    <RowMenuCopy text={host + invitation.url}>{t('dashboard.invitations.menu.copyInvitation')}</RowMenuCopy>

                    <RowMenuTitle>{t('dashboard.invitations.menu.client')}</RowMenuTitle>
                    <RowMenuLink href={invitation.clientUrl}>{t('dashboard.invitations.menu.openClient')}</RowMenuLink>
                    <RowMenuCopy text={host + invitation.clientUrl}>{t('dashboard.invitations.menu.copyClient')}</RowMenuCopy>

                    <RowMenuTitle>{t('dashboard.invitations.menu.venue')}</RowMenuTitle>
                    <RowMenuLink href={invitation.venueUrl}>{t('dashboard.invitations.menu.openVenue')}</RowMenuLink>
                    <RowMenuCopy text={host + invitation.venueUrl}>{t('dashboard.invitations.menu.copyVenue')}</RowMenuCopy>

                    <RowMenuTitle>{t('dashboard.invitations.menu.itself')}</RowMenuTitle>
                    <RowMenuButton icon="⎘" onClick={() => onDuplicate(invitation)}>
                      {t('dashboard.invitations.menu.duplicate')}
                    </RowMenuButton>
                    <RowMenuButton icon="✕" danger onClick={() => void onDelete(invitation)}>
                      {t('dashboard.invitations.menu.delete')}
                    </RowMenuButton>
                  </RowMenu>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="inv-trash-ico">
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  )
}

/** سلة المحذوفات: الدعوات اللي اتحذفت من الجدول — مسودات ومخفية من الموقع بكل ضيوفها وردودها وصورها. */
function TrashView() {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const { data, isPending, isError } = useInvitationsTrash()
  const restore = useRestoreInvitation()
  const purge = usePurgeInvitation()
  usePageTitle(t('dashboard.invitations.trash.title'))
  const rows = data?.results ?? []

  function onRestore(row: TrashRow) {
    restore.mutate(row.id, {
      onSuccess: () => toast.success(t('dashboard.invitations.trash.restored', { title: row.title })),
      onError: toast.fail,
    })
  }

  async function onPurge(row: TrashRow) {
    let message = t('dashboard.invitations.trash.confirmPurge', { title: row.title })
    if (row.guests || row.rsvps) {
      message += `\n${t('dashboard.invitations.confirmGuests', { guests: row.guests, rsvps: row.rsvps })}`
    }
    if (!(await confirm({ message, danger: true, confirmLabel: t('dashboard.invitations.trash.purge') }))) return
    purge.mutate(row.id, {
      onSuccess: () => toast.success(t('dashboard.invitations.trash.purged', { title: row.title })),
      onError: toast.fail,
    })
  }

  return (
    <>
      <section className="inv-trash-head">
        <Link className="btn btn--ghost btn--sm" to="/dashboard/invitations">
          {t('dashboard.common.backToInvitations')}
        </Link>
        <div>
          <h1>
            <TrashIcon />
            {t('dashboard.invitations.trash.title')}
          </h1>
          <p className="muted">{t('dashboard.invitations.trash.subtitle')}</p>
        </div>
      </section>

      <QueryState loading={isPending} error={isError} />
      {data && (
        <Table
          cards="lg"
          className="inv-table inv-lux inv-trash"
          head={[
            t('dashboard.invitations.cols.invitation'),
            t('dashboard.invitations.cols.customer'),
            t('dashboard.invitations.cols.template'),
            t('dashboard.invitations.cols.guests'),
            t('dashboard.invitations.cols.rsvps'),
            t('dashboard.invitations.trash.deletedAt'),
            t('dashboard.invitations.cols.actions'),
          ]}
          empty={t('dashboard.invitations.trash.empty')}
          isEmpty={rows.length === 0}
        >
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="cell--title">
                <strong>{row.title}</strong>
                <small className="muted">/i/{row.slug}/</small>
              </td>
              <td className="cell--text cell--customer" data-label={t('dashboard.invitations.cols.customer')}>
                {row.customerName}
              </td>
              <td className="cell--text cell--template" data-label={t('dashboard.invitations.cols.template')}>
                {row.templateName}
              </td>
              <td className="cell--stat" data-label={t('dashboard.invitations.cols.guests')}>{row.guests}</td>
              <td className="cell--stat" data-label={t('dashboard.invitations.cols.rsvps')}>{row.rsvps}</td>
              <td className="cell--created" data-label={t('dashboard.invitations.trash.deletedAt')}>
                <time dateTime={row.deletedAt ?? undefined}>{row.deletedLabel}</time>
              </td>
              <td className="cell--actions">
                <div className="row-actions">
                  <button
                    className="btn btn--gold btn--sm"
                    type="button"
                    disabled={restore.isPending}
                    onClick={() => onRestore(row)}
                  >
                    {t('dashboard.invitations.trash.restore')}
                  </button>
                  <button
                    className="btn btn--danger btn--sm"
                    type="button"
                    disabled={purge.isPending}
                    onClick={() => void onPurge(row)}
                  >
                    {t('dashboard.invitations.trash.purge')}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  )
}

function formatMoney(value: string) {
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString('en-US') : value
}

/** خانة التصفية: اللي اتدفع ولسه متقسمش بين الشريكين؛ «تم التصفية» بيرجّعها صفر. */
function SettlementBox({ info }: { info?: SettlementInfo }) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const settle = useSettle()
  const pending = info ? Number(info.pending) : 0

  async function onSettle() {
    if (!info || pending <= 0) return
    const amount = formatMoney(info.pending)
    if (!(await confirm({ message: t('dashboard.invitations.settle.confirm', { amount }), confirmLabel: t('dashboard.invitations.settle.button') })))
      return
    settle.mutate(undefined, {
      onSuccess: (res) => toast.success(t('dashboard.invitations.settle.done', { amount: formatMoney(res.settled) })),
      onError: toast.fail,
    })
  }

  return (
    <div className="inv-hero__total inv-hero__settle">
      <span>{t('dashboard.invitations.settle.title')}</span>
      <strong>
        {info ? formatMoney(info.pending) : '—'}
        <small>{t('dashboard.invitations.currency')}</small>
      </strong>
      {info && (
        <em title={info.lastAt ?? undefined}>
          {info.lastLabel
            ? t('dashboard.invitations.settle.since', { date: info.lastLabel, amount: formatMoney(info.lastAmount ?? '0') })
            : t('dashboard.invitations.settle.never')}
        </em>
      )}
      <button
        type="button"
        className="inv-settle-btn"
        disabled={!info || pending <= 0 || settle.isPending}
        onClick={() => void onSettle()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m5 12.5 4.2 4.2L19 7" />
        </svg>
        {t('dashboard.invitations.settle.button')}
      </button>
    </div>
  )
}

/** «الحساب»: حبّة بتفتح قايمة لسه / عربون / دفع بالكامل / هدية (نفس قايمة الروابط، عشان متتقصّش جوه الجدول). لو «لسه» والدعوة منشورة بيعدّ الوقت الباقي قبل ما ترجع مسودة. */
function AccountSelect({ invitation, choices }: { invitation: InvitationRow; choices: PaymentStatus[] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSetInvitationPaymentStatus()
  const value = save.isPending && save.variables ? save.variables.paymentStatus : invitation.paymentStatus
  const left = useCountdown(value === 'unpaid' ? invitation.unpaidDeadline : null)
  const qc = useQueryClient()
  const expired = left === 0
  useEffect(() => {
    // الساعة خلصت: نعيد تحميل القايمة عشان السيرفر يحوّلها مسودة وتظهر كده (ثانيتين هامش)
    if (!expired) return
    const id = window.setTimeout(() => void qc.invalidateQueries({ queryKey: ['dashboard'] }), 2000)
    return () => window.clearTimeout(id)
  }, [expired, qc])

  function choose(next: PaymentStatus) {
    if (next === value) return
    save.mutate(
      { id: invitation.id, paymentStatus: next },
      {
        onSuccess: (res) =>
          toast.success(t(`dashboard.invitations.account.marked.${res.paymentStatus}`, { title: invitation.title })),
        onError: toast.fail,
      },
    )
  }

  return (
    <div className="account-cell">
      <RowMenu
        label={
          <>
            <i aria-hidden="true">{ACCOUNT_MARKS[value]}</i>
            {t(`dashboard.invitations.account.${value}`)}
          </>
        }
        buttonClassName={`account-pick account-pick--${value}`}
        caret={null}
        popClassName="account-pop"
        disabled={save.isPending}
      >
        <RowMenuTitle>{t('dashboard.invitations.account.change')}</RowMenuTitle>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            className={`rowmenu-item account-opt account-opt--${choice}${choice === value ? ' is-current' : ''}`}
            aria-pressed={choice === value}
            onClick={() => choose(choice)}
          >
            <span className="account-opt-label">
              <i aria-hidden="true">{ACCOUNT_MARKS[choice]}</i>
              {t(`dashboard.invitations.account.${choice}`)}
            </span>
            {choice === value && (
              <svg className="account-opt-check" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12.5 4.2 4.2L19 7" />
              </svg>
            )}
          </button>
        ))}
      </RowMenu>
      {left !== null && (
        <small className="account-left" title={t('dashboard.invitations.account.draftHint')}>
          {left > 0 ? t('dashboard.invitations.account.draftIn', { time: formatLeft(left) }) : t('dashboard.invitations.account.drafting')}
        </small>
      )}
    </div>
  )
}

const ACCOUNT_MARKS: Record<PaymentStatus, string> = { unpaid: '', deposit: '½', paid: '✓', gift: '♥' }

/** ثواني باقية لحد موعد (بتتحدّث كل ثانية)، ‎null‎ لو مفيش موعد. */
function useCountdown(deadline: string | null) {
  const target = deadline ? Date.parse(deadline) : null
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (target === null) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [target])
  return target === null ? null : Math.max(0, Math.round((target - now) / 1000))
}

function formatLeft(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** حبّة الحالة بتفتح قايمة (نفس قايمة «الحساب»): اختيار مسودة/منشورة/… بيتحفظ على طول من غير فتح المحرر. */
function StatusSelect({ invitation, choices }: { invitation: InvitationRow; choices: string[] }) {
  const { t } = useTranslation()
  const labels = useLabels()
  const toast = useToast()
  const save = useSetInvitationStatus()
  const status = save.isPending && save.variables ? save.variables.status : invitation.status

  function choose(next: string) {
    if (next === status) return
    save.mutate(
      { id: invitation.id, status: next },
      {
        onSuccess: () =>
          toast.success(t('dashboard.invitations.statusSaved', { title: invitation.title, status: labels.status(next) })),
        onError: toast.fail,
      },
    )
  }

  return (
    <RowMenu
      label={labels.status(status)}
      buttonClassName={`pill pill--${status} status-pick`}
      caret={null}
      popClassName="account-pop"
      disabled={save.isPending}
    >
      <RowMenuTitle>{t('dashboard.invitations.changeStatus')}</RowMenuTitle>
      {choices.map((value) => (
        <button
          key={value}
          type="button"
          className={`rowmenu-item account-opt status-opt status-opt--${value}${value === status ? ' is-current' : ''}`}
          aria-pressed={value === status}
          onClick={() => choose(value)}
        >
          <span className="account-opt-label">
            <i aria-hidden="true" />
            {labels.status(value)}
          </span>
          {value === status && (
            <svg className="account-opt-check" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m5 12.5 4.2 4.2L19 7" />
            </svg>
          )}
        </button>
      ))}
    </RowMenu>
  )
}

/** خانة «المدفوع»: بتتحفظ لما تسيبها أو تدوس Enter؛ Esc بيرجّع القيمة القديمة. */
function PaidInput({ invitation }: { invitation: InvitationRow }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSetInvitationPaid()
  const initial = invitation.paidAmount === '0' ? '' : invitation.paidAmount

  function commit(input: HTMLInputElement) {
    const value = input.value.trim()
    if (value === initial) return
    save.mutate(
      { id: invitation.id, paidAmount: value },
      {
        onSuccess: (res) => {
          input.value = res.paidAmount === '0' ? '' : res.paidAmount
          toast.success(t('dashboard.invitations.paidSaved', { title: invitation.title }))
        },
        onError: (error) => {
          input.value = initial
          toast.fail(error)
        },
      },
    )
  }

  return (
    <label className={initial ? 'paid-field is-paid' : 'paid-field'}>
    <input
      key={initial}
      className="paid-input"
      type="text"
      inputMode="decimal"
      dir="ltr"
      defaultValue={initial}
      placeholder="—"
      aria-label={t('dashboard.invitations.cols.paid')}
      disabled={save.isPending}
      onBlur={(event) => commit(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          event.currentTarget.value = initial
          event.currentTarget.blur()
        }
      }}
    />
      <span>{t('dashboard.invitations.currency')}</span>
    </label>
  )
}
