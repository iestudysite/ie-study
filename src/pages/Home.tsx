import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { courses, getCourse, splitShort } from '../content'
import { countedQuestions, getProgress, loadLast, useProgressVersion, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { byCode, COLORS, DAYS, examTime, fmt, piecesOf, readSaved, SAVED_ID, slotsOf, type Pick } from '../schedule'
import AccountMenu from '../components/AccountMenu'
import LevelPrompt from '../components/LevelPrompt'
import { GearIcon, LogoIcon, SearchIcon } from '../components/Icons'
import { CalendarTileIcon, CoursesTileIcon, GpaTileIcon, NewsIcon, PlanTileIcon, RatingsTileIcon, ScheduleTileIcon, GroupsTileIcon, ChallengeTileIcon, BellIcon } from '../components/TileIcons'
import { ExamArt, HeroArt } from '../components/Art'
import { useAuth } from '../auth'
import { useLatest } from '../announce'
import { readDone, doneHours, PLAN_ID, PLAN_TOTAL } from '../plan'
import { GPA_ID, readGpa, termGpa, fmtGpa } from '../gpa'
import { CAL_ID, examItems, fmtTime, KINDS, readTasks, taskItems, type CalItem } from '../calendar'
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
  const upcoming = [...examItems(), ...taskItems(tasks)]
    .filter((x) => x.at > now && !x.task?.done)
    .sort((a, b) => a.at - b.at)
    .slice(0, 3)
  const nextItem = upcoming[0]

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
          <span className="brand-name">IE Study</span>
          <HeaderSearch />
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
            <Hero planHours={planHours} picks={saved?.picks} now={now} />
            <ComingUp items={upcoming} hasSchedule={!!saved} now={now} />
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

function Hero({ planHours, picks, now }: { planHours: number; picks: Record<string, Pick> | undefined; now: number }) {
  const { profile } = useAuth()
  useProgressVersion()
  let answered = 0, correct = 0, checked = 0
  for (const c of courses) {
    const s = statsFor(countedQuestions(c), getProgress(c.id))
    answered += s.answered
    correct += s.correct
    checked += s.checked
  }
  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0]
  const nAnswered = useCountUp(answered)
  const nAcc = useCountUp(pct(correct, checked))
  const nHours = useCountUp(planHours)

  return (
    <section className="hero" tabIndex={0}>
      <div className="hero-text">
        <span className="hero-kicker">{greeting()}{first ? ',' : ''}</span>
        <h1 className="hero-name">{first || 'IE student'}</h1>
        <HeroWeek picks={picks} now={now} />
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

interface Block { code: string; kind: 'lec' | 'tut' | 'lab'; d: number; s: number; e: number; color: string }

/** The saved timetable as a small week grid, with today's classes spelled out. */
function HeroWeek({ picks, now }: { picks: Record<string, Pick> | undefined; now: number }) {
  if (!picks || !Object.keys(picks).length) {
    return (
      <Link to="/schedule" className="hero-week-empty">
        No timetable yet. Build your schedule and your week shows here →
      </Link>
    )
  }
  const blocks: Block[] = []
  Object.keys(picks).forEach((code, i) => {
    const c = byCode.get(code)
    if (!c) return
    for (const p of piecesOf(c, picks[code]))
      for (const sl of slotsOf(p.sec)) blocks.push({ code, kind: p.kind, ...sl, color: COLORS[i % COLORS.length] })
  })
  const date = new Date(now)
  const today = date.getDay() + 1 // 1 = Sunday … 5 = Thursday
  const mins = date.getHours() * 60 + date.getMinutes()
  const todays = blocks.filter((b) => b.d === today && b.e > mins).sort((a, b) => a.s - b.s)
  const START = Math.min(8 * 60, ...blocks.map((b) => b.s))
  const END = Math.max(16 * 60, ...blocks.map((b) => b.e))
  const span = END - START
  const kindLabel = { lec: '', tut: ' tut', lab: ' lab' }

  return (
    <Link to="/schedule" className="hero-week" aria-label="My schedule">
      <span className="hero-today">
        {today >= 1 && today <= 5
          ? todays.length
            ? <>Today: {todays.map((b) => `${b.code}${kindLabel[b.kind]} ${fmt(b.s)}`).join(' · ')}</>
            : 'No more classes today'
          : 'Weekend, no classes today'}
      </span>
      <span className="hw-grid">
        {[1, 2, 3, 4, 5].map((d) => (
          <span key={d} className={`hw-col${d === today ? ' today' : ''}`}>
            <span className="hw-dh">{DAYS[d]}</span>
            <span className="hw-body">
              {blocks.filter((b) => b.d === d).map((b, i) => (
                <span key={i} className="hw-blk" title={`${b.code}${kindLabel[b.kind]} ${fmt(b.s)}–${fmt(b.e)}`}
                  style={{ top: `${((b.s - START) / span) * 100}%`, height: `${((b.e - b.s) / span) * 100}%`, background: b.color }}>
                  <span>{b.code.replace(/\s+/g, ' ')}</span>
                </span>
              ))}
              {d === today && mins > START && mins < END && <span className="hw-now" style={{ top: `${((mins - START) / span) * 100}%` }} />}
            </span>
          </span>
        ))}
      </span>
    </Link>
  )
}

// ---------- coming up: nearest three exams, assignments, quizzes, tasks ----------

function short(ms: number): string {
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function ComingUp({ items, hasSchedule, now }: { items: CalItem[]; hasSchedule: boolean; now: number }) {
  if (!items.length) {
    return (
      <Link to={hasSchedule ? '/calendar' : '/schedule'} className="card next-exam empty-next">
        <ExamArt />
        <span className="grow">
          <span className="next-label">Coming up</span>
          <span className="next-title">Nothing due</span>
          <span className="row-meta">{hasSchedule ? 'Add assignments and quizzes in your calendar and the nearest three show here.' : 'Save your schedule and add tasks; the nearest three exams and deadlines show here.'}</span>
        </span>
      </Link>
    )
  }
  const first = items[0]
  const ms = first.at - now
  return (
    <Link to="/calendar" className="card next-exam">
      <span className="next-head">
        <ExamArt />
        <span className="grow">
          <span className="next-label">Coming up</span>
          <span className="next-title" dir="auto">{first.title}</span>
          <span className="row-meta">{whenText(first)}</span>
        </span>
      </span>
      <span className="count">
        <span><b>{Math.floor(ms / 86400000)}</b>days</span>
        <span><b>{Math.floor((ms % 86400000) / 3600000)}</b>hours</span>
        <span><b>{Math.floor((ms % 3600000) / 60000)}</b>min</span>
      </span>
      {items.length > 1 && (
        <span className="up-list">
          {items.slice(1).map((x) => (
            <span key={x.key} className={`up-row k-${x.kind}`}>
              <span className="up-kind">{kindName(x.kind)}</span>
              <span className="up-title" dir="auto">{x.title}</span>
              <span className="up-when">{short(x.at - now)}</span>
            </span>
          ))}
        </span>
      )}
    </Link>
  )
}

const kindName = (k: CalItem['kind']) => (k === 'exam' ? 'Exam' : KINDS.find((x) => x.id === k)?.label ?? 'Task')

function whenText(x: CalItem): string {
  const day = new Date(x.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const time = !x.time ? '' : x.kind === 'exam' ? `, ${examTime(x.time)}` : `, ${fmtTime(x.time)}`
  return `${kindName(x.kind)}${x.course && !x.title.includes(x.course) ? ` · ${x.course}` : ''} · ${day}${time}`
}

// ---------- header search ----------

function HeaderSearch() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  return (
    <form className="head-search" role="search" onSubmit={(e) => { e.preventDefault(); nav(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search') }}>
      <SearchIcon />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions and answers" aria-label="Search questions and answers" />
    </form>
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
