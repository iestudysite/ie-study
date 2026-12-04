import raw from './data/schedule-1448-2.json'
import emails from './data/instructor-emails.json'

/** Section data copied from KSU Edugate ("offered courses", guest page). Refresh each term. */

export interface TimeBlock { days: string; start: string; end: string }
export interface Section {
  section: string
  open: boolean
  instructor: string | null
  times: TimeBlock[]
  /** No longer listed on Edugate (kept so saved picks keep their place). */
  gone?: boolean
}
export interface Group { lecture: Section; tutorials: Section[]; labs: Section[] }
export interface SchedCourse {
  code: string
  codeAr: string
  name: string
  hours: number
  exam: { date: string; day: number; time: string } | null
  /** Level in the IE study plan (4–10), or an elective group. */
  level: number | 'ie-elective' | 'uni-elective'
  groups: Group[]
}
export interface Slot { d: number; s: number; e: number }
/** Chosen sections: lecture group index, tutorial index, lab index (-1 = none). */
export type Pick = [number, number, number]

const data = raw as unknown as { term: string; extracted: string; courses: SchedCourse[] }
export const term = data.term
export const extracted = data.extracted
export const schedCourses = data.courses
export const byCode = new Map(schedCourses.map((c) => [c.code, c]))

export const levelLabel = (l: SchedCourse['level']) =>
  l === 'ie-elective' ? 'IE elective' : l === 'uni-elective' ? 'University elective' : `Level ${l}`
export const shortLevel = (l: SchedCourse['level']) =>
  l === 'ie-elective' ? 'IE elec.' : l === 'uni-elective' ? 'Uni elec.' : `L${l}`
/** Courses grouped by plan level, in plan order. */
export const LEVELS: { level: SchedCourse['level']; courses: SchedCourse[] }[] = []
for (const c of schedCourses) {
  const last = LEVELS[LEVELS.length - 1]
  if (last && last.level === c.level) last.courses.push(c)
  else LEVELS.push({ level: c.level, courses: [c] })
}

export const DAYS = ['', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']
export const COLORS = ['#1B3A6B', '#4338CA', '#B45309', '#BE185D', '#15803D', '#6B21A8', '#0369A1', '#A16207', '#475569', '#C2410C']

const mins = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function slotsOf(sec: Section | undefined): Slot[] {
  if (!sec) return []
  return sec.times.flatMap((t) => [...t.days].map((d) => ({ d: +d, s: mins(t.start), e: mins(t.end) })))
}

/** "8 AM", "1:30 PM". End times like 9:50 are shown as they are. */
export function fmt(m: number) {
  const h = Math.floor(m / 60)
  const mm = m % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`
}

export function describe(sec: Section): string {
  const s = slotsOf(sec)
  if (!s.length) return 'time not set'
  const g = new Map<string, number[]>()
  for (const x of s) {
    const k = `${x.s}-${x.e}`
    g.set(k, [...(g.get(k) ?? []), x.d])
  }
  return [...g.entries()]
    .map(([k, ds]) => {
      const [a, b] = k.split('-').map(Number)
      return `${ds.map((d) => DAYS[d]).join(' ')} ${fmt(a)}–${fmt(b)}`
    })
    .join(', ')
}

export function piecesOf(c: SchedCourse, p: Pick | undefined) {
  if (!p) return []
  const g = c.groups[p[0]]
  if (!g) return []
  const out: { kind: 'lec' | 'tut' | 'lab'; sec: Section }[] = [{ kind: 'lec', sec: g.lecture }]
  if (p[1] >= 0 && g.tutorials[p[1]]) out.push({ kind: 'tut', sec: g.tutorials[p[1]] })
  if (p[2] >= 0 && g.labs[p[2]]) out.push({ kind: 'lab', sec: g.labs[p[2]] })
  return out
}

export const PART = { lec: 0, tut: 1, lab: 2 } as const

export const overlaps = (a: Slot[], b: Slot[]) => a.some((x) => b.some((y) => x.d === y.d && x.s < y.e && y.s < x.e))

/** Every lecture/tutorial/lab combination of a course. */
export function optionsOf(c: SchedCourse) {
  const out: { pick: Pick; slots: Slot[]; tba: boolean; closed: boolean }[] = []
  c.groups.forEach((g, gi) => {
    const ts = g.tutorials.length ? g.tutorials.map((_, j) => j) : [-1]
    const ls = g.labs.length ? g.labs.map((_, j) => j) : [-1]
    for (const t of ts)
      for (const l of ls) {
        const pick: Pick = [gi, t, l]
        const ps = piecesOf(c, pick)
        out.push({
          pick,
          slots: ps.flatMap((p) => slotsOf(p.sec)),
          tba: ps.some((p) => !p.sec.times.length),
          closed: ps.some((p) => !p.sec.open),
        })
      }
  })
  return out
}

export interface Metrics { days: number[]; gaps: number; first: number; last: number }

export function metrics(sl: Slot[]): Metrics {
  const days = [...new Set(sl.map((x) => x.d))].sort()
  let gaps = 0
  for (const d of days) {
    const xs = sl.filter((x) => x.d === d).sort((a, b) => a.s - b.s)
    let end = xs[0].e
    for (const x of xs.slice(1)) {
      if (x.s > end + 10) gaps += x.s - end
      end = Math.max(end, x.e)
    }
  }
  return {
    days,
    gaps,
    first: sl.length ? Math.min(...sl.map((x) => x.s)) : 0,
    last: sl.length ? Math.max(...sl.map((x) => x.e)) : 0,
  }
}

export interface Filters { start: number; end: number; off: number[]; sort: 'gaps' | 'days' | 'late' | 'early'; open: boolean }

/** Which parts of a course are pinned: lecture, tutorial, lab. Pinning a tutorial or lab pins its lecture too. */
export type Lock = [boolean, boolean, boolean]
export interface Pinned { pick: Pick; lock: Lock }

/** Does a course option keep the pinned parts? */
export const keepsPins = (p: Pick, pin: Pinned | undefined) =>
  !pin || ((!pin.lock[0] || p[0] === pin.pick[0]) && (!pin.lock[1] || p[1] === pin.pick[1]) && (!pin.lock[2] || p[2] === pin.pick[2]))

export interface Combo { picks: Pick[]; slots: Slot[]; m: Metrics; tba: boolean }

export const MAX_COMBOS = 20000

/** All clash-free schedules for the given courses that meet the filters, best first. */
export function combos(cs: SchedCourse[], f: Filters, pins: (Pinned | undefined)[] = []): Combo[] {
  const S = f.start * 60
  const E = f.end * 60 + 10
  const fits = (sl: Slot[]) => sl.every((x) => x.s >= S && x.e <= E && !f.off.includes(x.d))
  // Sections with the same times are the same for clashes: keep one per time pattern
  // (open sections first) so the search covers real choices, not copies.
  // Pinned parts are kept as they are; the filters only judge the parts left free.
  const opts = cs.map((c, ci) => {
    const seen = new Set<string>()
    const pin = pins[ci]
    return optionsOf(c)
      .filter((o) => keepsPins(o.pick, pin))
      .filter((o) => {
        const free = piecesOf(c, o.pick).filter((x) => !pin?.lock[PART[x.kind]])
        return (!f.open || free.every((x) => x.sec.open)) && fits(free.flatMap((x) => slotsOf(x.sec)))
      })
      .sort((a, b) => Number(a.closed) - Number(b.closed))
      .filter((o) => {
        const k = o.slots.map((x) => `${x.d}.${x.s}.${x.e}`).sort().join()
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
  })
  const out: Combo[] = []
  const cur: (typeof opts)[number] = []
  const acc: Slot[] = []
  const rec = (k: number) => {
    if (out.length >= MAX_COMBOS) return
    if (k === cs.length) {
      out.push({ picks: cur.map((o) => o.pick), slots: acc.slice(), m: metrics(acc), tba: cur.some((o) => o.tba) })
      return
    }
    for (const o of opts[k]) {
      if (overlaps(o.slots, acc)) continue
      cur.push(o)
      const n = acc.length
      acc.push(...o.slots)
      rec(k + 1)
      acc.length = n
      cur.pop()
    }
  }
  if (cs.length) rec(0)
  const key: Record<Filters['sort'], (c: Combo) => number[]> = {
    gaps: (c) => [c.m.gaps, c.m.days.length, -c.m.first],
    days: (c) => [c.m.days.length, c.m.gaps, -c.m.first],
    late: (c) => [-c.m.first, c.m.gaps],
    early: (c) => [c.m.last, c.m.gaps],
  }
  const k = key[f.sort]
  return out.sort((a, b) => {
    const x = k(a)
    const y = k(b)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]
    return 0
  })
}

// ---------- the student's confirmed schedule ----------
// Saved in the account through the progress table (row course_id = "schedule"), so it
// follows the student across devices. One key holds the whole object so edits replace it.

export const SAVED_ID = 'schedule'
export interface SavedSchedule { term: string; savedAt: string; picks: Record<string, Pick> }

export function readSaved(p: Record<string, unknown>): SavedSchedule | null {
  const s = p.s as SavedSchedule | undefined
  if (!s || !s.picks) return null
  const picks = Object.fromEntries(Object.entries(s.picks).filter(([c]) => byCode.has(c)))
  return { ...s, picks }
}

const hijriFmt = (() => {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })
  } catch {
    return null
  }
})()
const hijriCache = new Map<string, number | null>()

/** Gregorian midnight (UTC ms) for an Umm al-Qura date like "1449-01-02". */
export function hijriToUtc(date: string): number | null {
  if (hijriCache.has(date)) return hijriCache.get(date)!
  let out: number | null = null
  if (hijriFmt) {
    const [y, m, d] = date.split('-').map(Number)
    const day = 86400000
    const now = new Date()
    const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    for (let i = -60; i < 600 && out === null; i++) {
      const t = base + i * day
      const parts = Object.fromEntries(hijriFmt.formatToParts(t).map((x) => [x.type, x.value]))
      if (parseInt(parts.year) === y && +parts.month === m && +parts.day === d) out = t
    }
  }
  hijriCache.set(date, out)
  return out
}

/** Exam start as a timestamp (Riyadh time, UTC+3). Time text is like "01:00 م - 04:00 م". */
export function examStart(exam: NonNullable<SchedCourse['exam']>): number | null {
  const day = hijriToUtc(exam.date)
  if (day === null) return null
  const m = exam.time.match(/(\d{1,2}):(\d{2})\s*(ص|م)/)
  let h = 8
  let min = 0
  if (m) {
    h = +m[1] % 12 + (m[3] === 'م' ? 12 : 0)
    min = +m[2]
  }
  return day + (h - 3) * 3600000 + min * 60000
}

export const examTime = (t: string) =>
  t.replace(/ص/g, 'AM').replace(/م/g, 'PM').replace(/(^|\s)0(\d)/g, '$1$2').replace(' - ', ' – ')

export function countdown(ms: number): string {
  if (ms <= 0) return 'done'
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (d > 0) return `${d} day${d === 1 ? '' : 's'} ${h} h`
  if (h > 0) return `${h} h ${m} min`
  return `${m} min`
}

const EMAILS = emails as Record<string, string>
/** Instructor email from the IE department staff page, if known. */
export const emailOf = (name: string | null) => (name ? EMAILS[name] ?? null : null)
