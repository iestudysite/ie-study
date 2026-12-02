import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getCourse, splitShort, TYPE_LABELS } from '../content'
import { getProgress, isAnswered, isCorrect, loadArabic, saveArabic, setEntry, useProgress } from '../progress'
import { buildSet, SET_TITLES, type SetKind } from '../study'
import QuestionCard from '../components/QuestionCard'
import SyncNote from '../components/SyncNote'
import { BackIcon } from '../components/Icons'
import { NotFound } from '../App'

const KINDS: SetKind[] = ['mistakes', 'finals', 'repeated', 'topic']

/** One question at a time over a list: mistakes, finals, repeated, or one topic. */
export default function QuestionSet() {
  const { courseId = '', kind = '' } = useParams()
  const course = getCourse(courseId)
  const p = useProgress(courseId)
  const [params, setParams] = useSearchParams()
  const [arabic, setArabic] = useState(loadArabic)
  const lecture = params.get('lec') ?? undefined
  const topic = params.get('topic') ?? undefined
  const setKind = KINDS.find((k) => k === kind)

  // The list is fixed when the page opens, so answering a mistake again does not move it away.
  const [ids] = useState(() =>
    course && setKind ? buildSet(course, setKind, getProgress(courseId), { lecture, topic }) : [],
  )

  if (!course || !setKind) return <NotFound />

  const idx = Math.min(Math.max(Number(params.get('q') ?? 1) - 1 || 0, 0), Math.max(ids.length - 1, 0))
  const item = ids[idx]
  const go = (n: number) => {
    const sp = new URLSearchParams(params)
    sp.set('q', String(n))
    setParams(sp, { replace: true })
  }
  const toggleArabic = () => {
    setArabic(!arabic)
    saveArabic(!arabic)
  }
  const title = setKind === 'topic' && topic ? topic : SET_TITLES[setKind]
  const lec = item ? course.lectureData[item.lectureId] : undefined
  const back = setKind === 'topic' ? `/c/${course.id}/weak` : `/c/${course.id}`

  return (
    <main className="page flush reading">
      <header className="lec-head">
        <div className="lec-bar">
          <Link to={back} className="icon-btn" aria-label="Back"><BackIcon size={22} /></Link>
          <div className="grow">
            <div className="lec-crumb">{course.code}{setKind === 'topic' && lecture ? ` · ${splitShort(course.lectureData[lecture]?.short ?? '').num.replace('L', 'Lecture ')}` : ''}</div>
            <h1 className="lec-title">{title}</h1>
          </div>
          <button type="button" className={arabic ? 'ar-toggle on' : 'ar-toggle'} aria-pressed={arabic} onClick={toggleArabic} lang="ar">
            عربي
          </button>
        </div>
      </header>

      <div className="pad">
        {item && lec ? (
          <>
            <nav className="jump" aria-label="Questions">
              {ids.map((x, i) => {
                const e = p[x.q.id]
                const ok = isCorrect(x.q, e)
                const cls = ok === true ? 'ok' : ok === false ? 'bad' : isAnswered(x.q, e) ? 'done' : ''
                return (
                  <button key={x.q.id} className={`${cls}${i === idx ? ' cur' : ''}`} aria-current={i === idx} onClick={() => go(i + 1)}>
                    {i + 1}
                  </button>
                )
              })}
            </nav>
            <div className="muted small">
              Question {idx + 1} of {ids.length} · {TYPE_LABELS[item.q.type]} ·{' '}
              <Link to={`/c/${course.id}/${lec.id}`}>{splitShort(lec.short).num || lec.short} {splitShort(lec.short).name}</Link>
            </div>
            <QuestionCard
              key={item.q.id}
              q={item.q}
              entry={p[item.q.id]}
              arabic={arabic}
              onAnswer={(a) => setEntry(courseId, item.q.id, { a })}
              onDone={(d) => setEntry(courseId, item.q.id, d ? { d: 1 } : null)}
              onReset={() => setEntry(courseId, item.q.id, null)}
            />
            <div className="row-btns">
              <button className="btn btn-outline grow" disabled={idx === 0} onClick={() => go(idx)}>Previous</button>
              <button className="btn btn-primary grow" disabled={idx >= ids.length - 1} onClick={() => go(idx + 2)}>Next</button>
            </div>
          </>
        ) : (
          <div className="empty">
            {setKind === 'mistakes'
              ? 'No mistakes to review. Questions you answer wrong show up here.'
              : 'No questions in this list.'}
          </div>
        )}
        <SyncNote />
      </div>
    </main>
  )
}
