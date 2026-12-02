// GPA on KSU's 5-point scale. Saved as the progress row course_id = "gpa".
import { setCourseData, type CourseProgress } from './progress'

export const GPA_ID = 'gpa'

export const GRADES = [
  { g: 'A+', p: 5, min: 95, range: '95–100' },
  { g: 'A', p: 4.75, min: 90, range: '90–94' },
  { g: 'B+', p: 4.5, min: 85, range: '85–89' },
  { g: 'B', p: 4, min: 80, range: '80–84' },
  { g: 'C+', p: 3.5, min: 75, range: '75–79' },
  { g: 'C', p: 3, min: 70, range: '70–74' },
  { g: 'D+', p: 2.5, min: 65, range: '65–69' },
  { g: 'D', p: 2, min: 60, range: '60–64' },
  { g: 'F', p: 1, min: 0, range: 'below 60' },
] as const
export type Grade = (typeof GRADES)[number]['g']
export const pointsOf = (g: string) => GRADES.find((x) => x.g === g)?.p

export interface GpaCourse {
  id: string
  name: string
  hours: number
  grade: Grade | ''
}
export interface GpaData {
  /** Cumulative GPA and hours before this term (optional). */
  prevGpa: string
  prevHours: string
  courses: GpaCourse[]
}

export const EMPTY: GpaData = { prevGpa: '', prevHours: '', courses: [] }

export function readGpa(p: Record<string, unknown>): GpaData {
  const cs = Array.isArray(p.courses) ? p.courses : []
  return {
    prevGpa: typeof p.prevGpa === 'string' ? p.prevGpa : '',
    prevHours: typeof p.prevHours === 'string' ? p.prevHours : '',
    courses: cs
      .filter((c): c is GpaCourse => !!c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.hours === 'number')
      .map((c) => ({ ...c, grade: pointsOf(c.grade) !== undefined ? c.grade : '' })),
  }
}

export function saveGpa(d: GpaData) {
  const clean: GpaData = {
    prevGpa: d.prevGpa.slice(0, 6),
    prevHours: d.prevHours.slice(0, 4),
    courses: d.courses.slice(0, 20).map((c) => ({ ...c, name: c.name.slice(0, 40) })),
  }
  setCourseData(GPA_ID, clean as unknown as CourseProgress)
}

/** Semester GPA: only courses with a grade and hours count. */
export function termGpa(cs: GpaCourse[]): { gpa: number | null; hours: number } {
  let pts = 0
  let hours = 0
  for (const c of cs) {
    const p = pointsOf(c.grade)
    if (p === undefined || !(c.hours > 0)) continue
    pts += p * c.hours
    hours += c.hours
  }
  return { gpa: hours ? pts / hours : null, hours }
}

export function cumulative(prevGpa: number, prevHours: number, term: { gpa: number | null; hours: number }): number | null {
  if (!(prevHours > 0) || !(prevGpa >= 1 && prevGpa <= 5)) return term.gpa
  if (term.gpa === null) return prevGpa
  return (prevGpa * prevHours + term.gpa * term.hours) / (prevHours + term.hours)
}

/** KSU standing for a cumulative GPA (5-point scale). */
export function standing(g: number): string {
  if (g >= 4.5) return 'Excellent'
  if (g >= 3.75) return 'Very good'
  if (g >= 2.75) return 'Good'
  if (g >= 2) return 'Pass'
  return 'Below 2.00'
}

export const fmtGpa = (g: number) => g.toFixed(2)
