import { useSyncExternalStore } from 'react'
import { byCode, describe, schedCourses, term as bundledTerm, type Group, type SchedCourse, type Section, type TimeBlock } from './schedule'
import { supabase } from './supabase'

// Live sections: admins/reps refresh them from Edugate (/admin/sections) into Supabase table
// schedule_data. The app applies the newest copy onto the bundled course objects in place, so
// every page that reads schedCourses/byCode sees it. A copy is cached on the device.

export interface LiveCourse { code: string; name: string; hours: number; exam: SchedCourse['exam']; groups: Group[] }
export interface LiveData { courses: LiveCourse[] }
export interface LiveInfo { updatedAt: string | null; term: string }

const KEY = 'ie-sections-v1'
let info: LiveInfo = { updatedAt: null, term: bundledTerm }
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

function apply(data: LiveData, updatedAt: string, term: string) {
  for (const lc of data.courses) {
    const c = byCode.get(lc.code)
    if (!c || !Array.isArray(lc.groups)) continue
    if (lc.name) c.name = lc.name
    if (lc.hours) c.hours = lc.hours
    c.exam = lc.exam ?? null
    c.groups = lc.groups
  }
  info = { updatedAt, term: term || bundledTerm }
  emit()
}

try {
  const cached = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { updatedAt: string; term: string; data: LiveData } | null
  if (cached?.data?.courses) apply(cached.data, cached.updatedAt, cached.term)
} catch {
  /* no cache */
}

let loading: Promise<void> | null = null
let checkedAt = 0
/** Fetch the newest sections if they changed since the cached copy (checks at most every 5 minutes
 * unless forced). Quietly does nothing on error, e.g. before the SQL upgrade is run. */
export function loadLiveSections(force = false): Promise<void> {
  if (loading && !force && Date.now() - checkedAt < 5 * 60000) return loading
  checkedAt = Date.now()
  loading = (async () => {
    if (!supabase) return
    const head = await supabase.from('schedule_data').select('updated_at, term').maybeSingle()
    const row = head.data as { updated_at: string; term: string } | null
    if (head.error || !row || row.updated_at === info.updatedAt) return
    const full = await supabase.from('schedule_data').select('data, updated_at, term').maybeSingle()
    const r = full.data as { data: LiveData; updated_at: string; term: string } | null
    if (full.error || !r?.data?.courses) return
    apply(r.data, r.updated_at, r.term)
    try {
      localStorage.setItem(KEY, JSON.stringify({ updatedAt: r.updated_at, term: r.term, data: r.data }))
    } catch {
      /* storage full: fine, it loads again next visit */
    }
  })().catch(() => undefined)
  return loading
}

/** Re-renders when live sections arrive. */
export function useSections(): LiveInfo {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => info,
  )
}

export const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })

// ---------- turning an Edugate read into new data + a change list ----------

/** One row of Edugate's "offered courses" table, plus the raw details reply when it was read. */
export interface EdugateRow {
  code: string // Arabic, e.g. "352 صنع"
  name: string
  section: string
  act: string // محاضرة | تمارين | عملي
  hours: string
  status: string // مفتوحة | مغلقة
  d?: string // ajaxGetSectionAllocationsServlet reply
}
export interface EdugateRead { term: string; rows: EdugateRow[] }
export type ChangeKind = 'opened' | 'closed' | 'new' | 'removed' | 'time' | 'instructor'
export interface Change { course: string; section: string; kind: ChangeKind; old: string | null; new: string | null; part: string }

const clean = (s: string | undefined) =>
  (s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** "08:00 ص" / "01:00 م" to "08:00" / "13:00". */
function to24(t: string): string | null {
  const m = t.match(/(\d{1,2}):(\d{2})\s*([صم])?/)
  if (!m) return null
  let h = +m[1]
  if (m[3] === 'م' && h < 12) h += 12
  if (m[3] === 'ص' && h === 12) h = 0
  return `${String(h).padStart(2, '0')}:${m[2]}`
}

export interface Details { instructor: string | null; exam: SchedCourse['exam']; times: TimeBlock[] }

export function parseDetails(raw: string): Details | null {
  const p = raw.split('#__#')
  if (p.length < 6) return null
  const ins = clean(p[1])
  const instructor = !ins || ins.includes('لم يحدد') || ins === '---' ? null : ins
  const date = clean(p[4])
  const exam = /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, day: +clean(p[2]) || 0, time: clean(p[3]) } : null
  const byTime = new Map<string, string>()
  for (const part of p[5].split('@n')) {
    // " 2 4 @t 08:00 ص - 08:50 ص @r <room>": days (1 = Sunday), time, room
    const m = part.match(/^\s*([1-7](?:\s+[1-7])*)\s*@t\s*([^@]+?)\s*-\s*([^@]+?)\s*(@r|$)/)
    if (!m) continue
    const s = to24(m[2])
    const e = to24(m[3])
    if (!s || !e) continue
    const k = `${s}-${e}`
    for (const day of m[1].split(/\s+/)) if (!(byTime.get(k) ?? '').includes(day)) byTime.set(k, (byTime.get(k) ?? '') + day)
  }
  const times = [...byTime.entries()].map(([k, days]) => {
    const [start, end] = k.split('-')
    return { days: [...days].sort().join(''), start, end }
  })
  return { instructor, exam, times }
}

/** Times compared as merged per-day blocks, so 8:00–8:50 + 9:00–9:50 equals 8:00–9:50. */
function timeSig(ts: TimeBlock[]): string {
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
  const per = new Map<string, [number, number][]>()
  for (const t of ts) for (const d of t.days) per.set(d, [...(per.get(d) ?? []), [m(t.start), m(t.end)]])
  return [...per.keys()]
    .sort()
    .map((d) => {
      const xs = per.get(d)!.sort((a, b) => a[0] - b[0])
      const out: [number, number][] = []
      for (const x of xs) {
        const last = out[out.length - 1]
        if (last && x[0] - last[1] <= 10) last[1] = Math.max(last[1], x[1])
        else out.push([...x])
      }
      return d + ':' + out.map((x) => x.join('-')).join(',')
    })
    .join(' ')
}

const PART: Record<string, 'lecture' | 'tutorial' | 'lab'> = { محاضرة: 'lecture', تمارين: 'tutorial', عملي: 'lab' }

/** Merge an Edugate read into the current courses. Existing sections keep their place (saved picks
 * point at positions), sections gone from Edugate stay as closed + gone, new ones are appended. */
export function mergeRead(read: EdugateRead, courses: SchedCourse[] = schedCourses): { data: LiveData; changes: Change[]; seen: number } {
  const changes: Change[] = []
  const out: LiveCourse[] = []
  let seen = 0
  for (const c0 of courses) {
    const c = structuredClone({ code: c0.code, name: c0.name, hours: c0.hours, exam: c0.exam, groups: c0.groups }) as LiveCourse
    const rows = read.rows.filter((r) => r.code === c0.codeAr)
    const where = new Map<string, { sec: Section; gi: number; part: string }>()
    c.groups.forEach((g, gi) => {
      where.set(g.lecture.section, { sec: g.lecture, gi, part: 'lecture' })
      g.tutorials.forEach((s) => where.set(s.section, { sec: s, gi, part: 'tutorial' }))
      g.labs.forEach((s) => where.set(s.section, { sec: s, gi, part: 'lab' }))
    })
    const listed = new Set<string>()
    let lastLecture: string | null = null
    let examSet = false
    for (const r of rows) {
      const part = PART[r.act] ?? 'lecture'
      const open = r.status.includes('مفتوح')
      const det = r.d ? parseDetails(r.d) : null
      if (det?.exam && !examSet) {
        c.exam = det.exam
        examSet = true
      }
      if (r.name) c.name = r.name
      if (+r.hours) c.hours = +r.hours
      listed.add(r.section)
      seen++
      const have = where.get(r.section)
      const add = (kind: ChangeKind, o: string | null, n: string | null) =>
        changes.push({ course: c.code, section: r.section, kind, old: o, new: n, part: have?.part ?? part })
      if (have) {
        const s = have.sec
        if (s.gone) {
          delete s.gone
          add('new', null, open ? 'open' : 'closed')
        } else if (s.open !== open) add(open ? 'opened' : 'closed', null, null)
        s.open = open
        if (det) {
          if ((det.instructor ?? '') !== (s.instructor ?? '')) add('instructor', s.instructor, det.instructor)
          s.instructor = det.instructor
          if (timeSig(det.times) !== timeSig(s.times)) {
            add('time', describe(s), describe({ ...s, times: det.times }))
            s.times = det.times
          }
        }
        if (part === 'lecture') lastLecture = r.section
        continue
      }
      const sec: Section = { section: r.section, open, instructor: det?.instructor ?? null, times: det?.times ?? [] }
      if (part === 'lecture') {
        c.groups.push({ lecture: sec, tutorials: [], labs: [] })
        where.set(r.section, { sec, gi: c.groups.length - 1, part })
        lastLecture = r.section
      } else {
        const parent = lastLecture ? where.get(lastLecture) : undefined
        if (!parent) continue // a tutorial/lab with no lecture before it: nothing to attach it to
        const g = c.groups[parent.gi]
        ;(part === 'tutorial' ? g.tutorials : g.labs).push(sec)
        where.set(r.section, { sec, gi: parent.gi, part })
      }
      add('new', null, describe(sec))
    }
    for (const [id, w] of where) {
      if (listed.has(id) || w.sec.gone) continue
      w.sec.gone = true
      w.sec.open = false
      changes.push({ course: c.code, section: id, kind: 'removed', old: null, new: null, part: w.part })
    }
    out.push(c)
  }
  return { data: { courses: out }, changes, seen }
}
