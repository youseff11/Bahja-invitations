import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { TemplatesLayout } from '@/api/types'
import type {
  AddonBody,
  AddonRow,
  AnalyticsResponse,
  ComposeSettings,
  ClipRow,
  FontRow,
  ImageRow,
  ImagesResponse,
  InvitationCreateBody,
  InvitationFilters,
  InvitationOptions,
  InvitationsResponse,
  InvitationVideoInfo,
  OrdersResponse,
  OverviewResponse,
  PaymentStatus,
  PlanQuickBody,
  PlanRow,
  PlansResponse,
  SampleRow,
  SettlementInfo,
  SiteResponse,
  SiteValues,
  TemplateImportResult,
  TrashRow,
  TemplatesResponse,
  TrackRow,
  VariantMember,
  VideoRow,
  DedupeResult,
} from './types'

/** كل استعلامات اللوحة تحت ‎['dashboard']‎ — أي تعديل بيبطّلها كلها (البيانات صغيرة وشغّالة على نفس القاعدة). */
const ROOT = ['dashboard'] as const

export const dashKeys = {
  overview: [...ROOT, 'overview'] as const,
  analytics: [...ROOT, 'analytics'] as const,
  orders: (status: string) => [...ROOT, 'orders', status] as const,
  invitations: (filters: InvitationFilters) => [...ROOT, 'invitations', filters] as const,
  invitationOptions: [...ROOT, 'invitation-options'] as const,
  invitationsTrash: [...ROOT, 'invitations-trash'] as const,
  samples: [...ROOT, 'samples'] as const,
  invitationVideo: (id: number) => [...ROOT, 'invitation-video', id] as const,
  templates: [...ROOT, 'templates'] as const,
  library: (kind: LibraryKind) => [...ROOT, 'library', kind] as const,
  videos: [...ROOT, 'videos'] as const,
  images: [...ROOT, 'images'] as const,
  plans: [...ROOT, 'plans'] as const,
  site: [...ROOT, 'site'] as const,
  siteCompose: [...ROOT, 'site-compose'] as const,
}

function useInvalidatingMutation<TData, TVars>(
  mutationFn: (vars: TVars) => Promise<TData>,
  alsoInvalidate: readonly unknown[][] = [],
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ROOT }),
        ...alsoInvalidate.map((queryKey) => qc.invalidateQueries({ queryKey })),
      ])
    },
  })
}

// ---------------------------------------------------------------- القراءة
/** خيارات كل استعلام قراءة — بيستخدمها الـhook والجلب المسبق (‎prefetch.ts‎) بنفس المفتاح بالظبط. */
export const dashQueries = {
  overview: () => queryOptions({ queryKey: dashKeys.overview, queryFn: () => api<OverviewResponse>('/dashboard/overview/') }),
  analytics: () => queryOptions({ queryKey: dashKeys.analytics, queryFn: () => api<AnalyticsResponse>('/dashboard/analytics/') }),
  orders: (status: string) =>
    queryOptions({
      queryKey: dashKeys.orders(status),
      queryFn: () => api<OrdersResponse>('/dashboard/orders/', { query: { status } }),
    }),
  invitations: (filters: InvitationFilters) =>
    queryOptions({
      queryKey: dashKeys.invitations(filters),
      queryFn: () => api<InvitationsResponse>('/dashboard/invitations/', { query: { ...filters } }),
    }),
  samples: () =>
    queryOptions({
      queryKey: dashKeys.samples,
      queryFn: () => api<{ results: SampleRow[] }>('/dashboard/invitations/samples/'),
    }),
  templates: () => queryOptions({ queryKey: dashKeys.templates, queryFn: () => api<TemplatesResponse>('/dashboard/templates/') }),
  plans: () => queryOptions({ queryKey: dashKeys.plans, queryFn: () => api<PlansResponse>('/dashboard/plans/') }),
  site: () => queryOptions({ queryKey: dashKeys.site, queryFn: () => api<SiteResponse>('/dashboard/site/') }),
  videos: () =>
    queryOptions({ queryKey: dashKeys.videos, queryFn: () => api<{ results: VideoRow[] }>('/dashboard/videos/') }),
  images: () => queryOptions({ queryKey: dashKeys.images, queryFn: () => api<ImagesResponse>('/dashboard/images/') }),
  library: <K extends LibraryKind>(kind: K) =>
    queryOptions({
      queryKey: dashKeys.library(kind),
      // ‎duplicateExtra‎: تلميح بعدد النسخ الزيادة بالاسم (مكتبة الموسيقى بس)
      queryFn: () => api<{ results: LibraryRows[K][]; duplicateExtra?: number }>(`/dashboard/${kind}/`),
    }),
}

export function useOverview() {
  return useQuery(dashQueries.overview())
}

export function useAnalytics() {
  return useQuery(dashQueries.analytics())
}

export function useOrders(status: string) {
  return useQuery({ ...dashQueries.orders(status), placeholderData: keepPreviousData })
}

export function useInvitations(filters: InvitationFilters) {
  return useQuery({ ...dashQueries.invitations(filters), placeholderData: keepPreviousData })
}

export function useSamples() {
  return useQuery(dashQueries.samples())
}

export function useInvitationOptions() {
  return useQuery({
    queryKey: dashKeys.invitationOptions,
    queryFn: () => api<InvitationOptions>('/dashboard/invitations/options/'),
  })
}

export function useTemplatesList() {
  return useQuery(dashQueries.templates())
}

export function usePlans() {
  return useQuery(dashQueries.plans())
}

export function useSiteSettings() {
  return useQuery(dashQueries.site())
}

// ---------------------------------------------------------------- الدعوات
export function useDuplicateInvitation() {
  return useInvalidatingMutation((id: number) =>
    api<{ id: number; title: string; sourceTitle: string }>(`/dashboard/invitations/${id}/duplicate/`, {
      method: 'POST',
    }),
  )
}

/** «حذف» من الجدول = نقل لسلة المحذوفات (مسودة ومخفية) — مش مسح. */
export function useDeleteInvitation() {
  return useInvalidatingMutation((id: number) =>
    api<{ deleted: boolean; trashed: boolean; title: string }>(`/dashboard/invitations/${id}/`, { method: 'DELETE' }),
  )
}

export function useInvitationsTrash() {
  return useQuery({
    queryKey: dashKeys.invitationsTrash,
    queryFn: () => api<{ results: TrashRow[] }>('/dashboard/invitations/trash/'),
  })
}

/** ترجّع الدعوة من السلة لقايمة الدعوات (مسودة). */
export function useRestoreInvitation() {
  return useInvalidatingMutation((id: number) =>
    api<{ id: number; title: string; status: string }>(`/dashboard/invitations/${id}/restore/`, { method: 'POST' }),
  )
}

/** مسح نهائي من السلة: الدعوة وضيوفها وردودها وملفاتها. */
export function usePurgeInvitation() {
  return useInvalidatingMutation((id: number) =>
    api<{ deleted: boolean; title: string }>(`/dashboard/invitations/${id}/purge/`, { method: 'DELETE' }),
  )
}

/** «المدفوع» اليدوي في جدول الدعوات — بيعيد تحميل القايمة عشان الإجمالي يتحدّث. */
export function useSetInvitationPaid() {
  return useInvalidatingMutation(({ id, paidAmount }: { id: number; paidAmount: string }) =>
    api<{ id: number; paidAmount: string }>(`/dashboard/invitations/${id}/`, {
      method: 'PATCH',
      body: { paidAmount },
    }),
  )
}

/** حالة فيديو الدعوة؛ وهو بيتعمل بتتحدّث لوحدها. */
export function useInvitationVideo(id: number) {
  return useQuery({
    queryKey: dashKeys.invitationVideo(id),
    queryFn: () => api<InvitationVideoInfo>(`/dashboard/invitations/${id}/video/`),
    refetchInterval: ({ state: { data } }) => (data?.state === 'queued' || data?.state === 'running' ? 5000 : false),
  })
}

export function useCreateInvitationVideo(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api<InvitationVideoInfo>(`/dashboard/invitations/${id}/video/`, { method: 'POST' }),
    onSuccess: (data) => qc.setQueryData(dashKeys.invitationVideo(id), data),
    onError: () => qc.invalidateQueries({ queryKey: dashKeys.invitationVideo(id) }),
  })
}

export function useShareInvitationVideo(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clientEnabled: boolean) =>
      api<InvitationVideoInfo>(`/dashboard/invitations/${id}/video/`, { method: 'PATCH', body: { clientEnabled } }),
    onSuccess: (data) => qc.setQueryData(dashKeys.invitationVideo(id), data),
  })
}

/** نجمة «نماذج»: بتنوّر فوراً، ولو السيرفر رفض بترجع زي ما كانت. */
export function useStarSample() {
  const qc = useQueryClient()
  const set = (id: number, favorite: boolean) =>
    qc.setQueryData<{ results: SampleRow[] }>(dashKeys.samples, (data) =>
      data && { results: data.results.map((row) => (row.id === id ? { ...row, favorite } : row)) },
    )
  return useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) =>
      api<{ id: number; favorite: boolean }>(`/dashboard/invitations/${id}/`, { method: 'PATCH', body: { favorite } }),
    onMutate: async ({ id, favorite }) => {
      await qc.cancelQueries({ queryKey: dashKeys.samples })
      set(id, favorite)
    },
    onError: (_error, { id, favorite }) => set(id, !favorite),
  })
}

/** «تم التصفية»: اللي لسه متصفاش بين الشريكين يتسجّل ويرجع صفر. */
export function useSettle() {
  return useInvalidatingMutation(() =>
    api<{ settled: string; settlement: SettlementInfo }>('/dashboard/invitations/settle/', { method: 'POST' }),
  )
}

/** تغيير حالة الدعوة (مسودة/منشورة/…) من الجدول — بيعيد تحميل القايمة عشان العدادات تتحدّث. */
export function useSetInvitationStatus() {
  return useInvalidatingMutation(({ id, status }: { id: number; status: string }) =>
    api<{ id: number; status: string }>(`/dashboard/invitations/${id}/`, {
      method: 'PATCH',
      body: { status },
    }),
  )
}

/** «الحساب»: لسه / عربون / دفع بالكامل / هدية — «لسه» بس بترجّع الدعوة المنشورة مسودة بعد ساعة. */
export function useSetInvitationPaymentStatus() {
  return useInvalidatingMutation(({ id, paymentStatus }: { id: number; paymentStatus: PaymentStatus }) =>
    api<{ id: number; paymentStatus: PaymentStatus; unpaidDeadline: string | null }>(`/dashboard/invitations/${id}/`, {
      method: 'PATCH',
      body: { paymentStatus },
    }),
  )
}

export function useCreateInvitation() {
  return useInvalidatingMutation((body: InvitationCreateBody) =>
    api<{ id: number; editorUrl: string }>('/dashboard/invitations/', { method: 'POST', body }),
  )
}

// ---------------------------------------------------------------- القوالب
export function useToggleTemplate() {
  return useInvalidatingMutation((id: number) =>
    api<{ id: number; name: string; isActive: boolean }>(`/dashboard/templates/${id}/toggle/`, {
      method: 'POST',
    }),
  )
}

/** تعديل سريع للاسم/الوصف/التصنيف من كارت القالب — اللي مابيتبعتش مابيتغيّرش. */
export function useUpdateTemplate() {
  return useInvalidatingMutation(
    ({ id, body }: { id: number; body: { name?: string; description?: string; category?: string } }) =>
      api<{ id: number; name: string; description: string; category: string }>(`/dashboard/templates/${id}/`, {
        method: 'PATCH',
        body,
      }),
  )
}

/** ألوان نفس التصميم: القايمة بتستبدل مجموعة القالب كلها، وأول واحد هو الأساسي. */
export function useSaveTemplateVariants() {
  return useInvalidatingMutation(
    ({ id, members }: { id: number; members: VariantMember[] }) =>
      api<{ id: number; name: string; count: number }>(`/dashboard/templates/${id}/variants/`, {
        method: 'PUT',
        body: { members },
      }),
    [['public']],
  )
}

export function useDeleteTemplate() {
  return useInvalidatingMutation((id: number) =>
    api<{ deleted: boolean; name: string }>(`/dashboard/templates/${id}/`, { method: 'DELETE' }),
  )
}

export function useSetTemplateCover() {
  return useInvalidatingMutation(({ id, file }: { id: number; file: File }) => {
    const body = new FormData()
    body.set('coverImage', file)
    return api<{ id: number; name: string; cover: string | null }>(`/dashboard/templates/${id}/cover/`, {
      method: 'POST',
      body,
    })
  })
}

export function useRemoveTemplateCover() {
  return useInvalidatingMutation((id: number) =>
    api<{ id: number; name: string; cover: null }>(`/dashboard/templates/${id}/cover/`, {
      method: 'DELETE',
    }),
  )
}

export function useCreateTemplate() {
  return useInvalidatingMutation((body: FormData) =>
    api<{ id: number; name: string; editorUrl: string }>('/dashboard/templates/', {
      method: 'POST',
      body,
    }),
  )
}

export function useImportTemplate() {
  return useInvalidatingMutation((body: FormData) =>
    api<TemplateImportResult>('/dashboard/templates/import/', { method: 'POST', body }),
  )
}

// ---------------------------------------------------------------- المكتبات (خطوط / موسيقى / افتتاحيات)
export type LibraryKind = 'fonts' | 'music' | 'intros'

interface LibraryRows {
  fonts: FontRow
  music: TrackRow
  intros: ClipRow
}

export function useLibrary<K extends LibraryKind>(kind: K) {
  const path = `/dashboard/${kind}/`
  type Row = LibraryRows[K]
  const list = useQuery(dashQueries.library(kind))
  const create = useInvalidatingMutation((body: FormData) => api<Row>(path, { method: 'POST', body }))
  const toggle = useInvalidatingMutation((id: number) =>
    api<Row>(`${path}${id}/toggle/`, { method: 'POST' }),
  )
  const remove = useInvalidatingMutation((id: number) =>
    api<{ deleted: boolean; name: string }>(`${path}${id}/`, { method: 'DELETE' }),
  )
  // تعديل الاسم (الافتتاحيات بس لحد دلوقتي)
  const rename = useInvalidatingMutation(({ id, name }: { id: number; name: string }) =>
    api<Row>(`${path}${id}/`, { method: 'PATCH', body: { name } }),
  )
  return { list, create, toggle, remove, rename }
}

/** مكتبة الفيديوهات العامة: القايمة والرفع ونقل فيديو لمكتبة الافتتاحيات (بيختفي من هنا). */
export function useVideos() {
  const list = useQuery(dashQueries.videos())
  const create = useInvalidatingMutation((body: FormData) =>
    api<VideoRow>('/dashboard/videos/', { method: 'POST', body }),
  )
  const rename = useInvalidatingMutation(({ id, name }: { id: number; name: string }) =>
    api<VideoRow>(`/dashboard/videos/${id}/`, { method: 'PATCH', body: { name } }),
  )
  const toIntro = useInvalidatingMutation((id: number) =>
    api<ClipRow>(`/dashboard/videos/${id}/to-intro/`, { method: 'POST' }),
  )
  return { list, create, rename, toIntro }
}

/** مكتبة الصور العامة: القايمة والرفع وتسمية وحذف (واحدة أو مجموعة) ومسح المتطابق. */
export function useImages() {
  const list = useQuery(dashQueries.images())
  const create = useInvalidatingMutation((body: FormData) => api<ImageRow>('/dashboard/images/', { method: 'POST', body }))
  const rename = useInvalidatingMutation(({ id, name }: { id: number; name: string }) =>
    api<ImageRow>(`/dashboard/images/${id}/`, { method: 'PATCH', body: { name } }),
  )
  const remove = useInvalidatingMutation((id: number) =>
    api<{ deleted: number }>(`/dashboard/images/${id}/`, { method: 'DELETE' }),
  )
  const removeMany = useInvalidatingMutation((ids: number[]) =>
    api<{ deleted: number[] }>('/dashboard/images/bulk-delete/', { method: 'POST', body: { ids } }),
  )
  const dedupe = useInvalidatingMutation((dryRun: boolean) =>
    api<DedupeResult>('/dashboard/images/dedupe/', { method: 'POST', body: { dryRun } }),
  )
  return { list, create, rename, remove, removeMany, dedupe }
}

/** مسح المقطوعات المكررة: ‎dryRun=true‎ بيرجّع الخطة من غير تغيير، وبعده التنفيذ الفعلي. */
export function useDedupeMusic() {
  return useInvalidatingMutation((dryRun: boolean) =>
    api<DedupeResult>('/dashboard/music/dedupe/', { method: 'POST', body: { dryRun } }),
  )
}

// ---------------------------------------------------------------- الباقات والإضافات
export function useSavePlan() {
  return useInvalidatingMutation(({ id, body }: { id: number; body: PlanQuickBody }) =>
    api<PlanRow>(`/dashboard/plans/${id}/`, { method: 'PATCH', body }),
  )
}

export function useSaveAddon() {
  return useInvalidatingMutation(({ id, body }: { id: number | null; body: AddonBody }) =>
    id === null
      ? api<AddonRow>('/dashboard/addons/', { method: 'POST', body })
      : api<AddonRow>(`/dashboard/addons/${id}/`, { method: 'PATCH', body }),
  )
}

export function useToggleAddon() {
  return useInvalidatingMutation((id: number) =>
    api<AddonRow>(`/dashboard/addons/${id}/toggle/`, { method: 'POST' }),
  )
}

export function useDeleteAddon() {
  return useInvalidatingMutation((id: number) =>
    api<{ deleted: boolean; deactivated: boolean; name: string }>(`/dashboard/addons/${id}/`, {
      method: 'DELETE',
    }),
  )
}

// ---------------------------------------------------------------- إعدادات الموقع
export function useSaveSiteSettings() {
  // الإعدادات العامة (شريط الواتساب والروابط…) بتتقرا من ‎['site']‎ كمان — نبطّلها
  return useInvalidatingMutation(
    (body: SiteValues) => api<SiteResponse>('/dashboard/site/', { method: 'PUT', body }),
    [['site']],
  )
}

// ---------------------------------------------------------------- قسم «بذوقكم» في الرئيسية
export function useComposeSettings() {
  return useQuery({ queryKey: dashKeys.siteCompose, queryFn: () => api<ComposeSettings>('/dashboard/site/compose/') })
}

export function useSaveComposeSettings() {
  return useInvalidatingMutation(
    (body: { templateIds: number[]; layout: TemplatesLayout; order?: number[] }) =>
      api<ComposeSettings>('/dashboard/site/compose/', { method: 'PUT', body }),
    // شكل العرض بيتقرا من إعدادات الموقع ‎['site']‎ والقوالب من الرئيسية
    [['public', 'home'], ['public'], ['site']],
  )
}
