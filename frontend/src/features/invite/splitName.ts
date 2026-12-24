/** اسم الضيف المسجّل على خانتين: أول كلمة، والباقي كله. */
export function splitName(full: string): [string, string] {
  const [first = '', ...rest] = full.trim().split(/\s+/)
  return [first, rest.join(' ')]
}
