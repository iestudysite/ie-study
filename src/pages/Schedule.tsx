import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { BackIcon } from '../components/Icons'
import {
  byCode, COLORS, combos, DAYS, describe, fmt, MAX_COMBOS, metrics, overlaps, optionsOf, keepsPins,
  piecesOf, LEVELS, levelLabel, shortLevel, slotsOf, term, readSaved, SAVED_ID, emailOf, examStart, examTime, countdown,
  type Filters, type Lock, type Pick, type Pinned, type SchedCourse, type Section, type Slot,
} from '../schedule'
import { useRatingSummary } from '../ratings'
import ConfirmButton from '../components/Confirm'
import { setCourseData, useProgress, type CourseProgress } from '../progress'
import { supabase } from '../supabase'
import { fmtWhen, useSections } from '../sections'
import { SECTIONS_UNTIL } from '../term'

const LS = 'ie-schedule-v1'
const KIND = { lec: 'Lecture', tut: 'Tutorial', lab: 'Lab' } as const

interface Saved {
  codes: string[]
  sel: Record<string, Pick>
  f: Filters
  /** Courses set aside for now: left out of the week, hours, clashes and the schedule list. */
  hidden: string[]
  /** Pinned parts per course. */
  locks: Record<string, Lock>
}

function load(): Saved {
  const empty: Saved = { codes: [], sel: {}, f: { start: 8, end: 20, off: [], sort: 'gaps', open: true }, hidden: [], locks: {} }
  try {
    const s = JSON.parse(localStorage.getItem(LS) ?? 'null') as Saved | null
    if (!s) return empty
    const codes = s.codes.filter((c) => byCode.has(c))
    const keep = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => codes.includes(k)))
    return { codes, sel: s.sel ?? {}, f: { ...empty.f, ...s.f }, hidden: (s.hidden ?? []).filter((c) => codes.includes(c)), locks: keep(s.locks) }
  } catch {
    return empty
  }
}

type Busy = Slot & { code: string; ci: number; kind: 'lec' | 'tut' | 'lab'; sec: string; x?: Section }
const NO_LOCK: Lock = [false, false, false]
const LockIcon = ({ on }: { on: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="10" rx="2" />
    {on ? <path d="M8 11V7a4 4 0 0 1 8 0v4" /> : <path d="M8 11V7a4 4 0 0 1 7.5-2" />}
  </svg>
)
const EyeIcon = ({ off }: { off?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M3 3l18 18" />}
  </svg>
)

export default function Schedule() {
  useSections() // re-render when admins publish new sections
  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const [editing, setEditing] = useState(false)
  if (saved && !editing) {
    return <MySchedule picks={saved.picks} savedAt={saved.savedAt} onEdit={() => setEditing(true)} />
  }
  return <Builder saved={saved?.picks ?? null} onDone={() => setEditing(false)} />
}

type Step = 'pick' | 'choose' | 'edit'

function Builder({ saved, onDone }: { saved: Record<string, Pick> | null; onDone: () => void }) {
  const [state, setState] = useState<Saved>(() => {
    const s = load()
    // editing a saved schedule starts from the saved sections
    return saved ? { ...s, codes: Object.keys(saved), sel: { ...saved }, hidden: [], locks: {} } : s
  })
  const { codes, sel, f, hidden, locks } = state
  const [step, setStep] = useState<Step>(saved ? 'edit' : 'pick')
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null)
  const [shown, setShown] = useState(12)
  const timer = useRef<number>(undefined)

  useEffect(() => {
    try { localStorage.setItem(LS, JSON.stringify(state)) } catch { /* private mode */ }
  }, [state])
  useEffect(() => { window.scrollTo(0, 0) }, [step])

  const say = (text: string, ok = false) => {
    setToast({ text, ok })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), 4500)
  }

  const chosen = codes.map((c) => byCode.get(c)!)
  const active = chosen.filter((c) => !hidden.includes(c.code))
  const colorOf = (code: string) => COLORS[codes.indexOf(code) % COLORS.length]
  const lockOf = (code: string): Lock => locks[code] ?? NO_LOCK
  const pinOf = (code: string): Pinned | undefined =>
    locks[code]?.some(Boolean) && sel[code] ? { pick: sel[code], lock: locks[code] } : undefined
  const pinCount = active.reduce((n, c) => n + lockOf(c.code).filter(Boolean).length * Number(!!sel[c.code]), 0)

  const busy = (except?: string, s = sel): Busy[] =>
    active.flatMap((c) =>
      c.code === except ? [] : piecesOf(c, s[c.code]).flatMap((p) =>
        slotsOf(p.sec).map((z) => ({ ...z, code: c.code, ci: codes.indexOf(c.code), kind: p.kind, sec: p.sec.section, x: p.sec }))),
    )

  const clashWith = (slots: Slot[], except: string) => {
    const b = busy(except)
    return [...new Set(b.filter((y) => slots.some((x) => x.d === y.d && x.s < y.e && y.s < x.e)).map((y) => y.code))]
  }

  function toggle(code: string) {
    setState((s) => {
      if (s.codes.includes(code)) {
        const sel2 = { ...s.sel }
        delete sel2[code]
        const locks2 = { ...s.locks }
        delete locks2[code]
        return { ...s, codes: s.codes.filter((c) => c !== code), sel: sel2, locks: locks2, hidden: s.hidden.filter((c) => c !== code) }
      }
      return { ...s, codes: [...s.codes, code] }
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

  /** Pin or unpin one part. Pinning a tutorial or lab pins its lecture; unpinning the lecture frees all. */
  function togglePart(code: string, i: 0 | 1 | 2) {
    setState((s) => {
      const l: Lock = [...(s.locks[code] ?? NO_LOCK)] as Lock
      if (i === 0) { if (l[0]) { l[0] = l[1] = l[2] = false } else l[0] = true }
      else { l[i] = !l[i]; if (l[i]) l[0] = true }
      const locks2 = { ...s.locks, [code]: l }
      if (!l.some(Boolean)) delete locks2[code]
      return { ...s, locks: locks2 }
    })
  }

  /** Pin every part of a course, or free it if anything is pinned. */
  function toggleCourse(code: string) {
    const pick = sel[code]
    if (!pick) return
    setState((s) => {
      const locks2 = { ...s.locks }
      if (s.locks[code]?.some(Boolean)) delete locks2[code]
      else locks2[code] = [true, pick[1] >= 0, pick[2] >= 0]
      return { ...s, locks: locks2 }
    })
  }

  /** From a schedule option: pin that course's sections, so the list keeps them. */
  function pinFrom(code: string, pick: Pick) {
    setState((s) => ({ ...s, sel: { ...s.sel, [code]: pick }, locks: { ...s.locks, [code]: [true, pick[1] >= 0, pick[2] >= 0] } }))
    say(`${code} pinned. The list now keeps these sections.`, true)
  }

  function hide(code: string) {
    setState((s) => ({ ...s, hidden: [...s.hidden, code] }))
    say(`${code} is hidden for now. Bring it back any time.`, true)
  }

  /** Bring a hidden course back. If its sections now clash, move it to the closest free option. */
  function unhide(c: SchedCourse) {
    const b = busy(c.code)
    const p = sel[c.code]
    const back = (s: Saved, sel2: Record<string, Pick>) => ({ ...s, sel: sel2, hidden: s.hidden.filter((x) => x !== c.code) })
    if (!p || !overlaps(piecesOf(c, p).flatMap((x) => slotsOf(x.sec)), b)) {
      setState((s) => back(s, s.sel))
      return
    }
    const pin = pinOf(c.code)
    const best = optionsOf(c)
      .filter((o) => keepsPins(o.pick, pin) && !overlaps(o.slots, b))
      .sort((x, y) => Number(x.pick[0] !== p[0]) - Number(y.pick[0] !== p[0]) || Number(x.closed) - Number(y.closed))[0]
    if (!best) {
      setState((s) => back(s, s.sel))
      say(`${c.code} is back, but every section of it clashes with your other courses.`)
      return
    }
    setState((s) => back(s, { ...s.sel, [c.code]: best.pick }))
    say(`${c.code} is back. Its old section clashed, so it moved to ${piecesOf(c, best.pick).map((x) => x.sec.section).join(' / ')}.`, true)
  }

  const all = busy()
  const m = metrics(all)
  const hasClash = all.some((x) => all.some((y) => y !== x && y.code !== x.code && y.d === x.d && x.s < y.e && y.s < x.e))
  const hours = active.reduce((n, c) => n + c.hours, 0)
  const missing = active.some((c) => !sel[c.code])

  const pinKey = JSON.stringify(active.map((c) => pinOf(c.code) ?? 0))
  const list = useMemo(() => (step === 'choose' ? combos(active, f, active.map((c) => pinOf(c.code))) : []), [codes.join(), hidden.join(), pinKey, f, step]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShown(12) }, [list])

  function pickCombo(picks: Pick[]) {
    setState((s) => ({ ...s, sel: { ...s.sel, ...Object.fromEntries(picks.map((p, j) => [active[j].code, p])) } }))
    setStep('edit')
  }

  function save() {
    const keep = active.map((c) => c.code)
    const picks = Object.fromEntries(keep.map((c) => [c, sel[c]]))
    setCourseData(SAVED_ID, { s: { term, savedAt: new Date().toISOString(), picks } } as unknown as CourseProgress)
    setState((s) => ({ ...s, codes: keep, hidden: [] }))
    onDone()
  }

  const setF = (patch: Partial<Filters>) => setState((s) => ({ ...s, f: { ...s.f, ...patch } }))

  const steps = (
    <ol className="sched-steps">
      {(['pick', 'choose', 'edit'] as Step[]).map((s, i) => (
        <li key={s} className={s === step ? 'on' : ''}>
          <span>{i + 1}</span>{s === 'pick' ? 'Courses' : s === 'choose' ? 'Pick a schedule' : 'Adjust & save'}
        </li>
      ))}
    </ol>
  )

  return (
    <main className="page sched">
      {saved
        ? <button className="back-link dark link-plain" onClick={onDone}><BackIcon size={18} />My schedule</button>
        : <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>}
      <div>
        <h1 className="h1">{saved ? 'Edit my schedule' : 'Build my schedule'}</h1>
        <p className="muted small sched-sub">{term} · Riyadh (male)</p>
      </div>
      <SectionsNote />
      {steps}

      {step === 'pick' && (
        <>
          <p className="muted small">Tick the courses you will register this term. The levels follow the IE study plan.</p>
          {LEVELS.map(({ level, courses }) => (
            <section key={String(level)} className="stack">
              <h2 className="h2">{levelLabel(level)}</h2>
              <div className="pick-grid">
                {courses.map((c) => {
                  const on = codes.includes(c.code)
                  return (
                    <label key={c.code} className={`card pick${on ? ' on' : ''}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(c.code)} />
                      <span className="grow">
                        <span className="pick-top"><b>{c.code}</b><span className="lvl">{shortLevel(c.level)}</span><span className="muted small">{c.hours} h</span></span>
                        <span className="ar-name" dir="rtl">{c.name}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </section>
          ))}
          <div className="card sched-save bottom">
            <span className="grow small">
              {codes.length ? <><b>{codes.length}</b> courses · <b>{hours}</b> credit hours</> : 'No courses selected yet.'}
            </span>
            <button className="btn btn-primary" disabled={!codes.length} onClick={() => setStep('choose')}>Show all schedules</button>
          </div>
        </>
      )}

      {step === 'choose' && (
        <>
          <div className="chips wrap">
            {chosen.map((c) => {
              const off = hidden.includes(c.code)
              const pin = !off && pinOf(c.code)
              return (
                <span key={c.code} className={`chip-static${off ? ' off' : ''}${pin ? ' pinned' : ''}`}>
                  <span className="sw" style={{ background: colorOf(c.code) }} />{c.code} <span className="lvl">{shortLevel(c.level)}</span>
                  {off && <button className="chip-x" onClick={() => unhide(c)} title="Bring it back">hidden · bring back</button>}
                  {pin && <button className="chip-x" onClick={() => toggleCourse(c.code)} title="Unpin" aria-label={`Unpin ${c.code}`}><LockIcon on /></button>}
                </span>
              )
            })}
            <button className="link-btn" onClick={() => setStep('pick')}>Change courses</button>
          </div>
          {pinCount > 0 && (
            <p className="pin-note small">
              <LockIcon on /> <span>Showing only schedules that keep your <b>{pinCount}</b> pinned section{pinCount === 1 ? '' : 's'}.</span>
              <button className="link-btn" onClick={() => setState((s) => ({ ...s, locks: {} }))}>Unpin all</button>
            </p>
          )}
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
          {list.length === 0 ? (
            <p className="note">No clash-free schedule for these courses with these settings. Loosen the filters{pinCount ? ', unpin some sections' : ''}, or change your courses.</p>
          ) : (
            <p className="small"><b>{list.length >= MAX_COMBOS ? `${MAX_COMBOS}+` : list.length}</b> clash-free schedule{list.length === 1 ? '' : 's'}, best first. Pick one; you can change sections after.</p>
          )}
          <div className="combo-grid">
            {list.slice(0, shown).map((o, i) => {
              const b: Busy[] = o.picks.flatMap((p, j) => piecesOf(active[j], p).flatMap((x) =>
                slotsOf(x.sec).map((z) => ({ ...z, code: active[j].code, ci: j, kind: x.kind, sec: x.sec.section }))))
              return (
                <div key={i} className="card combo">
                  <div className="combo-meta">
                    <span><b>#{i + 1}</b></span>
                    <span><b>{o.m.days.length}</b> days</span>
                    <span>{fmt(o.m.first)}–{fmt(o.m.last)}</span>
                    <span><b>{Math.round(o.m.gaps / 6) / 10} h</b> gaps</span>
                    {o.tba && <span className="amber">some times not set</span>}
                  </div>
                  <MiniWeek busy={b} colorOf={colorOf} />
                  <div className="pin-row">
                    <span className="muted small">Pin:</span>
                    {active.map((c, j) => pinOf(c.code) ? null : (
                      <button key={c.code} className="pin-chip" onClick={() => pinFrom(c.code, o.picks[j])} title={`Keep ${c.code} ${piecesOf(c, o.picks[j]).map((x) => x.sec.section).join(' / ')} and show schedules around it`}>
                        <span className="sw" style={{ background: colorOf(c.code) }} />{c.code}
                      </button>
                    ))}
                  </div>
                  <button className="btn btn-primary" onClick={() => pickCombo(o.picks)}>Choose this one</button>
                </div>
              )
            })}
          </div>
          {shown < list.length && (
            <button className="btn btn-outline" onClick={() => setShown((n) => n + 12)}>Show more</button>
          )}
        </>
      )}

      {step === 'edit' && (
        <>
          <div className="row-btns">
            <button className={`btn-small${pinCount ? ' on' : ''}`} onClick={() => setStep('choose')}>
              {pinCount ? <><LockIcon on /> Show schedules around my {pinCount} pinned</> : 'See other schedules'}
            </button>
            <button className="btn-small" onClick={() => setStep('pick')}>Change courses</button>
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
              {hasClash ? 'Fix the clash (red) before saving.' : <>Change any section below if you like, then save. You can edit it later.<span className="muted wide-only"> 🔒 pins a section, 👁 hides a course for now.</span></>}
            </span>
            {saved && <button className="btn btn-outline" onClick={onDone}>Cancel</button>}
            {hidden.length > 0 ? (
              <ConfirmButton className="btn btn-primary" disabled={active.length === 0 || hasClash || missing} onConfirm={save}
                label={saved ? 'Save changes' : 'Save my schedule'}
                question={`${hidden.join(', ')} ${hidden.length === 1 ? 'is' : 'are'} hidden. Save the schedule without ${hidden.length === 1 ? 'it' : 'them'}?`}
                yes={`Save without ${hidden.length === 1 ? 'it' : 'them'}`} />
            ) : (
              <button className="btn btn-primary" disabled={active.length === 0 || hasClash || missing} onClick={save}>
                {saved ? 'Save changes' : 'Save my schedule'}
              </button>
            )}
          </div>

          <div className="sched-main">
            <div className="sched-side">
              {chosen.map((c) => {
                const p = sel[c.code]
                if (hidden.includes(c.code)) {
                  return (
                    <div key={c.code} className="card sched-card is-hidden">
                      <div className="sched-card-head">
                        <span className="sw" style={{ background: colorOf(c.code) }} />
                        <b>{c.code}</b>
                        <span className="muted small grow">Hidden for now</span>
                        <button className="btn-small" onClick={() => unhide(c)}><EyeIcon /> Bring back</button>
                      </div>
                    </div>
                  )
                }
                if (!p) {
                  return (
                    <div key={c.code} className="card sched-card">
                      <div className="sched-card-head"><b>{c.code}</b><span className="grow" /><button className="link-btn" onClick={() => setStep('choose')}>Pick sections</button></div>
                    </div>
                  )
                }
                const g = c.groups[p[0]] ?? c.groups[0]
                const lk = lockOf(c.code)
                const anyLock = lk.some(Boolean)
                const lockBtn = (i: 0 | 1 | 2, what: string) => (
                  <button type="button" className={`icon-tog${lk[i] ? ' on' : ''}`} onClick={() => togglePart(c.code, i)}
                    aria-pressed={lk[i]} aria-label={`${lk[i] ? 'Unpin' : 'Pin'} ${c.code} ${what}`} title={lk[i] ? 'Pinned: click to free it' : 'Pin this section'}>
                    <LockIcon on={lk[i]} />
                  </button>
                )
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
                      <span className="lvl">{shortLevel(c.level)}</span>
                      <span className="grow ar-name" dir="rtl">{c.name}</span>
                      <button type="button" className={`icon-tog${anyLock ? ' on' : ''}`} onClick={() => toggleCourse(c.code)}
                        aria-pressed={anyLock} aria-label={`${anyLock ? 'Unpin' : 'Pin'} all of ${c.code}`} title={anyLock ? 'Unpin this course' : 'Pin the whole course'}>
                        <LockIcon on={anyLock} />
                      </button>
                      <button type="button" className="icon-tog" onClick={() => hide(c.code)} aria-label={`Hide ${c.code} for now`} title="Hide for now">
                        <EyeIcon off />
                      </button>
                    </div>
                    <div className="sched-row lockable">
                      <span>Lecture</span>
                      <select className="input" value={p[0]} disabled={lk[0]} aria-label={`${c.code} lecture`} onChange={(e) => change(c, 0, +e.target.value)}>
                        {c.groups.map((gg, i) => opt(gg.lecture, i))}
                      </select>
                      {lockBtn(0, 'lecture')}
                    </div>
                    {g.tutorials.length > 0 && (
                      <div className="sched-row lockable">
                        <span>Tutorial</span>
                        <select className="input" value={p[1]} disabled={lk[1]} aria-label={`${c.code} tutorial`} onChange={(e) => change(c, 1, +e.target.value)}>
                          {g.tutorials.map(opt)}
                        </select>
                        {lockBtn(1, 'tutorial')}
                      </div>
                    )}
                    {g.labs.length > 0 && (
                      <div className="sched-row lockable">
                        <span>Lab</span>
                        <select className="input" value={p[2]} disabled={lk[2]} aria-label={`${c.code} lab`} onChange={(e) => change(c, 2, +e.target.value)}>
                          {g.labs.map(opt)}
                        </select>
                        {lockBtn(2, 'lab')}
                      </div>
                    )}
                    <Instructors secs={[g.lecture, g.tutorials[p[1]], g.labs[p[2]]]} />
                  </div>
                )
              })}
            </div>
            <Week busy={all} colorOf={colorOf} />
          </div>

          <Exams chosen={active} countdown={false} />
        </>
      )}

      {toast && <div className={`sched-toast${toast.ok ? ' ok' : ''}`} role="status">{toast.text}</div>}
    </main>
  )
}

/** Small week preview used on each schedule option. */
function MiniWeek({ busy, colorOf }: { busy: Busy[]; colorOf: (c: string) => string }) {
  const H = 150
  const span = END - START
  return (
    <div className="mini-week">
      {[1, 2, 3, 4, 5].map((d) => (
        <div key={d} className="mini-col">
          <span className="mini-dh">{DAYS[d]}</span>
          <div className="mini-body" style={{ height: H }}>
            {busy.filter((x) => x.d === d).map((x, i) => (
              <div key={i} className="mini-blk" title={`${x.code} ${fmt(x.s)}–${fmt(x.e)}`}
                style={{ top: ((Math.max(x.s, START) - START) / span) * H, height: Math.max(((Math.min(x.e, END) - Math.max(x.s, START)) / span) * H - 1, 6), background: colorOf(x.code) }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

const EXAM_DAYS = ['', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const START = 8 * 60
const END = 20 * 60
const PH = 46

function Week({ busy, colorOf }: { busy: Busy[]; colorOf: (c: string) => string }) {
  const H = ((END - START) / 60) * PH
  const [tip, setTip] = useState<{ b: Busy; r: DOMRect; sticky: boolean } | null>(null)
  const hideT = useRef<number>(undefined)
  const show = (b: Busy, el: HTMLElement, sticky = false) => {
    window.clearTimeout(hideT.current)
    setTip({ b, r: el.getBoundingClientRect(), sticky })
  }
  const later = () => {
    window.clearTimeout(hideT.current)
    hideT.current = window.setTimeout(() => setTip((t) => (t?.sticky ? t : null)), 160)
  }
  useEffect(() => {
    if (!tip) return
    const close = () => setTip(null)
    const out = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      if (!t.closest('.blk-tip') && !t.closest('.blk')) close()
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    document.addEventListener('pointerdown', out)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('pointerdown', out)
    }
  }, [tip])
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
                <div key={i} className={`blk ${x.kind}${clash ? ' clash' : ''}${tip?.b === x ? ' tipped' : ''}`} style={{ top, height: h, background: colorOf(x.code) }}
                  role="button" tabIndex={0} aria-label={`${x.code} ${KIND[x.kind]} ${x.sec}: details`}
                  onMouseEnter={(e) => { if (!tip?.sticky) show(x, e.currentTarget) }} onMouseLeave={later}
                  onFocus={(e) => show(x, e.currentTarget)} onBlur={later}
                  onClick={(e) => (tip?.b === x && tip.sticky ? setTip(null) : show(x, e.currentTarget, true))}
                  onKeyDown={(e) => { if (e.key === 'Escape') setTip(null) }}>
                  <b>{x.code}</b>
                  <span>{x.kind !== 'lec' ? KIND[x.kind] + ' ' : ''}{x.sec}</span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="week-legend">Lectures are solid; tutorials and labs are striped. A red outline means a clash. Point at a block (or tap it) for the instructor, rating and more.</p>
      {tip && <BlockTip b={tip.b} r={tip.r} color={colorOf(tip.b.code)} onEnter={() => window.clearTimeout(hideT.current)} onLeave={later} onClose={() => setTip(null)} />}
    </div>
  )
}

/** Details of one class block: section, time, instructor with rating and email, final exam. */
function BlockTip({ b, r, color, onEnter, onLeave, onClose }: { b: Busy; r: DOMRect; color: string; onEnter: () => void; onLeave: () => void; onClose: () => void }) {
  const ratings = useRatingSummary()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight, W = window.innerWidth, Hh = window.innerHeight, gap = 8
    let left = r.right + gap
    if (left + w > W - gap) left = r.left - w - gap
    if (left < gap) left = Math.min(Math.max(gap, r.left + r.width / 2 - w / 2), W - w - gap)
    let top = left === r.right + gap || left === r.left - w - gap ? r.top : r.bottom + gap
    if (top + h > Hh - gap) top = left === r.right + gap || left === r.left - w - gap ? Hh - h - gap : r.top - h - gap
    setPos({ left, top: Math.max(gap, top) })
  }, [r, ratings])
  const c = byCode.get(b.code)
  const sec = b.x
  const name = sec?.instructor ?? null
  const email = emailOf(name)
  const ir = name ? ratings?.get(`instructor|${name}`) : undefined
  const cr = ratings?.get(`course|${b.code}`)
  const ie = /^IE\s/.test(b.code)
  const Sc = ({ v }: { v: number }) => (
    <span className={`score100 ${v >= 80 ? 'hi' : v >= 60 ? 'mid' : 'lo'}`} aria-label={`${v} out of 100`}><b>{v}</b><span>/100</span></span>
  )
  const exam = c?.exam
  // In a portal: the page wrapper is animated, which would move a fixed box away from the block.
  return createPortal(
    <div ref={ref} className="blk-tip" role="dialog" aria-label={`${b.code} details`} onMouseEnter={onEnter} onMouseLeave={onLeave}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
      <div className="blk-tip-head" style={{ borderColor: color }}>
        <span className="sw" style={{ background: color }} />
        <b>{b.code}</b>
        <span className="muted small">{KIND[b.kind]} {b.sec}</span>
        <span className="grow" />
        <button className="blk-tip-x" onClick={onClose} aria-label="Close">×</button>
      </div>
      {c && <div className="ar-name" dir="rtl">{c.name}</div>}
      {sec && <div className="small">{describe(sec)} · <span className={sec.open ? 'teal' : 'bad-text'}>{sec.open ? 'open' : 'closed'}</span></div>}
      <div className="blk-tip-inst">
        <span className="label">Instructor</span>
        {name ? <span className="ar-inline" dir="rtl">{name}</span> : <span className="muted">Not set on Edugate</span>}
        {email && <a href={`mailto:${email}`}>{email}</a>}
        {name && (
          ratings === null ? <span className="muted small">Loading rating…</span>
            : ir ? <span className="small blk-tip-score"><Sc v={ir.score} /> {ir.n} rating{ir.n === 1 ? '' : 's'}</span>
              : <span className="muted small">No ratings yet</span>
        )}
      </div>
      {cr && <div className="small blk-tip-score">Course rating: <Sc v={cr.score} /> {cr.n} rating{cr.n === 1 ? '' : 's'}</div>}
      {exam && <div className="small">Final exam: {exam.date.split('-').reverse().map(Number).join('/')} · {EXAM_DAYS[exam.day] ?? ''} · {examTime(exam.time)}</div>}
      {ie && name && <Link className="small" to={`/ratings?kind=instructor&q=${encodeURIComponent(name)}`}>See ratings and comments →</Link>}
    </div>,
    document.body,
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
    piecesOf(c, picks[c.code]).flatMap((p) => slotsOf(p.sec).map((z) => ({ ...z, code: c.code, ci, kind: p.kind, sec: p.sec.section, x: p.sec }))),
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
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div className="sched-title">
        <div className="grow">
          <h1 className="h1">My schedule</h1>
          <p className="muted small sched-sub">{term} · saved {new Date(savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
        </div>
        <button className="btn btn-outline" onClick={onEdit}>Edit schedule</button>
      </div>
      <SectionsNote />
      <PickAlerts chosen={chosen} picks={picks} savedAt={savedAt} />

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
                <span className="lvl">{shortLevel(c.level)}</span>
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

/** Where the sections come from and when they were last refreshed. */
function SectionsNote() {
  const { updatedAt } = useSections()
  return (
    <p className="sched-note small">
      Sections are updated from Edugate by the admins (open/closed, times, instructors).{' '}
      <b>Last update: {updatedAt ? fmtWhen(updatedAt) : '2 Dec'}</b>
      {Date.now() >= SECTIONS_UNTIL ? ' · updates stopped for this term' : ''}
    </p>
  )
}

/** Warn when a section in the saved schedule closed, left Edugate, or changed time/instructor since saving. */
function PickAlerts({ chosen, picks, savedAt }: { chosen: SchedCourse[]; picks: Record<string, Pick>; savedAt: string }) {
  const mine = chosen.flatMap((c) => piecesOf(c, picks[c.code]).map((p) => ({ c, ...p })))
  const ids = mine.map((p) => p.sec.section)
  const key = ids.join(',')
  const [changed, setChanged] = useState<{ section: string; kind: string; old: string | null; new: string | null }[]>([])
  useEffect(() => {
    if (!supabase || !ids.length) return
    let live = true
    void supabase
      .from('section_changes')
      .select('section, kind, old, new, at')
      .in('section', ids)
      .in('kind', ['time', 'instructor'])
      .gt('at', savedAt)
      .order('at')
      .then(({ data }) => {
        if (live && data) setChanged(data as typeof changed)
      })
    return () => {
      live = false
    }
  }, [key, savedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const lines: string[] = []
  for (const p of mine) {
    const name = `${p.c.code} ${KIND[p.kind].toLowerCase()} ${p.sec.section}`
    if (p.sec.gone) lines.push(`${name} is no longer listed on Edugate.`)
    else if (!p.sec.open) lines.push(`${name} is now closed (full) on Edugate.`)
  }
  const last = new Map(changed.map((x) => [x.section + x.kind, x]))
  for (const x of last.values()) {
    const p = mine.find((q) => q.sec.section === x.section)
    if (!p) continue
    const name = `${p.c.code} ${KIND[p.kind].toLowerCase()} ${p.sec.section}`
    lines.push(x.kind === 'time' ? `${name} changed time: now ${x.new}.` : `${name} has a new instructor: ${x.new ?? 'not set'}.`)
  }
  if (!lines.length) return null
  return (
    <div className="sched-alert" role="status">
      <b>Changes in your sections since you saved</b>
      <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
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
