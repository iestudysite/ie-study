import { useMemo } from 'react'
import { savePlanner } from '../plan'
import {
  HARD,
  MAX_HOURS,
  SUMMER_HOURS,
  nextTerm,
  optsOf,
  planRemaining,
  regularTerms,
  startChoices,
  termEnds,
  termLabel,
  type Mode,
  type PlanOpts,
  type Saved,
} from '../planner'

/** "My path": the remaining courses laid out term by term until graduation. */
export default function GradPlanner({ done, saved }: { done: Set<string>; saved: Saved }) {
  const opts = optsOf(saved)
  const pins = saved.p ?? {}
  const result = useMemo(() => planRemaining(done, opts, pins), [done, JSON.stringify(opts), JSON.stringify(pins)]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = (o: Partial<PlanOpts>, p: Record<string, string> = pins) => savePlanner({ o: { ...opts, ...o }, p })
  const pin = (code: string, key: string) => {
    const next = { ...pins }
    if (key) next[code] = key
    else delete next[code]
    save({}, next)
  }

  // terms a course can be moved to: the planned ones plus two more
  const termKeys = result.terms.map((t) => t.key)
  let extra = termKeys.length ? termKeys[termKeys.length - 1] : opts.start
  for (let i = 0; i < 2; i++) {
    extra = nextTerm(extra, opts.summer)
    termKeys.push(extra)
  }

  const last = result.terms[result.terms.length - 1]
  const regular = regularTerms(result)
  const pinCount = Object.keys(pins).length

  return (
    <div className="stack gp">
      {done.size === 0 && (
        <p className="gp-note no-print">You have not ticked any course yet, so this plan starts from level 1. Tick the courses you passed in the Whole plan tab.</p>
      )}
      <section className="card gp-opts no-print">
        <h2 className="h2">Plan my way to graduation</h2>
        <div className="seg small" role="group" aria-label="Planning mode">
          {(['fast', 'hours', 'courses'] as Mode[]).map((m) => (
            <button key={m} className={opts.mode === m ? 'on' : ''} onClick={() => save({ mode: m })}>
              {m === 'fast' ? 'Fastest' : m === 'hours' ? 'Hours / term' : 'Courses / term'}
            </button>
          ))}
        </div>
        {opts.mode === 'fast' && <p className="muted small">Finishes as early as possible (up to {MAX_HOURS} hours a term), with the hours spread as evenly as it can.</p>}
        {opts.mode === 'hours' && (
          <label className="gp-range">
            <span>At most <b>{opts.hours}</b> credit hours a term</span>
            <input type="range" min={9} max={MAX_HOURS} step={1} value={opts.hours} onChange={(e) => save({ hours: Number(e.target.value) })} style={{ '--p': `${((opts.hours - 9) / (MAX_HOURS - 9)) * 100}%` } as React.CSSProperties} />
          </label>
        )}
        {opts.mode === 'courses' && (
          <label className="gp-range">
            <span>At most <b>{opts.courses}</b> courses a term (and {MAX_HOURS} hours)</span>
            <input type="range" min={2} max={9} step={1} value={opts.courses} onChange={(e) => save({ courses: Number(e.target.value) })} style={{ '--p': `${((opts.courses - 2) / 7) * 100}%` } as React.CSSProperties} />
          </label>
        )}
        <div className="gp-row">
          <label className="gp-check">
            <input type="checkbox" checked={opts.summer} onChange={(e) => save({ summer: e.target.checked })} />
            <span>Use summer terms (MATH and GE only, up to {SUMMER_HOURS} h)</span>
          </label>
          <label className="gp-start">
            <span className="muted small">Start from</span>
            <select className="input" value={opts.start} onChange={(e) => save({ start: e.target.value })}>
              {startChoices().filter((k) => opts.summer || !k.endsWith('-3')).map((k) => <option key={k} value={k}>{termLabel(k)}</option>)}
            </select>
          </label>
        </div>
      </section>

      {last && (
        <section className="card gp-sum">
          <span className="gp-sum-label">EXPECTED GRADUATION</span>
          <b className="gp-sum-term">{last.label}</b>
          <span className="muted small">
            about {termEnds(last.key)} · {regular} regular term{regular === 1 ? '' : 's'}
            {result.terms.length > regular ? ` + ${result.terms.length - regular} summer` : ''}
          </span>
          <span className={`gp-bound ${regular <= result.bound ? 'ok' : ''}`}>
            {regular <= result.bound
              ? 'This is the fastest possible: the prerequisite chain needs this many terms.'
              : `The fastest possible is ${result.bound} regular terms${opts.mode === 'fast' ? ' with pins removed' : ' (choose Fastest)'}.`}
          </span>
        </section>
      )}

      {result.notes.map((n) => <p key={n} className="gp-note">{n}</p>)}

      {result.terms.map((t, i) => (
        <section key={t.key} className={`card gp-term${t.summer ? ' summer' : ''}`}>
          <header className="gp-term-head">
            <span className="gp-num">{i + 1}</span>
            <b className="grow">{t.label}</b>
            <span className="gp-hours">{t.hours} h · {t.courses.length} courses</span>
          </header>
          {t.warnings.map((w) => <p key={w} className="gp-warn">{w}</p>)}
          {t.courses.length === 0 && <p className="muted small">No courses this term (moved by you).</p>}
          <ul className="gp-list">
            {t.courses.map((c) => (
              <li key={c.code}>
                <span className="grow">
                  <b>{c.slot ? c.title : c.code}</b>
                  {HARD.has(c.code) && <span className="gp-hard" title="Many students find this course demanding">demanding</span>}
                  {pins[c.code] && <span className="gp-pin">pinned</span>}
                  <span className="gp-title">{c.slot ? 'Any course of this kind' : c.title}</span>
                </span>
                <span className="muted small">{c.hours} h</span>
                <select className="gp-move no-print" aria-label={`Term for ${c.code}`} value={pins[c.code] ?? ''} onChange={(e) => pin(c.code, e.target.value)}>
                  <option value="">Auto</option>
                  {termKeys.map((k) => <option key={k} value={k}>{termLabel(k)}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {result.unplaced.length > 0 && (
        <div className="gp-warn">
          Could not place: {result.unplaced.map((u) => `${u.code} (${u.why})`).join(', ')}. Check your ticks.
        </div>
      )}

      <div className="row-btns no-print">
        <button className="btn btn-primary grow" onClick={() => window.print()}>Print / save as PDF</button>
        {pinCount > 0 && <button className="btn btn-outline" onClick={() => save({}, {})}>Clear {pinCount} pin{pinCount === 1 ? '' : 's'}</button>}
      </div>
      <p className="muted small">
        Rules used: prerequisites in an earlier term, co-requisites earlier or in the same term, IE 496 after 129 hours and
        all of levels 1–7, IE 999 after 110 hours, at most {MAX_HOURS} hours a term. Assumed: IE electives after {90} hours;
        summer terms hold MATH and GE courses only (no IE course is offered in summer); every course is offered every term. Use "Auto" menus to pin
        a course to a term. Always confirm with your advisor and Edugate.
      </p>
    </div>
  )
}
