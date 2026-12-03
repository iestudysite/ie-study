import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { courses, getCourse, splitShort } from '../content'
import { countedQuestions, getProgress, loadLast, useProgressVersion, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { byCode, countdown, examStart, examTime, readSaved, SAVED_ID, type Pick } from '../schedule'
import AccountMenu from '../components/AccountMenu'
import LevelPrompt from '../components/LevelPrompt'
import { GearIcon, LogoIcon, SearchIcon } from '../components/Icons'
import { CalendarTileIcon, CoursesTileIcon, GpaTileIcon, NewsIcon, PlanTileIcon, RatingsTileIcon, ScheduleTileIcon, GroupsTileIcon, ChallengeTileIcon, BellIcon } from '../components/TileIcons'
import { ExamArt, HeroArt } from '../components/Art'
import { useAuth } from '../auth'
import { useLatest } from '../announce'
import { readDone, doneHours, PLAN_ID, PLAN_TOTAL } from '../plan'
import { GPA_ID, readGpa, termGpa, fmtGpa } from '../gpa'
import { CAL_ID, examItems, readTasks, taskItems } from '../calendar'
import { useCountUp } from '../countUp'
import { useGroupInbox } from '../groups'
import { inboxCount, useChallengeStore } from '../challenge'

/** Re-renders every `ms` so countdowns stay current. */
function useNow(ms = 30000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export default function Home() {
  const last = loadLast()
  const lastCourse = last ? getCourse(last.course) : undefined
  const lastLecture = lastCourse?.lectureData[last!.lecture]
  const now = useNow()

  const saved = readSaved(useProgress(SAVED_ID) as Record<string, unknown>)
  const tasks = readTasks(useProgress(CAL_ID) as Record<string, unknown>)
  const nextItem = [...examItems(), ...taskItems(tasks)]
    .filter((x) => x.at > now && !x.task?.done)
    .sort((a, b) => a.at - b.at)[0]

  const planHours = doneHours(readDone(useProgress(PLAN_ID) as Record<string, unknown>))
  const { profile } = useAuth()
  const inbox = useGroupInbox(profile?.id)
  const chStore = useChallengeStore()
  const chInbox = inboxCount(chStore.list, profile?.id ?? '', now)
  const gpa = termGpa(readGpa(useProgress(GPA_ID) as Record<string, unknown>).courses).gpa

  const tiles: TileProps[] = [
    {
      to: '/courses', tone: 'navy', icon: <CoursesTileIcon />, title: 'My courses',
      meta: `${courses.length} course${courses.length === 1 ? '' : 's'} · past exams`,
    },
    {
      to: '/schedule', tone: 'sand', icon: <ScheduleTileIcon />, title: saved ? 'My schedule' : 'Schedule builder',
      meta: saved ? `${Object.keys(saved.picks).length} courses saved` : 'Clash-free timetable',
    },
    {
      to: '/calendar', tone: 'sky', icon: <CalendarTileIcon />, title: 'Calendar',
      meta: nextItem ? `Next: ${nextItem.title}` : 'Exams and your tasks',
    },
    {
      to: '/gpa', tone: 'green', icon: <GpaTileIcon />, title: 'GPA calculator',
      meta: gpa === null ? 'Term and cumulative' : `This term: ${fmtGpa(gpa)} / 5`,
    },
    {
      to: '/plan', tone: 'rose', icon: <PlanTileIcon />, title: 'Study plan',
      meta: planHours ? `${planHours} of ${PLAN_TOTAL} hours` : 'What is left to take',
      progress: planHours ? pct(planHours, PLAN_TOTAL) : undefined,
    },
    {
      to: '/ratings', tone: 'amber', icon: <RatingsTileIcon />, title: 'Ratings',
      meta: 'Instructors and courses',
    },
    {
      to: '/groups', tone: 'violet', icon: <GroupsTileIcon />, title: 'Project groups',
      meta: inbox ? `${inbox} waiting for your answer` : 'Find teammates',
      badge: inbox || undefined,
    },
    {
      to: '/challenge', tone: 'coral', icon: <ChallengeTileIcon />, title: 'Challenge',
      meta: chInbox ? `${chInbox} waiting for you` : '1 v 1 quiz with a classmate',
      badge: chInbox || undefined,
    },
  ]

  return (
    <>
      <NewsTicker />
      <main className="page home">
        <header className="brand">
          <span className="brand-mark"><LogoIcon /></span>
          <span className="brand-name grow">IE Study</span>
          <AccountMenu />
          <Link to="/challenge" className={`gear bell${chInbox ? ' has' : ''}`} aria-label={chInbox ? `Challenges: ${chInbox} waiting` : 'Challenges'}>
            <BellIcon />
            {chInbox > 0 && <span className="bell-badge">{chInbox}</span>}
          </Link>
          <Link to="/settings" className="gear" aria-label="Settings"><GearIcon /></Link>
        </header>

        <LevelPrompt />

        <div className="home-grid">
          <div className="home-main">
            <Hero planHours={planHours} />
            <NextExam picks={saved?.picks} now={now} />
            <Link to="/search" className="search-link">
              <SearchIcon />
              <span>Search questions and answers</span>
            </Link>
            {lastCourse && lastLecture && <ContinueCard course={lastCourse} lectureId={lastLecture.id} />}
          </div>

          <nav className="tiles" aria-label="Sections">
            {tiles.map((t, i) => (
              <Tile key={t.to} {...t} index={i} />
            ))}
          </nav>
        </div>
      </main>
    </>
  )
}

// ---------- announcements ticker ----------

function NewsTicker() {
  const { profile } = useAuth()
  const { rows, fresh } = useLatest(profile?.id)
  const canPost = profile?.role === 'admin' || profile?.role === 'rep'
  const items = rows && rows.length > 0
    ? rows.slice(0, 8).map((r) => r.title)
    : [rows === null ? 'Loading announcements…' : canPost ? 'No announcements yet. Tap to post news for your level.' : 'No announcements yet. News from your level rep shows up here.']
  const moving = rows !== null && rows.length > 0
  const duration = Math.max(18, items.join(' ').length * 0.28)
  const strip = (hidden: boolean) => (
    <span className="ticker-strip" aria-hidden={hidden || undefined}>
      {items.map((t, i) => (
        <span key={i} className="ticker-item" dir="auto">{t}</span>
      ))}
    </span>
  )
  return (
    <Link to="/news" className="ticker" aria-label="Announcements">
      <span className="ticker-label">
        <NewsIcon />
        <span>News</span>
        {fresh > 0 && <span className="ticker-new">{fresh}</span>}
      </span>
      <span className={`ticker-track${moving ? ' moving' : ''}`}>
        <span className="ticker-move" style={{ '--ticker-dur': `${duration}s` } as CSSProperties}>
          {strip(false)}
          {moving && strip(true)}
        </span>
      </span>
    </Link>
  )
}

// ---------- hero: greeting, progress, stats ----------

function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return 'Up late'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

function Hero({ planHours }: { planHours: number }) {
  const { profile } = useAuth()
  useProgressVersion()
  let answered = 0, total = 0, correct = 0, checked = 0
  for (const c of courses) {
    const s = statsFor(countedQuestions(c), getProgress(c.id))
    answered += s.answered
    total += s.total
    correct += s.correct
    checked += s.checked
  }
  const progress = pct(answered, total)
  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0]
  const nAnswered = useCountUp(answered)
  const nPct = useCountUp(progress)
  const nAcc = useCountUp(pct(correct, checked))
  const nHours = useCountUp(planHours)

  return (
    <section className="hero">
      <div className="hero-text">
        <span className="hero-kicker">{greeting()}{first ? ',' : ''}</span>
        <h1 className="hero-name">{first || 'IE student'}</h1>
        <p className="hero-sub">{progress === 0 ? 'Pick a lecture and start answering past-exam questions.' : progress >= 100 ? 'You answered every question. Try an exam run.' : 'Keep going, every question counts.'}</p>
        <div className="hero-progress">
          <div className="hero-progress-top">
            <span>Study progress</span>
            <b>{nPct}%</b>
          </div>
          <span className="hero-bar"><span style={{ width: `${progress}%` }} /></span>
        </div>
        <div className="hero-stats">
          <div><b>{nAnswered}</b><span>answered</span></div>
          <div><b>{checked ? `${nAcc}%` : '–'}</b><span>correct</span></div>
          <div><b>{nHours}</b><span>plan hours</span></div>
        </div>
      </div>
      <HeroArt />
    </section>
  )
}

// ---------- next final exam ----------

function NextExam({ picks, now }: { picks: Record<string, Pick> | undefined; now: number }) {
  const next = picks
    ? Object.keys(picks)
        .map((c) => byCode.get(c))
        .filter((c) => !!c?.exam)
        .map((c) => ({ c: c!, at: examStart(c!.exam!) }))
        .filter((x): x is { c: NonNullable<typeof x.c>; at: number } => x.at !== null && x.at > now)
        .sort((a, b) => a.at - b.at)[0]
    : undefined

  if (!next) {
    return (
      <Link to="/schedule" className="card next-exam empty-next">
        <ExamArt />
        <span className="grow">
          <span className="next-label">Next final exam</span>
          <span className="next-title">{picks ? 'No upcoming finals' : 'Save your schedule'}</span>
          <span className="row-meta">{picks ? 'All finals in your saved schedule are done.' : 'Build your timetable and the countdown to your next final shows here.'}</span>
        </span>
      </Link>
    )
  }
  const ms = next.at - now
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const when = new Date(next.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <Link to="/calendar" className="card next-exam" title={`In ${countdown(ms)}`}>
      <span className="next-head">
        <ExamArt />
        <span className="grow">
          <span className="next-label">Next final exam</span>
          <span className="next-title">{next.c.code}</span>
          <span className="row-meta">{next.c.name} · {when}, {examTime(next.c.exam!.time)}</span>
        </span>
      </span>
      <span className="count">
        <span><b>{d}</b>days</span>
        <span><b>{h}</b>hours</span>
        <span><b>{m}</b>min</span>
      </span>
    </Link>
  )
}

// ---------- tiles ----------

interface TileProps {
  to: string
  tone: 'navy' | 'sand' | 'sky' | 'green' | 'rose' | 'amber' | 'violet' | 'coral'
  icon: ReactNode
  title: string
  meta: string
  progress?: number
  badge?: number
  index?: number
}

function Tile({ to, tone, icon, title, meta, progress, badge, index = 0 }: TileProps) {
  return (
    <Link to={to} className={`tile tone-${tone}`} style={{ '--i': index } as CSSProperties}>
      <span className="tile-icon">{icon}</span>
      {badge !== undefined && <span className="tile-badge">{badge}</span>}
      <span className="tile-text">
        <span className="tile-title">{title}</span>
        <span className="tile-meta" dir="auto">{meta}</span>
      </span>
      {progress !== undefined && <span className="tile-bar"><span style={{ width: `${progress}%` }} /></span>}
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
