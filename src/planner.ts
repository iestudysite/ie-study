// Graduation planner: spreads the courses a student still needs over the coming terms.
// Rules: prerequisites passed in an earlier term, co-requisites earlier or in the same term,
// credit-hour conditions (IE 496 / 998 / 999), IE 496 after every course of levels 1–7,
// at most 20 credit hours in a regular term and 8 in a summer term (MATH and GE courses only).
// Prerequisites and co-requisites match the official IE network plan (levels 5–10).
// Greedy list scheduling: courses with the longest chain of courses waiting on them go first.
// The student's options and pinned terms are saved in the "plan" progress row as `g`.
import { ALL_PLAN, planByCode, type PlanCourse } from './plan'
import { TERM } from './term'

export const MAX_HOURS = 20
export const SUMMER_HOURS = 8

/** Courses many students find heavy (used only for the "heavy term" warning). */
export const HARD = new Set(['MATH 203', 'MATH 204', 'PHYS 104', 'GE 201', 'IE 322', 'IE 337', 'IE 352', 'IE 420', 'IE 333'])

/** IE electives usually need IE core courses first; assumed open after this many hours. */
const ELECTIVE_MIN_HOURS = 90

/** Courses that can be taken in a summer term (at another university, per the IE department). */
export const SUMMER_OK = /^(MATH|GE) /

/** Terms a course is offered in (1 = first, 2 = second, 3 = summer). Missing = every regular term. */
export const OFFERED: Record<string, number[]> = {}

export type Mode = 'fast' | 'hours' | 'courses'
export interface PlanOpts {
  mode: Mode
  hours: number
  courses: number
  summer: boolean
  start: string // term key "1448-2"
}
export interface Saved {
  o?: Partial<PlanOpts>
  p?: Record<string, string> // course code -> term key
}

type Course = PlanCourse & { level: number }
export interface TermPlan {
  key: string
  label: string
  summer: boolean
  courses: Course[]
  hours: number
  warnings: string[]
}
export interface PlanResult {
  terms: TermPlan[]
  unplaced: { code: string; why: string }[]
  notes: string[]
  /** Fewest regular terms any order could need (longest chain of prerequisites, or hours / 20). */
  bound: number
}

// ---------- terms ----------

export function termKey(year: number, sem: number) {
  return `${year}-${sem}`
}
export function parseTerm(key: string): { year: number; sem: number } {
  const [y, s] = key.split('-').map(Number)
  return { year: y || 1448, sem: s >= 1 && s <= 3 ? s : 1 }
}
export function nextTerm(key: string, summer: boolean): string {
  const { year, sem } = parseTerm(key)
  if (sem === 1) return termKey(year, 2)
  if (sem === 2 && summer) return termKey(year, 3)
  return termKey(year + 1, 1)
}
export function termLabel(key: string): string {
  const { year, sem } = parseTerm(key)
  return `${sem === 1 ? '1st term' : sem === 2 ? '2nd term' : 'Summer'} ${year}`
}
/** Rough Gregorian month a term ends (academic year 1448 runs Aug 2026 – Jul 2027). */
export function termEnds(key: string): string {
  const { year, sem } = parseTerm(key)
  const g = 2026 + (year - 1448)
  return sem === 1 ? `Dec ${g}` : sem === 2 ? `Jun ${g + 1}` : `Aug ${g + 1}`
}

/** The next term a student can still plan for (2nd term 1448 until it starts). */
export function defaultStart(now = Date.now()): string {
  return now < TERM.start ? '1448-2' : '1449-1'
}

export function startChoices(now = Date.now()): string[] {
  const out: string[] = []
  let k = now < TERM.end ? '1448-2' : '1449-1'
  for (let i = 0; i < 5; i++) {
    out.push(k)
    k = nextTerm(k, true)
  }
  return out
}

export const DEFAULT_OPTS: PlanOpts = { mode: 'fast', hours: 17, courses: 6, summer: false, start: defaultStart() }

export function readSaved(row: Record<string, unknown>): Saved {
  const g = row.g
  return g && typeof g === 'object' ? (g as Saved) : {}
}

export function optsOf(s: Saved): PlanOpts {
  const o = { ...DEFAULT_OPTS, ...(s.o ?? {}) }
  o.hours = Math.min(MAX_HOURS, Math.max(9, Number(o.hours) || 17))
  o.courses = Math.min(9, Math.max(2, Number(o.courses) || 6))
  if (!['fast', 'hours', 'courses'].includes(o.mode)) o.mode = 'fast'
  return o
}

// ---------- the planner ----------

function prereqs(c: Course, left: Set<string>): string[] {
  const pre = [...(c.pre ?? [])]
  if (c.code === 'IE 496') for (const x of ALL_PLAN) if (x.level <= 7 && left.has(x.code)) pre.push(x.code)
  return pre
}

/** Longest chain of remaining courses that wait on each course (in terms). */
function depths(left: Course[]): Map<string, number> {
  const leftSet = new Set(left.map((c) => c.code))
  const dependants = new Map<string, { code: string; same: boolean }[]>()
  for (const c of left) {
    for (const p of prereqs(c, leftSet)) if (leftSet.has(p)) (dependants.get(p) ?? dependants.set(p, []).get(p)!).push({ code: c.code, same: false })
    for (const p of c.co ?? []) if (leftSet.has(p)) (dependants.get(p) ?? dependants.set(p, []).get(p)!).push({ code: c.code, same: true })
  }
  const memo = new Map<string, number>()
  const depth = (code: string, seen: Set<string>): number => {
    if (memo.has(code)) return memo.get(code)!
    if (seen.has(code)) return 1
    seen.add(code)
    let d = 1
    for (const x of dependants.get(code) ?? []) d = Math.max(d, depth(x.code, seen) + (x.same ? 0 : 1))
    seen.delete(code)
    memo.set(code, d)
    return d
  }
  for (const c of left) depth(c.code, new Set())
  return memo
}

type Order = (a: Course, b: Course, d: Map<string, number>) => number
const ORDERS: Order[] = [
  (a, b, d) => d.get(b.code)! - d.get(a.code)! || a.level - b.level || b.hours - a.hours,
  (a, b, d) => d.get(b.code)! - d.get(a.code)! || b.hours - a.hours || a.level - b.level,
  (a, b, d) => a.level - b.level || d.get(b.code)! - d.get(a.code)! || b.hours - a.hours,
]

function run(done: Set<string>, opts: PlanOpts, pins: Record<string, string>, order: Order): PlanResult {
  const left = ALL_PLAN.filter((c) => !done.has(c.code))
  const leftSet = new Set(left.map((c) => c.code))
  const d = depths(left)
  const passed = new Set(done) // passed before the term being planned
  let hoursDone = 0
  for (const c of done) hoursDone += planByCode.get(c)?.hours ?? 0
  const placed = new Set<string>()
  const terms: TermPlan[] = []
  const notes: string[] = []
  const pinWarned = new Set<string>()
  const keys: string[] = []
  let key = opts.start
  if (parseTerm(key).sem === 3 && !opts.summer) key = nextTerm(key, false)
  let empty = 0

  for (let n = 0; n < 40 && placed.size < left.length; n++, key = nextTerm(key, opts.summer)) {
    keys.push(key)
    const { sem } = parseTerm(key)
    const summer = sem === 3
    const cap = summer ? SUMMER_HOURS : opts.mode === 'hours' ? opts.hours : MAX_HOURS
    const maxN = opts.mode === 'courses' ? (summer ? Math.min(3, opts.courses) : opts.courses) : 99
    const pinnedFuture = Object.entries(pins).some(([c, t]) => leftSet.has(c) && !placed.has(c) && keys.indexOf(t) === -1)

    const why = (c: Course): string | null => {
      const missing = prereqs(c, leftSet).filter((p) => !passed.has(p))
      if (missing.length) return `needs ${missing.join(', ')}`
      const min = c.minHours ?? (c.code.startsWith('IE-E') ? ELECTIVE_MIN_HOURS : 0)
      if (min && hoursDone < min) return `needs ${min} credit hours`
      // summer: no IE (major) course is offered; MATH and GE courses can be taken at another university
      if (summer && !SUMMER_OK.test(c.code)) return 'not offered in summer'
      const off = OFFERED[c.code]
      if (off && !off.includes(sem)) return 'not offered this term'
      return null
    }
    const pinOk = (c: Course) => {
      const p = pins[c.code]
      if (!p) return true
      const at = keys.indexOf(p)
      if (at === -1) return false // pinned to a later term
      if (p !== key && !pinWarned.has(c.code)) {
        pinWarned.add(c.code)
        notes.push(`${c.code} could not go in ${termLabel(p)} (${whyLater.get(c.code) ?? 'its conditions are not met'}), so it is in the first term after that.`)
      }
      return true
    }

    const term: Course[] = []
    let hours = 0
    const inTerm = new Set<string>()
    const tryAdd = (c: Course, force: boolean) => {
      if (inTerm.has(c.code) || placed.has(c.code)) return
      if (why(c)) return
      const bundle = [c]
      for (const co of c.co ?? []) {
        if (passed.has(co) || inTerm.has(co)) continue
        const cc = planByCode.get(co) as Course | undefined
        if (!cc || placed.has(co) || why(cc) || !pinOk(cc)) return
        bundle.push(cc)
      }
      const h = bundle.reduce((s, x) => s + x.hours, 0)
      const cnt = bundle.filter((x) => x.hours > 1).length
      const count = term.filter((x) => x.hours > 1).length
      if (!force && (hours + h > cap || count + cnt > maxN)) return
      if (force && hours + h > MAX_HOURS && term.length) return
      for (const x of bundle) {
        term.push(x)
        inTerm.add(x.code)
      }
      hours += h
    }

    const cands = left.filter((c) => !placed.has(c.code) && pinOk(c)).sort((a, b) => order(a, b, d))
    // pinned to this term (or overdue) first
    for (const c of cands) if (pins[c.code] && keys.includes(pins[c.code])) tryAdd(c, true)
    for (const c of cands) tryAdd(c, false)
    for (const c of left) if (!placed.has(c.code) && pins[c.code] === key && !inTerm.has(c.code)) whyLater.set(c.code, why(c) ?? 'the term is full')

    for (const c of term) placed.add(c.code)
    for (const c of term) {
      passed.add(c.code)
      hoursDone += c.hours
    }
    if (term.length === 0) {
      if (summer) continue
      empty++
      if (empty >= 3 && !pinnedFuture) break
    } else empty = 0
    const warnings: string[] = []
    const hard = term.filter((c) => HARD.has(c.code)).map((c) => c.code)
    if (hours > cap) warnings.push(`${hours} hours is over the ${cap}-hour limit you set (because of pinned courses).`)
    else if (!summer && hours >= 19) warnings.push(`Heavy term: ${hours} credit hours.`)
    if (hard.length >= 3) warnings.push(`${hard.length} demanding courses together: ${hard.join(', ')}.`)
    terms.push({ key, label: termLabel(key), summer, courses: term.sort((a, b) => a.level - b.level || a.code.localeCompare(b.code)), hours, warnings })
  }

  // drop empty terms at the end
  while (terms.length && terms[terms.length - 1].courses.length === 0) terms.pop()

  const unplaced = left
    .filter((c) => !placed.has(c.code))
    .map((c) => ({ code: c.code, why: (c.pre ?? []).filter((p) => !leftSet.has(p) && !done.has(p)).length ? 'a prerequisite is missing' : 'its conditions could not be met' }))

  const totalLeft = left.reduce((s, c) => s + c.hours, 0)
  const chain = Math.max(0, ...left.map((c) => d.get(c.code) ?? 1))
  return { terms, unplaced, notes, bound: Math.max(chain, Math.ceil(totalLeft / MAX_HOURS)) }
}

// why a pinned course was pushed, filled while planning (shared by one run at a time)
const whyLater = new Map<string, string>()

/** Plan the remaining courses. "fast" tries a few orders and keeps the one that ends soonest. */
export function planRemaining(done: Set<string>, opts: PlanOpts, pins: Record<string, string> = {}): PlanResult {
  const orders = opts.mode === 'fast' ? ORDERS : ORDERS.slice(0, 1)
  let best: PlanResult | null = null
  for (const o of orders) {
    whyLater.clear()
    const r = run(done, opts, pins, o)
    if (
      !best ||
      r.unplaced.length < best.unplaced.length ||
      (r.unplaced.length === best.unplaced.length && score(r) < score(best))
    )
      best = r
  }
  // fastest: keep the same number of terms but spread the load (lowest hour cap that still fits)
  if (opts.mode === 'fast' && best && best.unplaced.length === 0) {
    for (let h = MAX_HOURS - 1; h >= 12; h--) {
      let found: PlanResult | null = null
      for (const o of ORDERS) {
        whyLater.clear()
        const r = run(done, { ...opts, mode: 'hours', hours: h }, pins, o)
        if (r.unplaced.length === 0 && r.terms.length <= best.terms.length && regularTerms(r) <= regularTerms(best)) {
          found = r
          break
        }
      }
      if (!found) break
      best = found
    }
  }
  return best!
}

function score(r: PlanResult): number {
  const regular = r.terms.filter((t) => !t.summer).length
  const heavy = r.terms.reduce((s, t) => s + t.warnings.length, 0)
  return r.terms.length * 100 + regular * 10 + heavy
}

/** Regular (non-summer) terms in a result. */
export function regularTerms(r: PlanResult) {
  return r.terms.filter((t) => !t.summer).length
}
