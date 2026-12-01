import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getCourse, splitShort, TYPE_LABELS, TYPE_ORDER } from '../content'
import { isAnswered, isCorrect, loadArabic, saveArabic, saveLast, setEntry, statsFor, pct, useProgress } from '../progress'
import QuestionCard from '../components/QuestionCard'
import { BackIcon } from '../components/Icons'
import { NotFound } from '../App'

export default function LecturePage() {
  const { courseId = '', lectureId = '' } = useParams()
  const course = getCourse(courseId)
  const lec = course?.lectureData[lectureId]
  const p = useProgress(courseId)
  const [params, setParams] = useSearchParams()
  const [arabic, setArabic] = useState(loadArabic)
  const notesRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (lec) saveLast({ course: courseId, lecture: lec.id })
  }, [courseId, lec])

  if (!course || !lec) return <NotFound />

  const hasFinals = lec.questions.some((q) => q.final)
  const finalOnly = hasFinals && params.get('f') === '1'
  const pool = lec.questions.filter((q) => !finalOnly || q.final)
  const types = TYPE_ORDER.filter((t) => lec.questions.some((q) => q.type === t))
  const type = types.find((t) => t === params.get('t')) ?? types[0]
  const list = pool.filter((q) => q.type === type)
  const idx = Math.min(Math.max(Number(params.get('q') ?? 1) - 1 || 0, 0), Math.max(list.length - 1, 0))
  const q = list[idx]
  const s = statsFor(lec.questions, p)
  const { num } = splitShort(lec.short)

  const go = (next: { t?: string; q?: number; f?: boolean }) => {
    const t = next.t ?? type
    const f = next.f ?? finalOnly
    const sp: Record<string, string> = { t, q: String(next.q ?? 1) }
    if (f) sp.f = '1'
    setParams(sp, { replace: true })
  }

  const toggleArabic = () => {
    setArabic(!arabic)
    saveArabic(!arabic)
  }

  const seeNotes = () => {
    const el = notesRef.current
    if (!el) return
    el.open = true
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <main className="page flush">
      <header className="lec-head">
        <div className="lec-bar">
          <Link to={`/c/${course.id}?g=${lec.group}`} className="icon-btn" aria-label={`Back to ${course.code}`}>
            <BackIcon size={22} />
          </Link>
          <div className="grow">
            <div className="lec-crumb">{course.code}{num ? ` · ${num.replace('L', 'Lecture ')}` : ''}</div>
            <h1 className="lec-title">{lec.title.replace(/^Lectures? [\d–-]+:\s*/, '')}</h1>
          </div>
          <button type="button" className={arabic ? 'ar-toggle on' : 'ar-toggle'} aria-pressed={arabic} onClick={toggleArabic} lang="ar">
            عربي
          </button>
        </div>
        <div className="chips" role="tablist" aria-label="Question type">
          {types.map((t) => {
            const n = pool.filter((x) => x.type === t).length
            return (
              <button key={t} role="tab" aria-selected={t === type} className={t === type ? 'chip on' : 'chip'} onClick={() => go({ t })}>
                {TYPE_LABELS[t]} {n}
              </button>
            )
          })}
          {hasFinals && (
            <button className={finalOnly ? 'chip final on' : 'chip final'} aria-pressed={finalOnly} onClick={() => go({ f: !finalOnly })}>
              Final only
            </button>
          )}
        </div>
      </header>

      <div className="pad">
        <div className="lec-progress">
          <span>{s.answered} of {s.total} done in this lecture</span>
          <span className="bar"><span style={{ width: `${pct(s.answered, s.total)}%` }} /></span>
        </div>

        {q ? (
          <>
            <nav className="jump" aria-label="Questions">
              {list.map((x, i) => {
                const e = p[x.id]
                const ok = isCorrect(x, e)
                const cls = ok === true ? 'ok' : ok === false ? 'bad' : isAnswered(x, e) ? 'done' : ''
                return (
                  <button key={x.id} className={`${cls}${i === idx ? ' cur' : ''}`} aria-current={i === idx} onClick={() => go({ q: i + 1 })}>
                    {i + 1}
                  </button>
                )
              })}
            </nav>
            <div className="muted small">Question {idx + 1} of {list.length}</div>
            <QuestionCard
              key={q.id}
              q={q}
              entry={p[q.id]}
              arabic={arabic}
              onAnswer={(a) => setEntry(courseId, q.id, { a })}
              onDone={(d) => setEntry(courseId, q.id, d ? { d: 1 } : null)}
              onReset={() => setEntry(courseId, q.id, null)}
              onSeeNotes={lec.notes_ar_html ? seeNotes : undefined}
            />
            <div className="row-btns">
              <button className="btn btn-outline grow" disabled={idx === 0} onClick={() => go({ q: idx })}>Previous</button>
              <button className="btn btn-primary grow" disabled={idx >= list.length - 1} onClick={() => go({ q: idx + 2 })}>Next</button>
            </div>
          </>
        ) : (
          <p className="muted">No questions here.</p>
        )}

        {lec.notes_ar_html && (
          <details className="notes" id="notes" ref={notesRef}>
            <summary>Lecture notes <span lang="ar">(ملاحظات)</span></summary>
            <div className="arabic content" dir="rtl" lang="ar" dangerouslySetInnerHTML={{ __html: lec.notes_ar_html }} />
          </details>
        )}
        <p className="muted small center">Your progress is saved on this device.</p>
      </div>
    </main>
  )
}
