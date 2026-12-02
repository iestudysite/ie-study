import { Link } from 'react-router-dom'
import { courses, getCourse, splitShort } from '../content'
import { countedQuestions, getProgress, loadLast, useProgressVersion, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { byCode, countdown, examStart, readSaved, SAVED_ID, type Pick } from '../schedule'
import AccountMenu from '../components/AccountMenu'
import LevelPrompt from '../components/LevelPrompt'
import { CalendarIcon, ChevronIcon, LogoIcon, SearchIcon, TasksIcon } from '../components/Icons'
import { CAL_ID, examItems, readTasks, taskItems } from '../calendar'

const TINTS = [
  { tint: '#E6F4F3', ink: '#0B6E6E' },
  { tint: '#EEF2FF', ink: '#4338CA' },
  { tint: '#FFF7ED', ink: '#B45309' },
  { tint: '#FDF2F8', ink: '#BE185D' },
]

export default function Home() {
  const last = loadLast()
  const lastCourse = last ? getCourse(last.course) : undefined
  const lastLecture = lastCourse?.lectureData[last!.lecture]

  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const scheduleMeta = saved ? nextExamText(saved.picks) : "Build a clash-free timetable from this term's sections"
  const tasks = readTasks(useProgress(CAL_ID) as Record<string, unknown>)
  const now = Date.now()
  const nextItem = [...examItems(), ...taskItems(tasks)]
    .filter((x) => x.at > now && !x.task?.done)
    .sort((a, b) => a.at - b.at)[0]

  return (
    <main className="page home">
      <header className="brand">
        <span className="brand-mark"><LogoIcon /></span>
        <span className="brand-name grow">IE Study</span>
        <AccountMenu />
      </header>

      <LevelPrompt />

      <Link to="/search" className="search-link">
        <SearchIcon />
        <span>Search questions and answers</span>
      </Link>

      <Link to="/schedule" className="card row-link">
        <span className="course-badge" style={{ background: '#EEF2FF', color: '#4338CA' }}><CalendarIcon /></span>
        <span className="grow">
          <span className="row-title">{saved ? 'My schedule' : 'Schedule builder'}</span>
          <span className="row-meta">{scheduleMeta}</span>
        </span>
        <ChevronIcon />
      </Link>

      <Link to="/calendar" className="card row-link">
        <span className="course-badge" style={{ background: '#F3E8FF', color: '#6B21A8' }}><TasksIcon /></span>
        <span className="grow">
          <span className="row-title">Calendar</span>
          <span className="row-meta">
            {nextItem ? `Next: ${nextItem.title} in ${countdown(nextItem.at - now)}` : 'Your exams plus your own assignments and quizzes'}
          </span>
        </span>
        <ChevronIcon />
      </Link>

      {lastCourse && lastLecture && (
        <ContinueCard course={lastCourse} lectureId={lastLecture.id} />
      )}

      <OverallStats />

      <h2 className="h2">My courses</h2>
      <div className="stack cards-grid">
        {courses.map((c, i) => (
          <CourseRow key={c.id} course={c} colors={TINTS[i % TINTS.length]} />
        ))}
        {courses.length === 0 && <p className="muted">No courses yet.</p>}
      </div>
    </main>
  )
}

function ContinueCard({ course, lectureId }: { course: Course; lectureId: string }) {
  const p = useProgress(course.id)
  const lec = course.lectureData[lectureId]
  const s = statsFor(lec.questions, p)
  const { num, name } = splitShort(lec.short)
  return (
    <Link to={`/c/${course.id}/${lec.id}`} className="continue">
      <span className="continue-label">CONTINUE</span>
      <span className="continue-title">
        {course.code} · {num ? `${num.replace('L', 'Lec ')} ` : ''}{name}
      </span>
      <span className="continue-bar">
        <span className="bar dark"><span style={{ width: `${pct(s.answered, s.total)}%` }} /></span>
        <span className="continue-count">{s.answered} / {s.total}</span>
      </span>
    </Link>
  )
}

function OverallStats() {
  useProgressVersion()
  let answered = 0, checked = 0, correct = 0, wrong = 0
  for (const c of courses) {
    const s = statsFor(countedQuestions(c), getProgress(c.id))
    answered += s.answered
    checked += s.checked
    correct += s.correct
    wrong += s.wrong
  }
  return (
    <div className="stats">
      <div className="stat"><b>{answered}</b><span>answered</span></div>
      <div className="stat"><b className="teal">{checked ? `${pct(correct, checked)}%` : '–'}</b><span>accuracy</span></div>
      <div className="stat"><b className="amber">{wrong}</b><span>to review</span></div>
    </div>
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

function nextExamText(picks: Record<string, Pick>): string {
  const now = Date.now()
  const next = Object.keys(picks)
    .map((c) => byCode.get(c)!)
    .map((c) => ({ code: c.code, at: c.exam ? examStart(c.exam) : null }))
    .filter((x): x is { code: string; at: number } => x.at !== null && x.at > now)
    .sort((a, b) => a.at - b.at)[0]
  return next ? `Next final: ${next.code} in ${countdown(next.at - now)}` : 'Your saved timetable and final exams'
}
