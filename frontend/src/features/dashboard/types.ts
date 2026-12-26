/** أشكال بيانات ‎/api/v1/dashboard/‎ — بتتطابق مع system/api/dashboard*.py. */

import type { TemplatesLayout } from '@/api/types'

export interface Choice {
  value: string
  label: string
}

export interface OverviewResponse {
  stats: {
    invitations: number
    published: number
    ordersNew: number
    customers: number
    templates: number
    guests: number
    attending: number
    views: number
  }
  recentInvitations: {
    id: number
    title: string
    customerName: string
    templateName: string
    status: string
    editorUrl: string
  }[]
  recentRsvps: {
    id: number
    name: string
    invitationTitle: string
    status: string
    companions: number
    createdLabel: string
  }[]
}

export interface AnalyticsResponse {
  totals: { views: number; attending: number; declined: number }
  invitations: { id: number; title: string; status: string; views: number; rsvps: number; guests: number }[]
  chart: { label: string; views: number; rsvps: number }[]
}

export interface OrderRow {
  id: number
  customerName: string
  customerPhone: string
  planName: string
  addons: { name: string; price: string }[]
  total: string
  templateName: string
  eventType: string
  eventDate: string
  status: string
  adminUrl: string
}

export interface OrdersResponse {
  status: string
  statusChoices: Choice[]
  results: OrderRow[]
}

export type PaymentStatus = 'unpaid' | 'deposit' | 'paid' | 'gift'

export interface InvitationRow {
  id: number
  title: string
  slug: string
  customerName: string
  templateName: string
  status: string
  guests: number
  rsvps: number
  views: number
  paidAmount: string
  /** «الحساب»: لسه / عربون / دفع بالكامل / هدية — «لسه» بس بترجّع الدعوة المنشورة مسودة عند ‎unpaidDeadline‎. */
  paymentStatus: PaymentStatus
  unpaidDeadline: string | null
  createdAt: string | null
  createdLabel: string
  createdTitle: string
  url: string
  clientUrl: string
  venueUrl: string
  editorUrl: string
}

/** دعوة في صفحة «نماذج»: باسم قالبها، و‎cover‎ غلافها هي (أو غلاف القالب لو مالهاش). ‎isLive‎ = رابطها بيفتح عند العميل. */
export interface SampleRow {
  id: number
  templateId: number
  templateName: string
  templateCover: string | null
  cover: string | null
  names: string
  eventType: string
  status: string
  isLive: boolean
  favorite: boolean
  url: string
}

export interface InvitationFilters {
  q: string
  status: string
  template: string
}

export interface InvitationsResponse {
  filters: InvitationFilters
  paymentChoices: PaymentStatus[]
  statusChoices: Choice[]
  templateChoices: { id: number; name: string }[]
  /** مجموع «المدفوع» للدعوات اللي في القايمة (بعد الفلتر) */
  totalPaid: string
  settlement: SettlementInfo
  results: InvitationRow[]
  /** عدد الدعوات اللي في سلة المحذوفات */
  trashCount: number
}

/** دعوة في سلة المحذوفات: مسودة ومخفية من الموقع لحد ما تترجع أو تتمسح نهائي. */
export interface TrashRow {
  id: number
  title: string
  slug: string
  customerName: string
  templateName: string
  guests: number
  rsvps: number
  paidAmount: string
  deletedAt: string | null
  deletedLabel: string
  createdLabel: string
}

/** خانة التصفية بين الشريكين — لكل الدعوات من غير الفلتر */
export interface SettlementInfo {
  pending: string
  lastAmount: string | null
  lastAt: string | null
  lastLabel: string | null
}

export interface InvitationOptions {
  templates: { id: number; name: string; cover: string | null; isActive: boolean; variantOf: number | null }[]
  plans: { id: number; name: string; price: string }[]
  customers: { id: number; name: string; phone: string }[]
  eventTypes: string[]
}

export interface InvitationCreateBody {
  templateId: string
  planId: string
  customerId: string
  customerName: string
  customerPhone: string
  customerEmail: string
  nameOne: string
  nameTwo: string
  eventType: string
}

export interface TemplateRow {
  id: number
  slug: string
  name: string
  description: string
  category: string
  categoryLabel: string
  source: string
  sourceLabel: string
  blocks: number
  uses: number
  isActive: boolean
  cover: string | null
  /** لون من قالب تاني (الأساسي) — ‎null‎ = لوحده أو هو الأساسي */
  variantOf: number | null
  color: string
  colorName: string
  colorNameEn: string
  editorUrl: string
  adminUrl: string
  previewUrl: string
}

/** قالب في مجموعة ألوان — أول واحد في القايمة هو الأساسي. */
export interface VariantMember {
  id: number
  color: string
  colorName: string
  colorNameEn: string
}

export interface TemplatesResponse {
  categories: Choice[]
  results: TemplateRow[]
}

export interface TemplateImportResult {
  id: number
  name: string
  blocks: number
  chars: number
  tracks: number
  scripts: number
  thinContent: boolean
}

export interface FontRow {
  id: number
  name: string
  nameEn: string
  family: string
  weight: number
  style: string
  styleLabel: string
  url: string
  isActive: boolean
}

/** خطة/نتيجة مسح المقطوعات المكررة (‎POST /dashboard/music/dedupe/‎). */
export interface DedupeResult {
  dryRun: boolean
  removeCount: number
  keepCount: number
  repointedDocs: number
  freedBytes: number
  groups: { name: string; keepId: number; removeCount: number }[]
}

export interface TrackRow {
  id: number
  name: string
  note: string
  url: string
  order: number
  isActive: boolean
}

export interface ClipRow {
  id: number
  name: string
  note: string
  url: string
  posterUrl: string
  secondsLabel: string
  order: number
  isActive: boolean
}

/** فيديو في مكتبة الفيديوهات العامة (أصل ‎kind=video‎ لسه ماتحدّدش افتتاحية). */
export interface VideoRow {
  id: number
  name: string
  url: string
  posterUrl: string
  sizeLabel: string
  owner: string
  createdAt: string
}

/** صورة في مكتبة الصور العامة (أصل ‎kind=image‎) — ‎dupGroup‎ فاضي لو مش مكررة. */
export interface ImageRow {
  id: number
  name: string
  url: string
  thumbUrl: string
  width: number
  height: number
  sizeBytes: number
  sizeLabel: string
  owner: string
  ownerKind: 'invitation' | 'template' | ''
  createdAt: string
  /** مستخدمة في قالب أو دعوة — مابتتمسحش يدوياً. */
  used: boolean
  /** بصمة مجموعة الصور المتطابقة بايت ببايت (فاضية لو مفيش نسخة تانية). */
  dupGroup: string
  dupCount: number
}

export interface ImagesResponse {
  results: ImageRow[]
  /** عدد النسخ الزيادة المتطابقة — اللي هيمسحها «مسح المكرر». */
  duplicateExtra: number
}

export interface PlanRow {
  id: number
  name: string
  price: string
  oldPrice: string
  features: string[]
  isFeatured: boolean
  isActive: boolean
  adminUrl: string
}

export interface AddonRow {
  id: number
  name: string
  nameEn: string
  code: string
  price: string
  priceValue: string
  description: string
  plans: { id: number; name: string }[]
  planIds: number[]
  isActive: boolean
  sortOrder: number
}

export interface PlansResponse {
  addons: AddonRow[]
  plans: PlanRow[]
  planChoices: { id: number; name: string }[]
  featureKeys: string[]
}

export interface AddonBody {
  name: string
  nameEn: string
  code: string
  price: string
  description: string
  plans: number[]
  isActive: boolean
  sortOrder: number
}

export interface PlanQuickBody {
  name: string
  price: string
  oldPrice: string
  isActive: boolean
}

export interface SiteValues {
  plansPublic: boolean
  darkModeEnabled: boolean
  translationEnabled: boolean
  templatesMobileColumns: 1 | 2
  ordersEnabled: boolean
  whatsappEnabled: boolean
  whatsappNumber: string
  whatsappFloatEnabled: boolean
  whatsappCtaMessage: string
  previewCtaEnabled: boolean
  previewCtaText: string
  whatsappMessage: string
  facebookEnabled: boolean
  facebookUrl: string
  instagramEnabled: boolean
  instagramUrl: string
}

export interface SiteResponse {
  values: SiteValues
  state: {
    previewCtaEnabled: boolean
    previewCtaReady: boolean
    whatsappNumber: string
    facebookLinked: boolean
    instagramLinked: boolean
    ordersEnabled: boolean
    whatsappFloatEnabled: boolean
    whatsappFloatReady: boolean
  }
  sample: { name: string; previewUrl: string } | null
}

/** قسم «اعملوا دعوتكم بذوقكم»: القوالب المختارة والقوالب المتاحة بأجزائها. */
export interface ComposeSettings {
  selected: number[]
  max: number
  layout: TemplatesLayout
  layouts: TemplatesLayout[]
  templates: { id: number; name: string; isActive: boolean; parts: string[]; intro: string; cover: string; variantOf: number | null }[]
}

/** فيديو الدعوة (‎system/api/videos.py‎). */
export interface InvitationVideoInfo {
  /** مفتاح GitHub محطوط على السيرفر. */
  configured: boolean
  state: 'none' | 'queued' | 'running' | 'ready' | 'failed'
  progress: number
  error: string
  file: { url: string; name: string; size: number; duration: number; madeAt: string | null } | null
  outdated: boolean
  clientEnabled: boolean
}
