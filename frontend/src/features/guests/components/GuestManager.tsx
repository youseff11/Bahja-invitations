import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/api/client'
import { useClientGuests } from '../api'
import { parseGuestList, whatsappInviteUrl } from '../guestManager'
import { absoluteUrl, personalPath } from '../links'
import { rsvpLabel } from '../scanner/useScanFlow'
import type { ClientFollowup, ClientGuestInput, ClientGuestRow } from '../types'
import { CopyButton } from './CopyButton'

interface FieldsProps {
  idPrefix: string
  initial?: ClientGuestRow
  submitLabel: string
  pending: boolean
  onSubmit: (input: ClientGuestInput, form: HTMLFormElement) => void
  onCancel?: () => void
}

/** الاسم والرقم والمرافقين — نفس الحقول للإضافة والتعديل. */
function GuestFields({ idPrefix, initial, submitLabel, pending, onSubmit, onCancel }: FieldsProps) {
  const { t } = useTranslation()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    onSubmit(
      {
        name: String(values.get('name')).trim(),
        phone: String(values.get('phone')).trim(),
        plusOnesAllowed: Number(values.get('plusOnes') || 0),
      },
      form,
    )
  }

  return (
    <form className="guest-manager-form" onSubmit={submit}>
      <label className="guest-manager-field guest-manager-field--name" htmlFor={`${idPrefix}-name`}>
        <span>{t('guests.manager.name')}</span>
        <input id={`${idPrefix}-name`} name="name" required pattern=".*\S.*" maxLength={120} defaultValue={initial?.name} />
      </label>
      <label className="guest-manager-field" htmlFor={`${idPrefix}-phone`}>
        <span>{t('guests.manager.phone')}</span>
        <input id={`${idPrefix}-phone`} name="phone" type="tel" dir="ltr" maxLength={40} defaultValue={initial?.phone} />
      </label>
      <label className="guest-manager-field guest-manager-field--small" htmlFor={`${idPrefix}-plus`}>
        <span>{t('guests.manager.plusOnes')}</span>
        <input id={`${idPrefix}-plus`} name="plusOnes" type="number" inputMode="numeric" min={0} max={20} defaultValue={initial?.plusOnesAllowed ?? 0} />
      </label>
      <div className="guest-manager-buttons">
        <button className="btn btn--gold" type="submit" disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button className="btn btn--ghost" type="button" onClick={onCancel}>
            {t('guests.manager.cancel')}
          </button>
        )}
      </div>
    </form>
  )
}

interface Props {
  slug: string
  token: string
  names: string
  manager: NonNullable<ClientFollowup['guestManager']>
}

/** صاحب الدعوة بيضيف معازيمه ويبعت لكل واحد رابطه باسمه على واتساب. بتظهر لما الخاصية تتفعّل للدعوة. */
export function GuestManager({ slug, token, names, manager }: Props) {
  const { t } = useTranslation()
  const { add, update, remove } = useClientGuests(slug, token)
  const [bulk, setBulk] = useState(false)
  const [list, setList] = useState('')
  const [search, setSearch] = useState('')
  const [unsentOnly, setUnsentOnly] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [flash, setFlash] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const { rows, canSend } = manager
  const sentCount = rows.filter((row) => row.sent).length
  const needle = search.trim().toLowerCase()
  const shown = rows.filter(
    (row) => (!unsentOnly || !row.sent) && (!needle || row.name.toLowerCase().includes(needle) || row.phone.includes(needle)),
  )

  function onError(error: unknown) {
    const text =
      error instanceof ApiError
        ? Object.values(error.fields ?? {})[0] || error.message || t('errors.generic')
        : t('errors.network')
    setFlash({ kind: 'error', text })
  }

  function addGuests(guests: ClientGuestInput[], done: () => void) {
    add.mutate(guests, {
      onSuccess: ({ created, skipped }) => {
        done()
        setFlash({
          kind: 'success',
          text: skipped ? t('guests.manager.addedSkipped', { created, skipped }) : t('guests.manager.added', { created }),
        })
      },
      onError,
    })
  }

  function submitList(event: FormEvent) {
    event.preventDefault()
    const { guests, badLines } = parseGuestList(list)
    if (badLines.length) {
      setFlash({ kind: 'error', text: t('guests.manager.badLines', { lines: badLines.slice(0, 10).join('، ') }) })
    } else if (guests.length) {
      addGuests(guests, () => setList(''))
    }
  }

  function markSent(row: ClientGuestRow, sent: boolean) {
    update.mutate({ id: row.id, input: { sent } }, { onError })
  }

  return (
    <section className="client-followup-section guest-manager no-print" aria-labelledby="manager-title">
      <div className="client-followup-section-head">
        <div>
          <p className="client-followup-kicker">{t('guests.manager.kicker')}</p>
          <h2 id="manager-title">{t('guests.manager.title')}</h2>
        </div>
        {rows.length > 0 && (
          <span className="client-followup-count">{t('guests.manager.progress', { sent: sentCount, total: rows.length })}</span>
        )}
      </div>

      <div className="guest-manager-body">
        <p className="guest-manager-note">{t('guests.manager.note')}</p>
        {!canSend && <p className="guest-manager-wait">{t('guests.manager.notLive')}</p>}

        <div className="guest-manager-modes">
          <button type="button" className={`btn btn--sm ${bulk ? 'btn--ghost' : 'btn--gold'}`} aria-pressed={!bulk} onClick={() => setBulk(false)}>
            {t('guests.manager.single')}
          </button>
          <button type="button" className={`btn btn--sm ${bulk ? 'btn--gold' : 'btn--ghost'}`} aria-pressed={bulk} onClick={() => setBulk(true)}>
            {t('guests.manager.bulk')}
          </button>
        </div>

        {bulk ? (
          <form className="guest-manager-list-form" onSubmit={submitList}>
            <label className="guest-manager-field" htmlFor="manager-list">
              <span>{t('guests.manager.bulkHelp')}</span>
              <textarea
                id="manager-list"
                rows={6}
                required
                value={list}
                placeholder={t('guests.manager.bulkExample')}
                onChange={(event) => setList(event.target.value)}
              />
            </label>
            <button className="btn btn--gold" type="submit" disabled={add.isPending}>
              {t('guests.manager.addList')}
            </button>
          </form>
        ) : (
          <GuestFields
            idPrefix="manager-new"
            submitLabel={t('guests.manager.add')}
            pending={add.isPending}
            onSubmit={(input, form) =>
              addGuests([input], () => {
                form.reset()
                form.querySelector('input')?.focus()
              })
            }
          />
        )}

        {flash && (
          <p className={`flash flash--${flash.kind}`} role={flash.kind === 'error' ? 'alert' : 'status'}>
            {flash.text}
          </p>
        )}

        {rows.length > 0 && (
          <div className="guest-manager-filter">
            <input
              type="search"
              aria-label={t('guests.manager.search')}
              placeholder={t('guests.manager.search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <label>
              <input type="checkbox" checked={unsentOnly} onChange={(event) => setUnsentOnly(event.target.checked)} />
              {t('guests.manager.unsentOnly')}
            </label>
          </div>
        )}

        <ul className="guest-manager-rows">
          {shown.map((row) => {
            if (editing === row.id) {
              return (
                <li key={row.id}>
                  <GuestFields
                    idPrefix={`manager-${row.id}`}
                    initial={row}
                    submitLabel={t('guests.manager.save')}
                    pending={update.isPending}
                    onCancel={() => setEditing(null)}
                    onSubmit={(input) =>
                      update.mutate(
                        { id: row.id, input },
                        {
                          onSuccess: () => {
                            setEditing(null)
                            setFlash(null)
                          },
                          onError,
                        },
                      )
                    }
                  />
                </li>
              )
            }
            const link = absoluteUrl(personalPath(slug, row.token))
            return (
              <li key={row.id}>
                <div className="guest-manager-who">
                  <strong>{row.name}</strong>
                  <span className="guest-manager-meta">
                    {row.phone && <bdi dir="ltr">{row.phone}</bdi>}
                    {row.plusOnesAllowed > 0 && <span>{t('guests.manager.plus', { n: row.plusOnesAllowed })}</span>}
                    {row.rsvpStatus && (
                      <span className={`client-followup-pill client-followup-pill--${row.rsvpStatus}`}>
                        {rsvpLabel(t, row.rsvpStatus)}
                      </span>
                    )}
                  </span>
                </div>
                {deleting === row.id ? (
                  <div className="guest-manager-buttons">
                    <span className="guest-manager-ask">{t('guests.manager.confirmDelete')}</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--danger btn--sm"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(row.id, { onError, onSettled: () => setDeleting(null) })}
                    >
                      {t('guests.manager.deleteYes')}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDeleting(null)}>
                      {t('guests.manager.cancel')}
                    </button>
                  </div>
                ) : (
                  <div className="guest-manager-buttons">
                    {canSend && (
                      <>
                        <a
                          className={`btn btn--sm ${row.sent ? 'btn--ghost' : 'btn--gold'}`}
                          target="_blank"
                          rel="noopener"
                          href={whatsappInviteUrl(row.phone, t('guests.manager.message', { name: row.name, link, names }))}
                          onClick={() => !row.sent && markSent(row, true)}
                        >
                          {row.sent ? t('guests.manager.resend') : t('guests.manager.send')}
                        </a>
                        <CopyButton className="btn btn--ghost btn--sm" text={link}>
                          {t('guests.manager.copy')}
                        </CopyButton>
                        <button
                          type="button"
                          className={`btn btn--ghost btn--sm${row.sent ? ' guest-manager-sent' : ''}`}
                          aria-pressed={row.sent}
                          onClick={() => markSent(row, !row.sent)}
                        >
                          {row.sent ? t('guests.manager.sent') : t('guests.manager.markSent')}
                        </button>
                      </>
                    )}
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(row.id)}>
                      {t('guests.manager.edit')}
                    </button>
                    <button type="button" className="btn btn--ghost btn--danger btn--sm" onClick={() => setDeleting(row.id)}>
                      {t('guests.manager.delete')}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {shown.length === 0 && (
          <p className="client-followup-empty">{rows.length ? t('guests.manager.noMatch') : t('guests.manager.empty')}</p>
        )}
      </div>
    </section>
  )
}
