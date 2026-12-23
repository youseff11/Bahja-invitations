import type { ClientGuestInput } from './types'

/** ٠-٩ و۰-۹ → 0-9 (كيبورد عربي أو كشف منسوخ). */
const latinDigits = (text: string) =>
  text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))

/**
 * رقم واتساب الدولي من غير ‎+‎، أو نص فاضي لو مش واضح — ساعتها واتساب بيفتح
 * قايمة الأشخاص بدل ما نفتح محادثة غلط. الرقم المحلي بيتحسب مصري.
 */
export function whatsappNumber(phone: string): string {
  const raw = latinDigits(phone).trim()
  const digits = raw.replace(/\D/g, '')
  if (raw.startsWith('+')) return /^[1-9]\d{7,14}$/.test(digits) ? digits : ''
  if (digits.startsWith('00')) return /^00[1-9]\d{7,14}$/.test(digits) ? digits.slice(2) : ''
  if (/^01[0125]\d{8}$/.test(digits)) return `2${digits}`
  if (/^1[0125]\d{8}$/.test(digits)) return `20${digits}` // إكسل بياكل الصفر الأول
  return /^[1-9]\d{10,14}$/.test(digits) ? digits : ''
}

export function whatsappInviteUrl(phone: string, message: string) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message)}`
}

const PHONE = /\+?\d[\d -]{5,}\d/

/** كشف ملصوق: سطر لكل معزوم، والرقم وعدد المرافقين اختياريين (‎الاسم، الرقم، المرافقين‎ أو أعمدة إكسل). */
export function parseGuestList(text: string): { guests: ClientGuestInput[]; badLines: number[] } {
  const guests: ClientGuestInput[] = []
  const badLines: number[] = []
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return
    const clean = latinDigits(line).replace(/^\s*\d{1,3}[.)-]\s+/, '')
    const phone = clean.match(PHONE)?.[0] ?? ''
    const parts = clean
      .replace(phone, ' , ')
      .split(/[,،;\t]/)
      .map((part) => part.trim())
      .filter(Boolean)
    const name = parts.find((part) => /\p{L}/u.test(part))?.replace(/[\s:–-]+$/, '')
    const extra = parts.find((part) => /^\d{1,2}$/.test(part))
    if (!name || name.length > 120 || Number(extra ?? 0) > 20) badLines.push(index + 1)
    else guests.push({ name, phone: phone.trim(), plusOnesAllowed: Number(extra ?? 0) })
  })
  return { guests, badLines }
}
