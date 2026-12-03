import { useEffect, useRef, useState } from 'react'
import { trackExam } from '../analytics'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { EXTRA_GROUP, getCourse, splitShort } from '../content'
import { loadArabic, pct, setEntry } from '../progress'
import { examPool, pickExam, type ExamScope, type Item } from '../study'
import type { Course } from '../types'
import QuestionCard, { Html } from '../components/QuestionCard'
import { BackIcon } from '../components/Icons'
import { NotFound } from '../App'

const COUNTS = [10, 20, 40, 0] // 0 = all
const SECONDS = [0, 45, 60] // per question; 0 = no timer

interface Run {
  items: Item[]
  answers: (number | undefined)[]
  seconds: number // total time allowed, 0 = none
  startedAt: number
  finishedAt?: number
}

export default function Exam() {
  const { courseId = '' } = useParams()
  const course = getCourse(courseId)
  const [run, setRun] = useState<Run | null>(null)
  if (!course) return <NotFound />
  if (!run) return <Setup course={course} onStart={setRun} />
  if (!run.finishedAt) return <Running course={course} run={run} setRun={setRun} />
  return <Results course={course} run={run} onAgain={() => setRun(null)} />
}

// ---------- setup ----------

function Setup({ course, onStart }: { course: Course; onStart: (r: Run) => void }) {
  const [params] = useSearchParams()
  const groups = course.groups.filter((g) => g.id !== EXTRA_GROUP)
  const lectures = course.lectures.filter((l) => l.group !== EXTRA_GROUP)
  // scope value: "all", "g:<group>" or "l:<lecture>"
  const [scope, setScope] = useState(() => {
    const g = params.get('g')
    const l = params.get('lec')
    if (l && lectures.some((x) => x.id === l)) return `l:${l}`
    if (g && groups.some((x) => x.id === g)) return `g:${g}`
    return 'all'
  })
  const [finalsOnly, setFinalsOnly] = useState(false)
  const [count, setCount] = useState(20)
  const [perQ, setPerQ] = useState(60)

  const sc: ExamScope = {
    finalsOnly,
    group: scope.startsWith('g:') ? scope.slice(2) : undefined,
    lecture: scope.startsWith('l:') ? scope.slice(2) : undefined,
  }
  const pool = examPool(course, sc)
  const n = count ? Math.min(count, pool.length) : pool.length
  const tf = pool.filter((x) => x.q.type === 'tf').length

  const start = () => {
    const items = pickExam(pool, n)
    trackExam(course.id)
    onStart({ items, answers: items.map(() => undefined), seconds: perQ * items.length, startedAt: Date.now() })
  }

  return (
    <main className="page reading">
      <Link to={`/c/${course.id}`} className="back-link dark"><BackIcon size={18} />{course.code}</Link>
      <h1 className="h1">Exam mode</h1>
      <p className="muted small">
        Random True/False first, then MCQ. Answers are shown at the end. “Not in the slides” is never included.
      </p>

      <section className="card form">
        <label className="label" htmlFor="scope">What to cover</label>
        <select id="scope" className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Whole course</option>
          <optgroup label="Exam">
            {groups.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name}</option>)}
          </optgroup>
          <optgroup label="Lecture">
            {lectures.map((l) => <option key={l.id} value={`l:${l.id}`}>{l.short}</option>)}
          </optgroup>
        </select>

        <label className="check">
          <input type="checkbox" checked={finalsOnly} onChange={(e) => setFinalsOnly(e.target.checked)} />
          <span>Finals only <span className="muted">(questions that came in a final)</span></span>
        </label>

        <span className="label">Number of questions</span>
        <div className="seg small">
          {COUNTS.map((c) => (
            <button key={c} type="button" className={count === c ? 'on' : ''} aria-pressed={count === c} onClick={() => setCount(c)}>
              {c || 'All'}
            </button>
          ))}
        </div>

        <span className="label">Timer</span>
        <div className="seg small">
          {SECONDS.map((s) => (
            <button key={s} type="button" className={perQ === s ? 'on' : ''} aria-pressed={perQ === s} onClick={() => setPerQ(s)}>
              {s ? `${s} s / question` : 'Off'}
            </button>
          ))}
        </div>
      </section>

      <p className="muted small center">
        {pool.length
          ? <>{n} questions from {pool.length} ({tf} T/F, {pool.length - tf} MCQ){perQ ? ` · ${fmt(perQ * n)} total` : ''}</>
          : 'No True/False or MCQ questions in this choice.'}
      </p>
      <button className="btn btn-primary" disabled={!n} onClick={start}>Start exam</button>
    </main>
  )
}

// ---------- running ----------

function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Running({ course, run, setRun }: { course: Course; run: Run; setRun: (r: Run) => void }) {
  const [idx, setIdx] = useState(0)
  const [now, setNow] = useState(Date.now())
  const runRef = useRef(run)
  runRef.current = run

  const finish = () => setRun({ ...runRef.current, finishedAt: Date.now() })

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [])

  const elapsed = (now - run.startedAt) / 1000
  const left = run.seconds ? run.seconds - elapsed : 0
  useEffect(() => {
    if (run.seconds && left <= 0) finish()
  })

  // warn before leaving the page in the middle of an exam
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [])

  const item = run.items[idx]
  const picked = run.answers[idx]
  const answered = run.answers.filter((a) => a !== undefined).length
  const pick = (a: number) => {
    const answers = [...run.answers]
    answers[idx] = a
    setRun({ ...run, answers })
  }
  const lec = course.lectureData[item.lectureId]

  return (
    <main className="page flush reading">
      <header className="lec-head">
        <div className="lec-bar">
          <div className="grow">
            <div className="lec-crumb">{course.code} · Exam</div>
            <h1 className="lec-title">Question {idx + 1} of {run.items.length}</h1>
          </div>
          <span className={`timer${run.seconds && left < 60 ? ' low' : ''}`} role="timer" aria-live="off">
            {run.seconds ? fmt(left) : fmt(elapsed)}
          </span>
        </div>
        <div className="lec-progress">
          <span>{answered} answered</span>
          <span className="bar"><span style={{ width: `${pct(answered, run.items.length)}%` }} /></span>
        </div>
      </header>

      <div className="pad">
        <nav className="jump" aria-label="Questions">
          {run.items.map((x, i) => (
            <button
              key={x.q.id}
              className={`${run.answers[i] !== undefined ? 'done' : ''}${i === idx ? ' cur' : ''}`}
              aria-current={i === idx}
              onClick={() => setIdx(i)}
            >
              {i + 1}
            </button>
          ))}
        </nav>
        <article className="qcard">
          <div className="topic">{item.q.type === 'tf' ? 'True/False' : 'MCQ'} · {splitShort(lec.short).name}</div>
          <Html className="qtext content" html={item.q.question} />
          {item.q.figure_html && <Html className="content" html={item.q.figure_html} />}
          <div className="options">
            {(item.q.options ?? []).map((opt, i) => (
              <button
                key={i}
                type="button"
                className={`option${picked === i ? ' picked' : ''}`}
                aria-pressed={picked === i}
                onClick={() => pick(i)}
              >
                <span className="dot">{item.q.type === 'tf' ? opt[0] : 'ABCDEFGH'[i]}</span>
                <Html as="span" html={opt} />
              </button>
            ))}
          </div>
        </article>
        <div className="row-btns">
          <button className="btn btn-outline grow" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Previous</button>
          {idx < run.items.length - 1 ? (
            <button className="btn btn-primary grow" onClick={() => setIdx(idx + 1)}>Next</button>
          ) : (
            <button className="btn btn-primary grow" onClick={finish}>Finish</button>
          )}
        </div>
        {idx < run.items.length - 1 && (
          <button className="link-btn center" onClick={finish}>
            Finish now{answered < run.items.length ? ` (${run.items.length - answered} unanswered)` : ''}
          </button>
        )}
      </div>
    </main>
  )
}

// ---------- results ----------

function Results({ course, run, onAgain }: { course: Course; run: Run; onAgain: () => void }) {
  const [arabic] = useState(loadArabic)
  const [show, setShow] = useState<'wrong' | 'all'>('wrong')
  const saved = useRef(false)

  // Exam answers count as answers in the course progress (mistakes, weak points).
  useEffect(() => {
    if (saved.current) return
    saved.current = true
    run.items.forEach((it, i) => {
      const a = run.answers[i]
      if (a !== undefined) setEntry(course.id, it.q.id, { a })
    })
  }, [course.id, run])

  const correct = run.items.filter((it, i) => run.answers[i] === it.q.answer).length
  const unanswered = run.answers.filter((a) => a === undefined).length
  const total = run.items.length
  const took = ((run.finishedAt ?? Date.now()) - run.startedAt) / 1000
  const list = run.items
    .map((it, i) => ({ it, a: run.answers[i], n: i + 1 }))
    .filter((x) => show === 'all' || x.a !== x.it.q.answer)

  return (
    <main className="page reading">
      <Link to={`/c/${course.id}`} className="back-link dark"><BackIcon size={18} />{course.code}</Link>
      <div className="score card">
        <span className="score-num">{pct(correct, total)}%</span>
        <span>{correct} of {total} correct{unanswered ? ` · ${unanswered} unanswered` : ''}</span>
        <span className="muted small">Time {fmt(took)}</span>
      </div>
      <div className="row-btns">
        <button className="btn btn-primary grow" onClick={onAgain}>New exam</button>
        <Link className="btn btn-outline grow" to={`/c/${course.id}/set/mistakes`}>Review mistakes</Link>
      </div>

      <div className="seg small">
        <button className={show === 'wrong' ? 'on' : ''} aria-pressed={show === 'wrong'} onClick={() => setShow('wrong')}>
          Wrong ({total - correct})
        </button>
        <button className={show === 'all' ? 'on' : ''} aria-pressed={show === 'all'} onClick={() => setShow('all')}>
          All ({total})
        </button>
      </div>
      {list.length === 0 && <div className="empty">Full marks. Well done.</div>}
      {list.map(({ it, a, n }) => (
        <div key={it.q.id} className="stack">
          <div className="muted small">
            Question {n}{a === undefined ? ' · not answered' : ''}
          </div>
          <QuestionCard q={it.q} entry={a === undefined ? undefined : { a }} arabic={arabic} readOnly />
        </div>
      ))}
    </main>
  )
}
