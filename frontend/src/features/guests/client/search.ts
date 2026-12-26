/** بحث متسامح: «احمد» بتلاقي «أحمد»، و«منه» بتلاقي «منة»، والتشكيل مابيفرقش. */
export const normalizeText = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()

export const matches = (query: string, ...fields: string[]) => {
  const needle = normalizeText(query)
  return !needle || fields.some((field) => normalizeText(field).includes(needle))
}
