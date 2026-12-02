import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useProgress } from '../progress'
import { byCode, readSaved, SAVED_ID } from '../schedule'
import {
  GPA_ID,
  GRADES,
  cumulative,
  fmtGpa,
  readGpa,
  saveGpa,
  standing,
  termGpa,
  type GpaCourse,
  type GpaData,
  type Grade,
} from '../gpa'
import { deleteRows } from '../sync'
import { BackIcon, TrashIcon } from '../components/Icons'
import ConfirmButton from '../components/Confirm'

const newId = () => Math.random().toString(36).slice(2, 9)

export default function Gpa() {
  const data = readGpa(useProgress(GPA_ID) as Record<string, unknown>)
  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const [msg, setMsg] = useState('')

  const set = (d: Partial<GpaData>) => saveGpa({ ...data, ...d })
  const setCourse = (id: string, c: Partial<GpaCourse>) =>
    set({ courses: data.courses.map((x) => (x.id === id ? { ...x, ...c } : x)) })
  const addCourse = () => set({ courses: [...data.courses, { id: newId(), name: '', hours: 3, grade: '' }] })
  const removeCourse = (id: string) => set({ courses: data.courses.filter((x) => x.id !== id) })

  const scheduleCodes = saved ? Object.keys(saved.picks).filter((c) => !data.courses.some((x) => x.name === c)) : []
  const fillFromSchedule = () =>
    set({
      courses: [
        ...data.courses,
        ...scheduleCodes.map((code) => ({ id: newId(), name: code, hours: byCode.get(code)?.hours ?? 3, grade: '' as const })),
      ],
    })

  const term = termGpa(data.courses)
  const prevGpa = parseFloat(data.prevGpa)
  const prevHours = parseFloat(data.prevHours)
  const prevBad = data.prevGpa !== '' && !(prevGpa >= 1 && prevGpa <= 5)
  const cum = cumulative(prevGpa, prevHours, term)
  const hasPrev = prevHours > 0 && prevGpa >= 1 && prevGpa <= 5

  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <div>
        <h1 className="h1">GPA calculator</h1>
        <p className="muted small sched-sub">Out of 5, the KSU way. Add your courses and the grade you expect.</p>
      </div>

      <div className="gpa-result card">
        <div>
          <span className="gpa-label">This term</span>
          <b className="gpa-num">{term.gpa === null ? '–' : fmtGpa(term.gpa)}</b>
          <span className="muted small">{term.hours} hours</span>
        </div>
        <div>
          <span className="gpa-label">Cumulative</span>
          <b className="gpa-num">{cum === null ? '–' : fmtGpa(cum)}</b>
          <span className="muted small">{cum === null ? 'add a grade' : standing(cum)}</span>
        </div>
      </div>

      <section className="stack">
        <div className="cal-sec-head">
          <h2 className="h2 grow">This term's courses</h2>
          {scheduleCodes.length > 0 && <button className="chip" onClick={fillFromSchedule}>Add my schedule's courses</button>}
        </div>
        {data.courses.length === 0 && <div className="empty">No courses yet. Tap “Add course”.</div>}
        {data.courses.map((c) => (
          <div key={c.id} className="card gpa-row">
            <input
              className="input"
              value={c.name}
              placeholder="Course, e.g. IE 251"
              maxLength={40}
              aria-label="Course name"
              onChange={(e) => setCourse(c.id, { name: e.target.value })}
            />
            <select
              className="input gpa-hours"
              value={c.hours}
              aria-label="Credit hours"
              onChange={(e) => setCourse(c.id, { hours: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6, 8].map((h) => <option key={h} value={h}>{h} h</option>)}
            </select>
            <select
              className="input gpa-grade"
              value={c.grade}
              aria-label="Grade"
              onChange={(e) => setCourse(c.id, { grade: e.target.value as Grade | '' })}
            >
              <option value="">Grade</option>
              {GRADES.map((g) => <option key={g.g} value={g.g}>{g.g} ({g.range})</option>)}
            </select>
            <button className="cal-del" onClick={() => removeCourse(c.id)} aria-label={`Remove ${c.name || 'course'}`}><TrashIcon /></button>
          </div>
        ))}
        <button className="btn btn-outline" onClick={addCourse} disabled={data.courses.length >= 20}>+ Add course</button>
      </section>

      <section className="card form">
        <h2 className="h2" style={{ margin: 0 }}>Before this term <span className="muted small">(optional)</span></h2>
        <p className="muted small" style={{ margin: 0 }}>Fill these in to see your new cumulative GPA. You find them in Edugate.</p>
        <div className="cal-form-row">
          <div className="grow">
            <label className="label" htmlFor="pg">Cumulative GPA</label>
            <input id="pg" className="input" inputMode="decimal" placeholder="e.g. 4.25" value={data.prevGpa}
              onChange={(e) => set({ prevGpa: e.target.value.replace(/[^\d.]/g, '') })} />
          </div>
          <div className="grow">
            <label className="label" htmlFor="ph">Hours passed</label>
            <input id="ph" className="input" inputMode="numeric" placeholder="e.g. 70" value={data.prevHours}
              onChange={(e) => set({ prevHours: e.target.value.replace(/\D/g, '') })} />
          </div>
        </div>
        {prevBad && <p className="form-error">The GPA must be between 1 and 5.</p>}
        {!hasPrev && !prevBad && data.prevGpa !== '' && <p className="muted small" style={{ margin: 0 }}>Add your hours too.</p>}
      </section>

      <FinalNeeded />

      <section className="stack">
        <h2 className="h2">Grades table</h2>
        <div className="card table-wrap">
          <table className="sched-table">
            <thead><tr><th>Grade</th><th>Mark</th><th>Points</th></tr></thead>
            <tbody>
              {GRADES.map((g) => <tr key={g.g}><td><b>{g.g}</b></td><td>{g.range}</td><td>{g.p.toFixed(2)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      {msg && <p className="form-ok">{msg}</p>}
      <ConfirmButton
        label={<><TrashIcon />&nbsp;Delete my GPA data</>}
        question="Delete your courses, grades and previous GPA from this page? This cannot be undone."
        onConfirm={async () => {
          const err = await deleteRows([GPA_ID])
          setMsg(err ?? 'Your GPA data was deleted.')
        }}
      />
    </main>
  )
}

/** "What do I need in the final?" Nothing here is saved. */
function FinalNeeded() {
  const [have, setHave] = useState('')
  const [outOf, setOutOf] = useState('60')
  const [target, setTarget] = useState<Grade>('A')
  const got = parseFloat(have)
  const before = parseFloat(outOf)
  const finalMax = 100 - before
  const min = GRADES.find((g) => g.g === target)!.min
  const ok = have !== '' && got >= 0 && before > 0 && before < 100 && got <= before
  const need = min - got

  let result = ''
  if (ok) {
    if (need <= 0) result = `You already have ${target}. Any mark in the final keeps it (if nothing else is deducted).`
    else if (need > finalMax) result = `${target} is out of reach: you would need ${need} of ${finalMax}. Try a lower grade.`
    else result = `You need ${need} of ${finalMax} in the final (${Math.round((need / finalMax) * 100)}%) to get ${target}.`
  }

  return (
    <section className="card form">
      <h2 className="h2" style={{ margin: 0 }}>What do I need in the final?</h2>
      <div className="cal-form-row">
        <div className="grow">
          <label className="label" htmlFor="fh">My marks so far</label>
          <input id="fh" className="input" inputMode="decimal" placeholder="e.g. 48" value={have}
            onChange={(e) => setHave(e.target.value.replace(/[^\d.]/g, ''))} />
        </div>
        <div className="grow">
          <label className="label" htmlFor="fo">Out of</label>
          <input id="fo" className="input" inputMode="numeric" value={outOf}
            onChange={(e) => setOutOf(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>
      <label className="label" htmlFor="ft">Grade I want</label>
      <select id="ft" className="input" value={target} onChange={(e) => setTarget(e.target.value as Grade)}>
        {GRADES.filter((g) => g.g !== 'F').map((g) => <option key={g.g} value={g.g}>{g.g} ({g.range})</option>)}
      </select>
      {have !== '' && !ok && <p className="form-error">Marks so far must be between 0 and “out of”, and “out of” below 100.</p>}
      {result && <p className={need > finalMax ? 'form-error' : 'form-ok'}>{result}</p>}
    </section>
  )
}
