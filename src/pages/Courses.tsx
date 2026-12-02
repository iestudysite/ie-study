import { Link } from 'react-router-dom'
import { courses } from '../content'
import { countedQuestions, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { BackIcon } from '../components/Icons'

const TINTS = [
  { tint: '#E6F4F3', ink: '#0B6E6E' },
  { tint: '#EEF2FF', ink: '#4338CA' },
  { tint: '#FFF7ED', ink: '#B45309' },
  { tint: '#FDF2F8', ink: '#BE185D' },
]

export default function Courses() {
  return (
    <main className="page">
      <Link to="/" className="back-link dark"><BackIcon size={18} />Home</Link>
      <h1 className="h1">My courses</h1>
      <div className="stack cards-grid">
        {courses.map((c, i) => (
          <CourseRow key={c.id} course={c} colors={TINTS[i % TINTS.length]} />
        ))}
        {courses.length === 0 && <p className="muted">No courses yet.</p>}
      </div>
    </main>
  )
}

function CourseRow({ course, colors }: { course: Course; colors: { tint: string; ink: string } }) {
  const p = useProgress(course.id)
  const qs = countedQuestions(course)
  const s = statsFor(qs, p)
  const lectures = course.lectures.filter((l) => l.group !== 'extra').length
  return (
    <Link to={`/c/${course.id}`} className="card row-link">
      <span className="course-badge" style={{ background: colors.tint, color: colors.ink }}>
        {course.code.replace(/\s+/g, '')}
      </span>
      <span className="grow">
        <span className="row-title">{course.title}</span>
        <span className="row-meta">{lectures} lectures · {qs.length} questions</span>
        <span className="bar"><span style={{ width: `${pct(s.answered, s.total)}%`, background: colors.ink }} /></span>
      </span>
    </Link>
  )
}
