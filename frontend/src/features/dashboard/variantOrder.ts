/** قالب له ألوان: ‎variantOf‎ = رقم القالب الأساسي، و‎null‎ = لوحده أو هو الأساسي. */
export interface Colourable {
  id: number
  variantOf: number | null
}

const keyOf = (row: Colourable) => row.variantOf ?? row.id

/**
 * ألوان القالب الواحد جنب بعض: الأساسي الأول وبعده ألوانه بترتيبها، والمجموعة كلها
 * في مكان الأساسي (أو أول لون موجود لو الأساسي مش في القايمة، زي فلتر «المخفية»).
 */
export function groupColours<T extends Colourable>(list: T[]): T[][] {
  const byKey = new Map<number, T[]>()
  for (const row of list) byKey.set(keyOf(row), [...(byKey.get(keyOf(row)) ?? []), row])
  const groups: T[][] = []
  for (const row of list) {
    const members = byKey.get(keyOf(row)) ?? []
    const main = members.find((item) => item.id === keyOf(row)) ?? members[0]
    if (row === main) groups.push([main, ...members.filter((item) => item !== main)])
  }
  return groups
}

export const keepColoursTogether = <T extends Colourable>(list: T[]): T[] => groupColours(list).flat()

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** سحب كارت على كارت: لونين من نفس القالب بيبدّلوا ترتيبهم، غير كده المجموعة كلها بتتنقل. */
export function dropColours<T extends Colourable>(list: T[], id: number, target: number): T[] {
  const groups = groupColours(list)
  const at = (wanted: number) => groups.findIndex((group) => group.some((row) => row.id === wanted))
  const from = at(id)
  const to = at(target)
  if (from < 0 || to < 0) return list
  if (from !== to) return moveItem(groups, from, to).flat()
  const group = groups[from]
  const index = (wanted: number) => group.findIndex((row) => row.id === wanted)
  groups[from] = moveItem(group, index(id), index(target))
  return keepColoursTogether(groups.flat())
}

/** سهم فوق/تحت: القالب بيتنقل هو وكل ألوانه خطوة واحدة. */
export function stepColours<T extends Colourable>(list: T[], id: number, step: -1 | 1): T[] {
  const groups = groupColours(list)
  const from = groups.findIndex((group) => group.some((row) => row.id === id))
  return moveItem(groups, from, from + step).flat()
}
