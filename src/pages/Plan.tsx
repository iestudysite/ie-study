import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useProgress } from '../progress'
import {
  ALL_PLAN,
  PLAN,
  PLAN_ID,
  PLAN_TOTAL,
  doneHours,
  opens,
  readDone,
  saveDone,
  stateOf,
  type PlanCourse,
} from '../plan'
import { deleteRows } from '../sync'
import { BackIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'
import GradPlanner from '../components/GradPlanner'
import { readSaved } from '../planner'

type View = 'all' | 'open' | 'left' | 'path'

export default function Plan() {
  const row = useProgress(PLAN_ID) as Record<string, unknown>
  const done = useMemo(() => readDone(row), [row])
  const hours = doneHours(done)
  const [view, setView] = useState<View>('all')

  const toggle = (code: string) => {
    const next = new Set(done)
    if (next.has(code)) next.delete(code)
    else next.add(code)
    saveDone(next)
  }
  const markLevel = (codes: string[], on: boolean) => {
    const next = new Set(done)
    codes.forEach((c) => (on ? next.add(c) : next.delete(c)))
    saveDone(next)
  }

  const states = new Map(ALL_PLAN.map((c) => [c.code, stateOf(c, done, hours)]))
  const openNow = ALL_PLAN.filter((c) => states.get(c.code)!.state === 'open')
  const left = ALL_PLAN.filter((c) => !done.has(c.code))
  const pctDone = Math.min(100, Math.round((hours / PLAN_TOTAL) * 100))

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div>
        <h1 className="h1">Study plan</h1>
        <p className="muted small sched-sub">Tick the courses you have passed. You will see what is left and what you can register next.</p>
      </div>

      <div className="stats">
        <div className="stat"><b className="teal">{hours}</b><span>of {PLAN_TOTAL} hours done</span></div>
        <div className="stat"><b>{left.length}</b><span>courses left</span></div>
        <div className="stat"><b className="amber">{openNow.length}</b><span>you can take now</span></div>
      </div>
      <span className="bar" aria-label={`${pctDone}% of the plan done`}><span style={{ width: `${pctDone}%` }} /></span>

      <div className="seg small" role="group" aria-label="Show">
        <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>Whole plan</button>
        <button className={view === 'open' ? 'on' : ''} onClick={() => setView('open')}>Can take now</button>
        <button className={view === 'left' ? 'on' : ''} onClick={() => setView('left')}>Remaining</button>
      </div>
      <button className={`gp-cta no-print${view === 'path' ? ' on' : ''}`} onClick={() => setView(view === 'path' ? 'all' : 'path')}>
        <span className="gp-cta-icon" aria-hidden="true">✦</span>
        <span className="grow">
          <b>Plan my way to graduation</b>
          <span className="small">Remaining courses term by term, fastest order, your limits</span>
        </span>
        <span aria-hidden="true">{view === 'path' ? '×' : '→'}</span>
      </button>

      {view === 'path' && <GradPlanner done={done} saved={readSaved(row)} />}

      {view === 'open' && openNow.length === 0 && <div className="empty">Nothing is open right now. Tick the courses you passed first.</div>}
      {view === 'left' && left.length === 0 && <div className="empty">You finished the whole plan. Congratulations!</div>}

      {view !== 'path' && PLAN.map((lvl) => {
        const shown = lvl.courses.filter((c) =>
          view === 'all' ? true : view === 'open' ? states.get(c.code)!.state === 'open' : !done.has(c.code),
        )
        if (!shown.length) return null
        const codes = lvl.courses.map((c) => c.code)
        const all = codes.every((c) => done.has(c))
        const h = lvl.courses.reduce((n, c) => n + c.hours, 0)
        return (
          <section key={lvl.level} className="stack">
            <div className="cal-sec-head">
              <h2 className="h2 grow">Level {lvl.level} <span className="muted small">· {h} hours</span></h2>
              {view === 'all' && (
                <button className="chip" onClick={() => markLevel(codes, !all)}>{all ? 'Untick level' : 'Tick whole level'}</button>
              )}
            </div>
            <div className="stack cards-grid">
              {shown.map((c) => (
                <PlanRow key={c.code} c={c} st={states.get(c.code)!} onToggle={() => toggle(c.code)} />
              ))}
            </div>
          </section>
        )
      })}

      <p className="muted small">
        Plan: Bachelor of Science in Industrial Engineering, KSU (165 credit hours), from the College of Engineering website.
        Check Edugate before you register.
      </p>
      {done.size > 0 && (
        <ConfirmButton
          label="Clear all my ticks"
          question="Clear every tick in your study plan?"
          yes="Yes, clear"
          onConfirm={async () => void (await deleteRows([PLAN_ID]))}
        />
      )}
    </main>
  )
}

function PlanRow({ c, st, onToggle }: { c: PlanCourse; st: ReturnType<typeof stateOf>; onToggle: () => void }) {
  const unlocks = opens(c.code)
  return (
    <label className={`card plan-row ${st.state}`}>
      <input type="checkbox" checked={st.state === 'done'} onChange={onToggle} aria-label={`Passed ${c.code}`} />
      <span className="grow">
        <span className="pick-top">
          <b>{c.slot ? c.title : c.code}</b>
          <span className="muted small">{c.hours} h</span>
          <span className={`plan-pill ${st.state}`}>
            {st.state === 'done' ? 'Passed' : st.state === 'open' ? 'Can take' : 'Locked'}
          </span>
        </span>
        {!c.slot && <span className="plan-title">{c.title}</span>}
        {c.slot && <span className="plan-title muted">Any course of this kind</span>}
        {st.state === 'locked' && <span className="plan-need">Needs: {st.missing.join(', ')}</span>}
        {st.state !== 'locked' && c.pre && c.pre.length > 0 && <span className="plan-meta">Prerequisite: {c.pre.join(', ')}</span>}
        {c.co && c.co.length > 0 && <span className="plan-meta">With (same term or before): {c.co.join(', ')}</span>}
        {c.note && st.state !== 'locked' && <span className="plan-meta">Requires: {c.note}</span>}
        {unlocks.length > 0 && st.state !== 'done' && <span className="plan-meta">Opens: {unlocks.join(', ')}</span>}
      </span>
    </label>
  )
}
