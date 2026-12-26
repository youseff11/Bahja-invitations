import type { CSSProperties } from 'react'

import type { PublicTemplate } from './types'

/** تصميم واحد بكل ألوانه. القالب اللي مالوش ألوان = مجموعة فيها قالب واحد. */
export interface TemplateGroup {
  key: number
  /** القالب اللي كارته بيظهر: الأساسي، أو أول لون ظاهر لو الأساسي متخفّي */
  main: PublicTemplate
  /** الأساسي الأول، وبعده الألوان بترتيب المعرض */
  members: PublicTemplate[]
}

/** بيجمع ألوان نفس التصميم (‎variantOf‎) في كارت واحد، والمجموعة بتقف مكان قالبها الأساسي. */
export function groupTemplates(list: PublicTemplate[]): TemplateGroup[] {
  const byKey = new Map<number, PublicTemplate[]>()
  for (const template of list) {
    const key = template.variantOf ?? template.id
    byKey.set(key, [...(byKey.get(key) ?? []), template])
  }
  const groups: TemplateGroup[] = []
  for (const template of list) {
    const key = template.variantOf ?? template.id
    const members = byKey.get(key) ?? []
    const main = members.find((item) => item.id === key) ?? members[0]
    if (template === main) groups.push({ key, main, members: [main, ...members.filter((item) => item !== main)] })
  }
  return groups
}

/** لون الدايرة، ولو الأدمن ماحددوش: غلاف القالب نفسه مصغّر جواها. */
export function swatchStyle(template: PublicTemplate): CSSProperties {
  if (template.color) return { backgroundColor: template.color }
  return template.cover ? { backgroundImage: `url(${JSON.stringify(template.cover)})` } : {}
}
