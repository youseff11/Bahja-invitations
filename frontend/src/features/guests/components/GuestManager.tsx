import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/api/client'
import { useClientGuests } from '../api'
import { Icon } from '../client/icons'
import { ListTools, PagedList } from '../client/ListTools'
import { StatusPill } from '../client/ReplyRow'
import { matches } from '../client/search'
import { parseGuestList } from '../guestManager'
import { absoluteUrl, namedPath } from '../links'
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

/** خانة الاسم — نفسها للإضافة والتعديل. */
function GuestFields({ idPrefix, initial, submitLabel, pending, onSubmit, onCancel }: FieldsProps) {
  const { t } = useTranslation()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    onSubmit({ name: String(new FormData(form).get('name')).trim() }, form)
  }

  return (
    <form className="cf-form" onSubmit={submit}>
      <label className="cf-field" htmlFor={`${idPrefix}-name`}>
        <span>{t('guests.manager.name')}</span>
        <input id={`${idPrefix}-name`} name="name" required pattern=".*\S.*" maxLength={120} defaultValue={initial?.name} />
      </label>
      <div className="cf-form-buttons">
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
  manager: NonNullable<ClientFollowup['guestManager']>
}

/** صاحب الدعوة بيضيف معازيمه وينسخ لكل واحد رابطه الخاص. بتظهر لما الخاصية تتفعّل للدعوة. */
export function GuestManager({ slug, token, manager }: Props) {
  const { t } = useTranslation()
  const { add, update, remove } = useClientGuests(slug, token)
  const [bulk, setBulk] = useState(false)
  const [list, setList] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'unsent'>('all')
  const [editing, setEditing] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [flash, setFlash] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const { rows, canSend } = manager
  const sentCount = rows.filter((row) => row.sent).length
  const shown = rows.filter((row) => (filter === 'all' || !row.sent) && matches(search, row.name))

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

  return (
    <>
      <section className="cf-card">
        {rows.length === 0 && <p className="cf-note">{t('guests.manager.note')}</p>}
        {!canSend && <p className="cf-wait">{t('guests.manager.notLive')}</p>}

        <div className="cf-chips" role="group" aria-label={t('guests.manager.addMode')}>
          <button type="button" className="cf-chip" aria-pressed={!bulk} onClick={() => setBulk(false)}>
            {t('guests.manager.single')}
          </button>
          <button type="button" className="cf-chip" aria-pressed={bulk} onClick={() => setBulk(true)}>
            {t('guests.manager.bulk')}
          </button>
        </div>

        {bulk ? (
          <form className="cf-form cf-form--list" onSubmit={submitList}>
            <label className="cf-field" htmlFor="manager-list">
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
      </section>

      <section className="cf-card">
        {rows.length > 0 && (
          <>
            <ListTools
              placeholder={t('guests.manager.search')}
              search={search}
              onSearch={setSearch}
              chips={[
                { id: 'all', label: t('guests.client.all'), count: rows.length },
                { id: 'unsent', label: t('guests.manager.unsentOnly'), count: rows.length - sentCount },
              ]}
              active={filter}
              onPick={setFilter}
            />
            <div className="cf-bar">
              <span className="cf-meta">{t('guests.manager.progress', { sent: sentCount, total: rows.length })}</span>
            </div>
          </>
        )}
        <PagedList rows={shown} empty={rows.length ? t('guests.manager.noMatch') : t('guests.manager.empty')}>
          {(row) =>
            editing === row.id ? (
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
            ) : (
              <li key={row.id} className="cf-guest">
                <div className="cf-guest-who">
                  <strong>{row.name}</strong>
                  {row.rsvpStatus && <StatusPill status={row.rsvpStatus} />}
                  {row.sent && (
                    <span className="cf-done">
                      <Icon name="check" />
                      {t('guests.manager.sent')}
                    </span>
                  )}
                </div>
                {deleting === row.id ? (
                  <div className="cf-actions cf-actions--ask">
                    <span>{t('guests.manager.confirmDelete')}</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--danger"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(row.id, { onError, onSettled: () => setDeleting(null) })}
                    >
                      {t('guests.manager.deleteYes')}
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => setDeleting(null)}>
                      {t('guests.manager.cancel')}
                    </button>
                  </div>
                ) : (
                  <div className="cf-actions">
                    {canSend && (
                      <CopyButton
                        className={`btn ${row.sent ? 'btn--ghost' : 'btn--gold'}`}
                        text={absoluteUrl(namedPath(slug, row.name, row.token))}
                        onCopied={() => !row.sent && update.mutate({ id: row.id, input: { sent: true } }, { onError })}
                      >
                        {row.sent ? t('guests.manager.copyAgain') : t('guests.manager.copy')}
                      </CopyButton>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost cf-icon-btn"
                      aria-label={t('guests.manager.edit')}
                      title={t('guests.manager.edit')}
                      onClick={() => setEditing(row.id)}
                    >
                      <Icon name="edit" />
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--danger cf-icon-btn"
                      aria-label={t('guests.manager.delete')}
                      title={t('guests.manager.delete')}
                      onClick={() => setDeleting(row.id)}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                )}
              </li>
            )
          }
        </PagedList>
      </section>
    </>
  )
}
