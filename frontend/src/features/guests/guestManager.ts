import type { ClientGuestInput } from './types'

/** كشف ملصوق: اسم في كل سطر. الترقيم وأرقام التليفونات المنسوخة مع الأسامي بيتشالوا. */
export function parseGuestList(text: string): { guests: ClientGuestInput[]; badLines: number[] } {
  const guests: ClientGuestInput[] = []
  const badLines: number[] = []
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return
    const name = line
      .replace(/^\s*\p{Nd}{1,3}[.)-]\s*(?=\p{L})/u, '')
      .replace(/\+?\p{Nd}[\p{Nd} -]{5,}\p{Nd}/u, '')
      .replace(/^[\s,،;:–-]+|[\s,،;:–-]+$/g, '')
    if (!/\p{L}/u.test(name) || name.length > 120) badLines.push(index + 1)
    else guests.push({ name })
  })
  return { guests, badLines }
}
