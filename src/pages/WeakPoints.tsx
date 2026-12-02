import { Link, useParams } from 'react-router-dom'
import { getCourse, splitShort } from '../content'
import { pct, useProgress } from '../progress'
import { topicStats } from '../study'
import { BackIcon, ChevronIcon } from '../components/Icons'
import { NotFound } from '../App'

/** Accuracy per topic (T/F + MCQ), weakest first. Topics not tried yet are listed after. */
export default function WeakPoints() {
  const { courseId = '' } = useParams()
  const course = getCourse(courseId)
  const p = useProgress(courseId)
  if (!course) return <NotFound />

  const stats = topicStats(course, p)
  const tried = stats
    .filter((s) => s.checked > 0)
    .sort((a, b) => a.correct / a.checked - b.correct / b.checked || b.checked - a.checked)
  const untried = stats.filter((s) => s.checked === 0)

  const row = (s: (typeof stats)[number]) => {
    const lec = course.lectureData[s.lectureId]
    const acc = pct(s.correct, s.checked)
    const tone = !s.checked ? '' : acc < 50 ? 'bad' : acc < 75 ? 'mid' : 'ok'
    const qs = new URLSearchParams({ lec: s.lectureId, topic: s.topic })
    return (
      <Link key={`${s.lectureId}|${s.topic}`} to={`/c/${course.id}/set/topic?${qs}`} className="card row-link">
        <span className="grow">
          <span className="row-title">{s.topic}</span>
          <span className="row-meta">
            {splitShort(lec.short).num} {splitShort(lec.short).name} · {s.checked} of {s.total} tried
          </span>
          {s.checked > 0 && <span className={`bar ${tone}`}><span style={{ width: `${acc}%` }} /></span>}
        </span>
        <span className={`acc ${tone}`}>{s.checked ? `${acc}%` : '–'}</span>
        <ChevronIcon />
      </Link>
    )
  }

  return (
    <main className="page">
      <Link to={`/c/${course.id}`} className="back-link dark"><BackIcon size={18} />{course.code}</Link>
      <h1 className="h1">Weak points</h1>
      <p className="muted small">
        Your accuracy on True/False and MCQ by topic, weakest first. Tap a topic to practise it.
      </p>
      {tried.length ? (
        <div className="stack cards-grid">{tried.map(row)}</div>
      ) : (
        <div className="empty">Answer some True/False or MCQ questions and your weak topics show up here.</div>
      )}
      {untried.length > 0 && (
        <>
          <h2 className="h2">Not tried yet</h2>
          <div className="stack cards-grid">{untried.map(row)}</div>
        </>
      )}
    </main>
  )
}
