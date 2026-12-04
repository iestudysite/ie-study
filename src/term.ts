// KSU academic calendar for the term in src/data/schedule-*.json (2nd semester 1448, from
// dar.ksu.edu.sa/en/current). Refresh with the schedule data each term. Dates are Riyadh days.
const day = (iso: string) => Date.parse(iso + 'T00:00:00+03:00')

export const TERM = {
  start: day('2027-01-10'), // classes begin, Sunday
  breaks: [
    { name: 'Eid al-Fitr break', from: day('2027-02-14'), to: day('2027-03-14') },
    { name: 'Eid al-Adha break', from: day('2027-05-09'), to: day('2027-05-23') },
  ],
  finals: day('2027-06-06'),
  end: day('2027-06-20'),
}

const WEEK = 7 * 86400000

/** Teaching weeks between the term start and the finals, breaks left out. */
function classWeeks(): number[] {
  const out: number[] = []
  for (let t = TERM.start; t < TERM.finals; t += WEEK) if (!TERM.breaks.some((b) => t >= b.from && t < b.to)) out.push(t)
  return out
}
const WEEKS = classWeeks()
export const TOTAL_WEEKS = WEEKS.length

export type StudyWeek =
  | { state: 'before'; days: number }
  | { state: 'week'; week: number }
  | { state: 'break'; name: string; back: number }
  | { state: 'finals' }
  | { state: 'over' }

export function studyWeek(now: number): StudyWeek {
  if (now < TERM.start) return { state: 'before', days: Math.ceil((TERM.start - now) / 86400000) }
  const br = TERM.breaks.find((b) => now >= b.from && now < b.to)
  if (br) return { state: 'break', name: br.name, back: br.to }
  if (now >= TERM.end) return { state: 'over' }
  if (now >= TERM.finals) return { state: 'finals' }
  let week = 0
  for (const w of WEEKS) if (now >= w) week++
  return { state: 'week', week }
}

/** Section updates from Edugate stop when week 2 of the term starts (also enforced in save_sections()). */
export const SECTIONS_UNTIL = day('2027-01-17')
