import { expect, it } from 'vitest'

import { dropColours, groupColours, keepColoursTogether, stepColours } from './variantOrder'

const row = (id: number, variantOf: number | null = null) => ({ id, variantOf })
const ids = (list: { id: number }[]) => list.map((item) => item.id)

// 45 وألوانه 52 و60، و46 ولونه 48
const list = [row(60, 45), row(52, 45), row(50), row(48, 46), row(46), row(45), row(40)]

it('keeps the colours of a template next to it, in the main template’s place', () => {
  expect(ids(keepColoursTogether(list))).toEqual([50, 46, 48, 45, 60, 52, 40])
})

it('uses the first colour when the main template is filtered out', () => {
  expect(groupColours([row(52, 45), row(50), row(60, 45)]).map(ids)).toEqual([[52, 60], [50]])
})

it('moves the whole group with the arrows', () => {
  const sorted = keepColoursTogether(list)
  expect(ids(stepColours(sorted, 48, -1))).toEqual([46, 48, 50, 45, 60, 52, 40])
  expect(ids(stepColours(sorted, 45, 1))).toEqual([50, 46, 48, 40, 45, 60, 52])
  expect(ids(stepColours(sorted, 50, -1))).toEqual(ids(sorted))
  expect(ids(stepColours(sorted, 40, 1))).toEqual(ids(sorted))
})

it('drops a group on another one, and reorders colours inside their group', () => {
  const sorted = keepColoursTogether(list)
  expect(ids(dropColours(sorted, 52, 50))).toEqual([45, 60, 52, 50, 46, 48, 40])
  expect(ids(dropColours(sorted, 50, 60))).toEqual([46, 48, 45, 60, 52, 50, 40])
  expect(ids(dropColours(sorted, 52, 60))).toEqual([50, 46, 48, 45, 52, 60, 40])
  // الأساسي بيفضل الأول حتى لو لون اتسحب فوقه
  expect(ids(dropColours(sorted, 52, 45))).toEqual([50, 46, 48, 45, 52, 60, 40])
})
