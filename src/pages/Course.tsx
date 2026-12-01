import { Link, useParams, useSearchParams } from 'react-router-dom'
import { EXTRA_GROUP, getCourse, splitShort } from '../content'
import { countedQuestions, pct, statsFor, useProgress } from '../progress'
import type { Course, LectureRef } from '../types'
import { BackIcon, ChevronIcon } from '../components/Icons'
import { NotFound } from '../App'

export default function CoursePage() {
  const { courseId } = useParams()
  const course = getCourse(courseId)
  const [params, setParams] = useSearchParams()
  const p = useProgress(courseId ?? '')
  if (!course) return <NotFound />

  const examGroups = course.groups.filter((g) => g.id !== EXTRA_GROUP)
  const extra = course.groups.find((g) => g.id === EXTRA_GROUP)
  const current = examGroups.find((g) => g.id === params.get('g')) ?? examGroups[0]
  const counted = countedQuestions(course)
  const s = statsFor(counted, p)
  const finals = counted.filter((q) => q.final).length

  return (
    <main className="page flush">
      <header className="course-head">
        <Link to="/" className="back-link"><BackIcon size={18} />My courses</Link>
        <div className="course-code">{course.code}</div>
        <h1 className="course-title">{course.title}</h1>
        <div className="pills">
          <span>{counted.length} questions</span>
          <span>{finals} from finals</span>
          <span>{pct(s.answered, s.total)}% done</span>
        </div>
      </header>

      <div className="pad">
        <div className="seg" role="tablist" aria-label="Exam">
          {examGroups.map((g) => (
            <button
              key={g.id}
              role="tab"
              aria-selected={g.id === current?.id}
              className={g.id === current?.id ? 'on' : ''}
              onClick={() => setParams({ g: g.id }, { replace: true })}
            >
              {g.name}
            </button>
          ))}
        </div>

        <div className="stack">
          {course.lectures
            .filter((l) => l.group === current?.id)
            .map((l) => <LectureRow key={l.id} course={course} lecture={l} />)}
        </div>

        {extra && course.lectures.some((l) => l.group === EXTRA_GROUP) && (
          <section className="extra">
            <h2 className="h2">{extra.name}</h2>
            {extra.note && <p className="note">{extra.note}</p>}
            <div className="stack">
              {course.lectures
                .filter((l) => l.group === EXTRA_GROUP)
                .map((l) => <LectureRow key={l.id} course={course} lecture={l} />)}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

function LectureRow({ course, lecture }: { course: Course; lecture: LectureRef }) {
  const p = useProgress(course.id)
  const qs = course.lectureData[lecture.id].questions
  const s = statsFor(qs, p)
  const finals = qs.filter((q) => q.final).length
  const { num, name } = splitShort(lecture.short)
  const done = pct(s.answered, s.total)
  return (
    <Link to={`/c/${course.id}/${lecture.id}`} className="card row-link">
      {num && <span className="lec-num">{num}</span>}
      <span className="grow">
        <span className="row-title">{name}</span>
        <span className="row-meta">
          {qs.length} questions{finals ? ` · ${finals} from finals` : ''}
        </span>
      </span>
      <span className={done ? 'lec-pct' : 'lec-pct zero'}>{done}%</span>
      <ChevronIcon />
    </Link>
  )
}
