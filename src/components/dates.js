// Months are written as "2025-08". No month = until today, so the page stays right without updates.

const parse = (month) => {
  if (!month) return new Date()
  const [year, number] = month.split('-').map(Number)
  return new Date(year, number - 1, 1)
}

const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' })
export const formatMonth = (month) => (month ? formatter.format(parse(month)) : 'Present')

/** "1 yr 5 mos". Counts the first and the last month, like LinkedIn does. */
export function duration(from, to) {
  const start = parse(from)
  const end = parse(to)
  const total = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1
  const count = (n, word) => (n > 0 ? `${n} ${word}${n > 1 ? 's' : ''}` : '')
  return [count(Math.floor(total / 12), 'yr'), count(total % 12, 'mo')].filter(Boolean).join(' ')
}
