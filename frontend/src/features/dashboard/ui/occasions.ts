import { normalizeText } from '@/features/guests/client/search'

/** الأنواع الأساسية بترتيب ظهورها. أي نوع تاني (عيد ميلاد…) بيظهر بعدها باسمه زي ما هو مكتوب. */
export const MAIN_OCCASIONS = ['wedding', 'engagement', 'katb_ketab'] as const

const WORDS: Record<(typeof MAIN_OCCASIONS)[number], RegExp> = {
  wedding: /زفاف|فرح|اكليل|wedding/,
  engagement: /خطوب|خطبه|engagement/,
  katb_ketab: /كتب (ال)?كتاب|عقد (ال)?قران|katb/,
}

/**
 * نوع المناسبة نص حر في المحرر («عقد قران» و«كتب كتاب» نفس الحاجة)، فبيتجمّع هنا.
 * «عقد قران وزفاف» بيرجع بالنوعين عشان الدعوة تظهر في الاتنين.
 */
export function occasionsOf(eventType: string): string[] {
  const text = normalizeText(eventType)
  const main = MAIN_OCCASIONS.filter((key) => WORDS[key].test(text))
  if (main.length > 0) return main
  return text ? [eventType.trim()] : []
}
