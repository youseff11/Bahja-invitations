import type { ClientFollowup, RsvpStatus } from '../types'

/** شاشات صفحة صاحب الدعوة. الشاشة الحالية في ‎?tab=‎ فالرجوع والتحديث بيفضلوا عليها. */
export type ClientView = 'home' | 'replies' | 'guests' | 'passes' | 'wishes' | 'more'

export type StatusFilter = RsvpStatus | 'all'
export const STATUSES: RsvpStatus[] = ['attending', 'maybe', 'declined']

/** الشاشات المفعّلة في الدعوة دي بس، بترتيب البار. من غير أي ميزة = الرئيسية لوحدها. */
export function clientViews(
  data: Pick<ClientFollowup, 'hasRsvp' | 'hasQr' | 'hasGuestbook' | 'guestManager'>,
): ClientView[] {
  const views: ClientView[] = []
  if (data.hasRsvp) views.push('replies')
  if (data.guestManager) views.push('guests')
  if (data.hasQr) views.push('passes')
  if (data.hasGuestbook) views.push('wishes')
  return views.length ? ['home', ...views, 'more'] : ['home']
}

/** تبويبات البار: المعازيم والتصاريح تبويب واحد لو الاتنين شغّالين، عشان البار مايزيدش عن خمسة. */
export const navViews = (views: ClientView[]) =>
  views.includes('guests') ? views.filter((view) => view !== 'passes') : views

export const activeNav = (view: ClientView, views: ClientView[]): ClientView =>
  view === 'passes' && views.includes('guests') ? 'guests' : view

/** تبويب مش موجود أو مقفول في الدعوة = الرئيسية. */
export const readView = (params: URLSearchParams, views: ClientView[]): ClientView =>
  views.find((view) => view === params.get('tab')) ?? 'home'

export const readStatus = (params: URLSearchParams): StatusFilter =>
  STATUSES.find((status) => status === params.get('status')) ?? 'all'

/** رابط الشاشة — باقي اللي في العنوان (زي ‎?v=‎) بيفضل زي ما هو. */
export function viewSearch(params: URLSearchParams, view: ClientView, status: StatusFilter = 'all'): string {
  const next = new URLSearchParams(params)
  next.delete('tab')
  next.delete('status')
  if (view !== 'home') next.set('tab', view)
  if (status !== 'all') next.set('status', status)
  const text = next.toString()
  return text ? `?${text}` : ''
}

/** كل اللي جايين فعلاً: اللي أكّدوا ومعاهم مرافقينهم. */
export const expectedPeople = (rows: ClientFollowup['rsvpRows']) =>
  rows.reduce((total, row) => (row.status === 'attending' ? total + 1 + row.companions : total), 0)
