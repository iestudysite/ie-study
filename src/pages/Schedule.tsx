import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BackIcon } from '../components/Icons'
import {
  byCode, COLORS, combos, DAYS, describe, extracted, fmt, MAX_COMBOS, metrics, optionsOf, overlaps,
  piecesOf, schedCourses, SETS, slotsOf, term, readSaved, SAVED_ID, emailOf, examStart, examTime, countdown,
  type Filters, type Pick, type SchedCourse, type Section, type Slot,
} from '../schedule'
import { setCourseData, useProgress, type CourseProgress } from '../progress'

const LS = 'ie-schedule-v1'
const KIND = { lec: 'Lecture', tut: 'Tutorial', lab: 'Lab' } as const

interface Saved { codes: string[]; sel: Record<string, Pick>; f: Filters }

function load(): Saved {
  const empty: Saved = { codes: [], sel: {}, f: { start: 8, end: 20, off: [], sort: 'gaps', open: true } }
  try {
    const s = JSON.parse(localStorage.getItem(LS) ?? 'null') as Saved | null
    if (!s) return empty
    const codes = s.codes.filter((c) => byCode.has(c))
    return { codes, sel: s.sel ?? {}, f: { ...empty.f, ...s.f } }
  } catch {
    return empty
  }
}

type Busy = Slot & { code: string; ci: number; kind: 'lec' | 'tut' | 'lab'; sec: string }

export default function Schedule() {
  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const [editing, setEditing] = useState(false)
  if (saved && !editing) {
    return <MySchedule picks={saved.picks} savedAt={saved.savedAt} onEdit={() => setEditing(true)} />
  }
  return <Builder saved={saved?.picks ?? null} onDone={() => setEditing(false)} />
}

function Builder({ saved, onDone }: { saved: Record<string, Pick> | null; onDone: () => void }) {
  const [state, setState] = useState<Saved>(() => {
    const s = load()
    // editing a saved schedule starts from the saved sections
    return saved ? { ...s, codes: Object.keys(saved), sel: { ...saved } } : s
  })
  const { codes, sel, f } = state
  const [toast, setToast] = useState('')
  const [shown, setShown] = useState(10)
  const timer = useRef<number>(undefined)

  useEffect(() => {
    try { localStorage.setItem(LS, JSON.stringify(state)) } catch { /* private mode */ }
  }, [state])

  const say = (m: string) => {
    setToast(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 4000)
  }

  const chosen = codes.map((c) => byCode.get(c)!)
  const colorOf = (code: string) => COLORS[codes.indexOf(code) % COLORS.length]

  const busy = (except?: string, s = sel): Busy[] =>
    chosen.flatMap((c, ci) =>
      c.code === except ? [] : piecesOf(c, s[c.code]).flatMap((p) =>
        slotsOf(p.sec).map((z) => ({ ...z, code: c.code, ci, kind: p.kind, sec: p.sec.section }))),
    )

  const clashWith = (slots: Slot[], except: string) => {
    const b = busy(except)
    return [...new Set(b.filter((y) => slots.some((x) => x.d === y.d && x.s < y.e && y.s < x.e)).map((y) => y.code))]
  }

  function add(code: string) {
    if (!code || codes.includes(code)) return
    const c = byCode.get(code)!
    const b = busy()
    const opts = optionsOf(c)
    const free = opts.find((o) => !o.closed && !overlaps(o.slots, b)) ?? opts.find((o) => !overlaps(o.slots, b))
    if (!free) say(`${code} clashes with every section. It is added in red; try "All possible schedules" below.`)
    setState((s) => ({ ...s, codes: [...s.codes, code], sel: { ...s.sel, [code]: (free ?? opts[0]).pick } }))
  }

  function remove(code: string) {
    setState((s) => {
      const sel2 = { ...s.sel }
      delete sel2[code]
      return { ...s, codes: s.codes.filter((c) => c !== code), sel: sel2 }
    })
  }

  function change(c: SchedCourse, k: 0 | 1 | 2, v: number) {
    const p: Pick = [...(sel[c.code] ?? [0, -1, -1])] as Pick
    if (k === 0) {
      const g = c.groups[v]
      p[0] = v
      const b = busy(c.code)
      const freeIdx = (list: Section[]) => {
        if (!list.length) return -1
        const j = list.findIndex((x) => !overlaps(slotsOf(x), b))
        return j >= 0 ? j : 0
      }
      p[1] = freeIdx(g.tutorials)
      p[2] = freeIdx(g.labs)
    } else p[k] = v
    const cl = [...new Set(piecesOf(c, p).flatMap((x) => clashWith(slotsOf(x.sec), c.code)))]
    if (cl.length) {
      say(`Not allowed: that section clashes with ${cl.join(', ')}.`)
      return
    }
    setState((s) => ({ ...s, sel: { ...s.sel, [c.code]: p } }))
  }

  const all = busy()
  const m = metrics(all)
  const hasClash = all.some((x) => all.some((y) => y !== x && y.code !== x.code && y.d === x.d && x.s < y.e && y.s < x.e))
  const hours = chosen.reduce((n, c) => n + c.hours, 0)

  const list = useMemo(() => combos(chosen, f), [codes.join(), f]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(10), [list])
  const isCurrent = (picks: Pick[]) => picks.every((p, i) => JSON.stringify(sel[codes[i]]) === JSON.stringify(p))

  function save() {
    const picks = Object.fromEntries(codes.map((c) => [c, sel[c]]))
    setCourseData(SAVED_ID, { s: { term, savedAt: new Date().toISOString(), picks } } as unknown as CourseProgress)
    onDone()
  }

  const setF = (patch: Partial<Filters>) => setState((s) => ({ ...s, f: { ...s.f, ...patch } }))

  return (
    <main className="page sched">
      <Link to="/" className="back-link dark"><BackIcon size={18} />My courses</Link>
      <div>
        <h1 className="h1">Schedule builder</h1>
        <p className="muted small sched-sub">
          {term} · Riyadh (male) · sections from Edugate, {extracted}. Pick your sections; a section that clashes is refused.
        </p>
      </div>

      <div className="sched-stats">
        <div className="stat"><b>{hours}</b><span>credit hours</span></div>
        <div className="stat"><b>{m.days.length}</b><span>days</span></div>
        <div className="stat"><b>{all.length ? fmt(m.first) : '–'}</b><span>earliest</span></div>
        <div className="stat"><b>{all.length ? fmt(m.last) : '–'}</b><span>latest</span></div>
        <div className="stat"><b>{Math.round(m.gaps / 6) / 10} h</b><span>gaps</span></div>
        <div className="stat"><b className={hasClash ? 'bad-text' : 'teal'}>{hasClash ? 'Clash' : 'OK'}</b><span>status</span></div>
      </div>

      <div className="card sched-save">
        <span className="grow small">
          {chosen.length === 0
            ? 'Add your courses, then save the schedule you will register.'
            : hasClash
              ? 'Fix the clash (red) before saving.'
              : saved ? 'Save your changes to update your schedule and exam countdown.' : 'Happy with it? Save it as your schedule to get your final exam countdown.'}
        </span>
        {saved && <button className="btn btn-outline" onClick={onDone}>Cancel</button>}
        <button className="btn btn-primary" disabled={chosen.length === 0 || hasClash} onClick={save}>
          {saved ? 'Save changes' : 'Save my schedule'}
        </button>
      </div>

      <div className="sched-main">
        <div className="sched-side">
          <AddCourse codes={codes} onAdd={add} />
          {chosen.length === 0 && <p className="empty">Add your courses above to start.</p>}
          {chosen.map((c) => {
            const p = sel[c.code] ?? [0, -1, -1]
            const g = c.groups[p[0]] ?? c.groups[0]
            const opt = (s: Section, i: number) => {
              const cl = clashWith(slotsOf(s), c.code)
              return (
                <option key={i} value={i}>
                  {s.section}: {describe(s)}{s.open ? '' : ' (closed)'}{cl.length ? ` ⚠ clashes with ${cl.join(', ')}` : ''}
                </option>
              )
            }
            return (
              <div key={c.code} className="card sched-card">
                <div className="sched-card-head">
                  <span className="sw" style={{ background: colorOf(c.code) }} />
                  <b>{c.code}</b>
                  <span className="grow ar-name" dir="rtl">{c.name}</span>
                  <button className="link-btn" onClick={() => remove(c.code)} aria-label={`Remove ${c.code}`}>Remove</button>
                </div>
                <label className="sched-row">
                  <span>Lecture</span>
                  <select className="input" value={p[0]} onChange={(e) => change(c, 0, +e.target.value)}>
                    {c.groups.map((gg, i) => opt(gg.lecture, i))}
                  </select>
                </label>
                <Instructors secs={[g.lecture, g.tutorials[p[1]], g.labs[p[2]]]} />
                {g.tutorials.length > 0 && (
                  <label className="sched-row">
                    <span>Tutorial</span>
                    <select className="input" value={p[1]} onChange={(e) => change(c, 1, +e.target.value)}>
                      {g.tutorials.map(opt)}
                    </select>
                  </label>
                )}
                {g.labs.length > 0 && (
                  <label className="sched-row">
                    <span>Lab</span>
                    <select className="input" value={p[2]} onChange={(e) => change(c, 2, +e.target.value)}>
                      {g.labs.map(opt)}
                    </select>
                  </label>
                )}
              </div>
            )
          })}
        </div>
        <Week busy={all} colorOf={colorOf} />
      </div>

      <section className="stack">
        <h2 className="h2">All possible schedules</h2>
        <p className="muted small">Every clash-free combination of your courses, best first. Tap “Apply” to use one.</p>
        <div className="card sched-filters">
          <label><span className="label">Start from</span>
            <select className="input" value={f.start} onChange={(e) => setF({ start: +e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => i + 8).map((h) => <option key={h} value={h}>{fmt(h * 60)}{h === 8 ? ' (any)' : ''}</option>)}
            </select>
          </label>
          <label><span className="label">Finish by</span>
            <select className="input" value={f.end} onChange={(e) => setF({ end: +e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => i + 9).map((h) => <option key={h} value={h}>{fmt(h * 60)}{h === 20 ? ' (any)' : ''}</option>)}
            </select>
          </label>
          <label><span className="label">Sort by</span>
            <select className="input" value={f.sort} onChange={(e) => setF({ sort: e.target.value as Filters['sort'] })}>
              <option value="gaps">Fewest gaps</option>
              <option value="days">Fewest days</option>
              <option value="late">Latest start</option>
              <option value="early">Earliest finish</option>
            </select>
          </label>
          <div><span className="label">Days off</span>
            <div className="sched-days">
              {[1, 2, 3, 4, 5].map((d) => (
                <label key={d} className="check">
                  <input type="checkbox" checked={f.off.includes(d)}
                    onChange={(e) => setF({ off: e.target.checked ? [...f.off, d] : f.off.filter((x) => x !== d) })} />
                  {DAYS[d]}
                </label>
              ))}
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={f.open} onChange={(e) => setF({ open: e.target.checked })} />
            Open sections only
          </label>
        </div>
        {chosen.length === 0 ? null : list.length === 0 ? (
          <p className="note">No clash-free schedule with these settings. Loosen the filters above.</p>
        ) : (
          <p className="small"><b>{list.length >= MAX_COMBOS ? `More than ${MAX_COMBOS}` : list.length}</b> possible schedule{list.length === 1 ? '' : 's'}</p>
        )}
        {list.slice(0, shown).map((o, i) => {
          const cur = isCurrent(o.picks)
          return (
            <div key={i} className={`card combo${cur ? ' cur' : ''}`}>
              <div className="grow">
                <div className="combo-meta">
                  <span>#{i + 1}</span>
                  <span><b>{o.m.days.length}</b> days</span>
                  <span>{fmt(o.m.first)}–{fmt(o.m.last)}</span>
                  <span><b>{Math.round(o.m.gaps / 6) / 10} h</b> gaps</span>
                  {o.tba && <span className="amber">some times not set</span>}
                </div>
                <div className="combo-secs">
                  {o.picks.map((p, j) => {
                    const c = chosen[j]
                    return (
                      <span key={c.code}>
                        <b>{c.code}</b> {piecesOf(c, p).map((x) => (x.kind === 'lec' ? '' : KIND[x.kind] + ' ') + x.sec.section).join(' + ')}
                      </span>
                    )
                  })}
                </div>
              </div>
              <button className={cur ? 'btn-small' : 'btn-small primary'} disabled={cur}
                onClick={() => {
                  setState((s) => ({ ...s, sel: { ...s.sel, ...Object.fromEntries(o.picks.map((p, j) => [codes[j], p])) } }))
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}>
                {cur ? 'Applied' : 'Apply'}
              </button>
            </div>
          )
        })}
        {shown < list.length && (
          <button className="btn btn-outline" onClick={() => setShown((n) => n + 20)}>Show more</button>
        )}
      </section>

      <Exams chosen={chosen} countdown={false} />

      {toast && <div className="sched-toast" role="status">{toast}</div>}
    </main>
  )
}

function AddCourse({ codes, onAdd }: { codes: string[]; onAdd: (c: string) => void }) {
  return (
    <label className="stack sched-add">
      <span className="label">Add a course</span>
      <select className="input" value="" onChange={(e) => onAdd(e.target.value)}>
        <option value="">Choose a course…</option>
        {SETS.map((s) => (
          <optgroup key={s.id} label={s.label}>
            {schedCourses.filter((c) => c.set === s.id && !codes.includes(c.code)).map((c) => (
              <option key={c.code} value={c.code}>{c.code} · {c.name} ({c.hours}h)</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

const EXAM_DAYS = ['', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const START = 8 * 60
const END = 20 * 60
const PH = 46

function Week({ busy, colorOf }: { busy: Busy[]; colorOf: (c: string) => string }) {
  const H = ((END - START) / 60) * PH
  const hours = Array.from({ length: (END - START) / 60 + 1 }, (_, i) => START + i * 60)
  return (
    <div className="card week-box">
      <div className="week">
        <div />
        {[1, 2, 3, 4, 5].map((d) => <div key={d} className="week-dh">{DAYS[d]}</div>)}
        <div className="week-col week-hours" style={{ height: H }}>
          {hours.map((m) => (
            <span key={m} className="week-hl" style={{ top: ((m - START) / 60) * PH }}>{fmt(m).replace(' AM', '').replace(' PM', '')}</span>
          ))}
        </div>
        {[1, 2, 3, 4, 5].map((d) => (
          <div key={d} className="week-col" style={{ height: H }}>
            {hours.slice(0, -1).map((m) => <div key={m} className="week-hr" style={{ top: ((m - START) / 60) * PH }} />)}
            {busy.filter((x) => x.d === d).map((x, i) => {
              const clash = busy.some((y) => y !== x && y.d === d && y.code !== x.code && x.s < y.e && y.s < x.e)
              const top = ((Math.max(x.s, START) - START) / 60) * PH
              const h = Math.max(((Math.min(x.e, END) - Math.max(x.s, START)) / 60) * PH - 2, 18)
              return (
                <div key={i} className={`blk ${x.kind}${clash ? ' clash' : ''}`} style={{ top, height: h, background: colorOf(x.code) }}
                  title={`${x.code} ${KIND[x.kind]} ${x.sec} · ${fmt(x.s)}–${fmt(x.e)}`}>
                  <b>{x.code}</b>
                  <span>{x.kind !== 'lec' ? KIND[x.kind] + ' ' : ''}{x.sec}</span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="week-legend">Lectures are solid; tutorials and labs are striped. A red outline means a clash.</p>
    </div>
  )
}

function Exams({ chosen, countdown: live }: { chosen: SchedCourse[]; countdown: boolean }) {
  const now = useNow(live)
  const ex = chosen.filter((c) => c.exam).sort((a, b) => a.exam!.date.localeCompare(b.exam!.date))
  const noExam = chosen.filter((c) => !c.exam)
  if (!chosen.length) return null
  const dn = (s: string) => { const p = s.split('-').map(Number); return p[0] * 400 + p[1] * 31 + p[2] }
  return (
    <section className="stack">
      <h2 className="h2">Final exams</h2>
      {ex.length > 0 && (
        <div className="card table-wrap">
          <table className="sched-table">
            <thead><tr><th>Date (Hijri)</th><th>Day</th><th>Course</th><th>Time</th>{live && <th>Time left</th>}<th /></tr></thead>
            <tbody>
              {ex.map((c, i) => {
                const prev = ex[i - 1], next = ex[i + 1]
                let flag = ''
                if (prev?.exam!.date === c.exam!.date || next?.exam!.date === c.exam!.date) flag = 'Two exams on one day'
                else if ((prev && dn(c.exam!.date) - dn(prev.exam!.date) === 1) || (next && dn(next.exam!.date) - dn(c.exam!.date) === 1)) flag = 'Back-to-back days'
                const [y, mo, d] = c.exam!.date.split('-')
                return (
                  <tr key={c.code}>
                    <td>{+d}/{+mo}/{y}</td>
                    <td>{EXAM_DAYS[c.exam!.day] ?? ''}</td>
                    <td><b>{c.code}</b></td>
                    <td>{examTime(c.exam!.time)}</td>
                    {live && <td><Left at={examStart(c.exam!)} now={now} /></td>}
                    <td className="bad-text small">{flag}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {noExam.length > 0 && <p className="muted small">No exam date on Edugate yet: {noExam.map((c) => c.code).join(', ')}.</p>}
    </section>
  )
}

function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const t = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(t)
  }, [on])
  return now
}

function Left({ at, now }: { at: number | null; now: number }) {
  if (at === null) return <span className="muted">–</span>
  const ms = at - now
  const g = new Date(at + 3 * 3600000)
  const greg = g.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return (
    <span className={ms > 0 && ms < 3 * 86400000 ? 'amber' : ms <= 0 ? 'muted' : 'teal'}>
      <b>{countdown(ms)}</b> <span className="muted small">({greg})</span>
    </span>
  )
}

/** The confirmed schedule: week view, final exams with a countdown, and an Edit button. */
function MySchedule({ picks, savedAt, onEdit }: { picks: Record<string, Pick>; savedAt: string; onEdit: () => void }) {
  const codes = Object.keys(picks)
  const chosen = codes.map((c) => byCode.get(c)!)
  const colorOf = (code: string) => COLORS[codes.indexOf(code) % COLORS.length]
  const busy: Busy[] = chosen.flatMap((c, ci) =>
    piecesOf(c, picks[c.code]).flatMap((p) => slotsOf(p.sec).map((z) => ({ ...z, code: c.code, ci, kind: p.kind, sec: p.sec.section }))),
  )
  const m = metrics(busy)
  const hours = chosen.reduce((n, c) => n + c.hours, 0)
  const now = useNow(true)
  const next = chosen
    .map((c) => ({ c, at: c.exam ? examStart(c.exam) : null }))
    .filter((x): x is { c: SchedCourse; at: number } => x.at !== null && x.at > now)
    .sort((a, b) => a.at - b.at)[0]

  return (
    <main className="page sched">
      <Link to="/" className="back-link dark"><BackIcon size={18} />My courses</Link>
      <div className="sched-title">
        <div className="grow">
          <h1 className="h1">My schedule</h1>
          <p className="muted small sched-sub">{term} · saved {new Date(savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
        </div>
        <button className="btn btn-outline" onClick={onEdit}>Edit schedule</button>
      </div>

      {next && (
        <div className="continue">
          <span className="continue-label">NEXT FINAL EXAM</span>
          <span className="continue-title">{next.c.code} · {countdown(next.at - now)} left</span>
          <span className="continue-count">{examTime(next.c.exam!.time)}, {new Date(next.at + 3 * 3600000).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</span>
        </div>
      )}

      <div className="sched-stats">
        <div className="stat"><b>{hours}</b><span>credit hours</span></div>
        <div className="stat"><b>{codes.length}</b><span>courses</span></div>
        <div className="stat"><b>{m.days.length}</b><span>days</span></div>
        <div className="stat"><b>{busy.length ? fmt(m.first) : '–'}</b><span>earliest</span></div>
        <div className="stat"><b>{busy.length ? fmt(m.last) : '–'}</b><span>latest</span></div>
        <div className="stat"><b>{Math.round(m.gaps / 6) / 10} h</b><span>gaps</span></div>
      </div>

      <div className="sched-main mine">
        <div className="sched-side">
          {chosen.map((c) => (
            <div key={c.code} className="card sched-card">
              <div className="sched-card-head">
                <span className="sw" style={{ background: colorOf(c.code) }} />
                <b>{c.code}</b>
                <span className="grow ar-name" dir="rtl">{c.name}</span>
              </div>
              {piecesOf(c, picks[c.code]).map((p) => (
                <div key={p.sec.section} className="sched-row">
                  <span>{KIND[p.kind]}</span>
                  <span className="sched-val">{p.sec.section} · {describe(p.sec)}</span>
                </div>
              ))}
              <Instructors secs={piecesOf(c, picks[c.code]).map((p) => p.sec)} />
            </div>
          ))}
        </div>
        <Week busy={busy} colorOf={colorOf} />
      </div>

      <Exams chosen={chosen} countdown />
    </main>
  )
}

/** Instructor names (as on Edugate) with their email when the department lists it. */
function Instructors({ secs }: { secs: (Section | undefined)[] }) {
  const names = [...new Set(secs.map((s) => s?.instructor).filter((n): n is string => !!n))]
  if (!names.length) return null
  return (
    <div className="sched-inst">
      {names.map((n) => {
        const e = emailOf(n)
        return (
          <span key={n}>
            <span className="ar-inline" dir="rtl">{n}</span>
            {e && <> · <a href={`mailto:${e}`}>{e}</a></>}
          </span>
        )
      })}
    </div>
  )
}
