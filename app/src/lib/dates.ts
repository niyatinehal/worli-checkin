const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T00:00:00Z`)).replace(',', '')

export const shortDate = (iso: string) => format(iso, { weekday: 'short', day: 'numeric', month: 'short' })
export const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10)
export const nightsBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** "today", "tomorrow", "Saturday" within a week, otherwise "on 19 Dec". */
export function startsWhen(iso: string): string {
  const ahead = nightsBetween(todayIST(), iso)
  if (ahead === 0) return 'starts today'
  if (ahead === 1) return 'starts tomorrow'
  if (ahead > 1 && ahead < 7) return `starts ${format(iso, { weekday: 'long' })}`
  return ahead < 0 ? 'has started' : `starts on ${format(iso, { day: 'numeric', month: 'short' })}`
}
