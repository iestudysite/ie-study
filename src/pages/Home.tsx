import { Link } from 'react-router-dom'
import { courses, getCourse, splitShort } from '../content'
import { countedQuestions, getProgress, loadLast, useProgressVersion, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { byCode, countdown, examStart, readSaved, SAVED_ID, type Pick } from '../schedule'
import AccountMenu from '../components/AccountMenu'
import LevelPrompt from '../components/LevelPrompt'
import { BookIcon, CalcIcon, CalendarIcon, ChevronIcon, GearIcon, LogoIcon, MapIcon, MegaphoneIcon, SearchIcon, StarIcon, TasksIcon } from '../components/Icons'
import { useAuth } from '../auth'
import { useLatest } from '../announce'
import { readDone, doneHours, PLAN_ID, PLAN_TOTAL } from '../plan'
import { GPA_ID, readGpa, termGpa, fmtGpa } from '../gpa'
import { CAL_ID, examItems, readTasks, taskItems } from '../calendar'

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

  const planHours = doneHours(readDone(useProgress(PLAN_ID) as Record<string, unknown>))
  const gpa = termGpa(readGpa(useProgress(GPA_ID) as Record<string, unknown>).courses).gpa
  const gpaMeta = gpa === null ? 'Term and cumulative GPA, and what you need in the final' : `Expected this term: ${fmtGpa(gpa)} / 5`

  return (
    <main className="page home">
      <header className="brand">
        <span className="brand-mark"><LogoIcon /></span>
        <span className="brand-name grow">IE Study</span>
        <AccountMenu />
        <Link to="/settings" className="gear" aria-label="Settings"><GearIcon /></Link>
      </header>

      <LevelPrompt />

      <NewsTile />

      <Link to="/search" className="search-link">
        <SearchIcon />
        <span>Search questions and answers</span>
      </Link>

      {lastCourse && lastLecture && (
        <ContinueCard course={lastCourse} lectureId={lastLecture.id} />
      )}

      <CoursesTile />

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

      <h2 className="h2">Tools</h2>
      <div className="stack cards-grid">
        <Link to="/gpa" className="card row-link">
          <span className="course-badge" style={{ background: '#ECFDF5', color: '#047857' }}><CalcIcon /></span>
          <span className="grow">
            <span className="row-title">GPA calculator</span>
            <span className="row-meta">{gpaMeta}</span>
          </span>
          <ChevronIcon />
        </Link>
        <Link to="/plan" className="card row-link">
          <span className="course-badge" style={{ background: '#FFF7ED', color: '#B45309' }}><MapIcon /></span>
          <span className="grow">
            <span className="row-title">Study plan</span>
            <span className="row-meta">{planHours ? `${planHours} of ${PLAN_TOTAL} hours done` : 'Tick what you passed, see what is left'}</span>
          </span>
          <ChevronIcon />
        </Link>
        <Link to="/ratings" className="card row-link">
          <span className="course-badge" style={{ background: '#FEF9C3', color: '#A16207' }}><StarIcon /></span>
          <span className="grow">
            <span className="row-title">Rate instructors and courses</span>
            <span className="row-meta">Anonymous ratings from students</span>
          </span>
          <ChevronIcon />
        </Link>
      </div>
    </main>
  )
}

function NewsTile() {
  const { profile } = useAuth()
  const { latest, fresh } = useLatest(profile?.id)
  const canPost = profile?.role === 'admin' || profile?.role === 'rep'
  return (
    <Link to="/news" className="card row-link">
      <span className="course-badge" style={{ background: '#FDF2F8', color: '#BE185D' }}><MegaphoneIcon /></span>
      <span className="grow">
        <span className="row-title">Announcements{fresh > 0 && <span className="home-badge">{fresh} new</span>}</span>
        <span className="row-meta" dir="auto">{latest ? latest.title : canPost ? 'Post news for your level' : 'News from your level rep'}</span>
      </span>
      <ChevronIcon />
    </Link>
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

function CoursesTile() {
  useProgressVersion()
  let answered = 0, total = 0
  for (const c of courses) {
    const s = statsFor(countedQuestions(c), getProgress(c.id))
    answered += s.answered
    total += s.total
  }
  return (
    <Link to="/courses" className="card row-link">
      <span className="course-badge" style={{ background: '#E6F4F3', color: '#0B6E6E' }}><BookIcon /></span>
      <span className="grow">
        <span className="row-title">My courses</span>
        <span className="row-meta">{courses.length} course{courses.length === 1 ? '' : 's'} · {pct(answered, total)}% of questions answered</span>
      </span>
      <ChevronIcon />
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
