import { byCode, examStart, hijriToUtc, readSaved, SAVED_ID } from './schedule'
import { getProgress, setCourseData, type CourseProgress } from './progress'

// ---------- the student's own tasks ----------
// Saved in the account as the progress row course_id = "calendar": { t: Task[] }.
// Task text is typed by the student, so it is only ever rendered as text.

export const CAL_ID = 'calendar'
export const MAX_TASKS = 300
export const MAX_TITLE = 120

export type TaskKind = 'assignment' | 'quiz' | 'project' | 'other'
export const KINDS: { id: TaskKind; label: string }[] = [
  { id: 'assignment', label: 'Assignment' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'project', label: 'Project' },
  { id: 'other', label: 'Other' },
]

export interface Task {
  id: string
  title: string
  /** Local date "YYYY-MM-DD". */
  date: string
  /** "HH:MM" (24 h), optional. */
  time?: string
  course?: string
  kind: TaskKind
  done?: 1
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/

export function readTasks(p: Record<string, unknown>): Task[] {
  const t = p.t
  if (!Array.isArray(t)) return []
  return t.filter(
    (x): x is Task => !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.date === 'string' && DATE_RE.test(x.date),
  )
}

export function saveTasks(tasks: Task[]) {
  setCourseData(CAL_ID, { t: tasks.slice(0, MAX_TASKS) } as unknown as CourseProgress)
}

export function cleanTask(t: Omit<Task, 'id'> & { id?: string }): Task {
  const out: Task = {
    id: t.id ?? Math.random().toString(36).slice(2, 10),
    title: t.title.trim().slice(0, MAX_TITLE),
    date: t.date,
    kind: KINDS.some((k) => k.id === t.kind) ? t.kind : 'other',
  }
  if (t.time && TIME_RE.test(t.time)) out.time = t.time
  if (t.course) out.course = t.course.slice(0, 20)
  if (t.done) out.done = 1
  return out
}

// ---------- dates ----------

export const pad = (n: number) => String(n).padStart(2, '0')
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayKey = () => keyOf(new Date())
/** Local Date for a "YYYY-MM-DD" key (and optional "HH:MM"). */
export function parseKey(k: string, time?: string): Date {
  const [y, m, d] = k.split('-').map(Number)
  const [h, mi] = time ? time.split(':').map(Number) : [0, 0]
  return new Date(y, m - 1, d, h, mi)
}

// ---------- calendar items ----------

export interface CalItem {
  key: string
  date: string
  /** Timestamp used for sorting and countdowns (exams: Riyadh start; tasks: due time or end of day). */
  at: number
  kind: 'exam' | TaskKind
  title: string
  course?: string
  time?: string
  task?: Task
}

/** Final exams of the student's saved schedule. */
export function examItems(): CalItem[] {
  const saved = readSaved(getProgress(SAVED_ID) as Record<string, unknown>)
  if (!saved) return []
  const out: CalItem[] = []
  for (const code of Object.keys(saved.picks)) {
    const c = byCode.get(code)
    if (!c?.exam) continue
    const day = hijriToUtc(c.exam.date)
    const at = examStart(c.exam)
    if (day === null || at === null) continue
    const g = new Date(day)
    out.push({
      key: 'exam-' + code,
      date: `${g.getUTCFullYear()}-${pad(g.getUTCMonth() + 1)}-${pad(g.getUTCDate())}`,
      at,
      kind: 'exam',
      title: `${code} final exam`,
      course: code,
      time: c.exam.time,
    })
  }
  return out
}

export function taskItems(tasks: Task[]): CalItem[] {
  return tasks.map((t) => ({
    key: 'task-' + t.id,
    date: t.date,
    at: t.time ? parseKey(t.date, t.time).getTime() : parseKey(t.date).getTime() + 86400000 - 60000,
    kind: t.kind,
    title: t.title,
    course: t.course,
    time: t.time,
    task: t,
  }))
}

/** "1:30 PM" from "13:30". */
export function fmtTime(t: string) {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 === 0 ? 12 : h % 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'AM' : 'PM'}`
}
