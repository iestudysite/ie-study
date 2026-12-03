import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { courses, getCourse, splitShort } from '../content'
import { loadLast, pct, statsFor, useProgress } from '../progress'
import type { Course } from '../types'
import { byCode, COLORS, DAYS, examTime, fmt, piecesOf, readSaved, SAVED_ID, slotsOf, type Pick } from '../schedule'
import AccountMenu from '../components/AccountMenu'
import LevelPrompt from '../components/LevelPrompt'
import { GearIcon, LogoIcon, SearchIcon } from '../components/Icons'
import { CalendarTileIcon, CoursesTileIcon, GpaTileIcon, NewsIcon, PlanTileIcon, RatingsTileIcon, ScheduleTileIcon, GroupsTileIcon, ChallengeTileIcon, BellIcon, DriveTileIcon, DashTileIcon } from '../components/TileIcons'
import { ExamArt, HeroArt } from '../components/Art'
import { useAuth } from '../auth'
import { useLatest } from '../announce'
import { readDone, doneHours, PLAN_ID, PLAN_TOTAL } from '../plan'
import { GPA_ID, readGpa, termGpa, fmtGpa } from '../gpa'
import { CAL_ID, examItems, fmtTime, KINDS, readTasks, taskItems, type CalItem } from '../calendar'
import { useCountUp } from '../countUp'
import { studyWeek, TERM, TOTAL_WEEKS } from '../term'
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
    {
      to: '/drive', tone: 'sky', icon: <DriveTileIcon />, title: 'Drive',
      meta: 'IE shared files · coming soon',
    },
    ...(profile?.role === 'admin'
      ? [{ to: '/admin/stats', tone: 'navy' as const, icon: <DashTileIcon />, title: 'Dashboard', meta: 'Visits, time, quizzes (admin)' }]
      : []),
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
            <Hero picks={saved?.picks} now={now} />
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

function Hero({ picks, now }: { picks: Record<string, Pick> | undefined; now: number }) {
  const { profile } = useAuth()
  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0]

  return (
    <section className="hero" tabIndex={0}>
      <div className="hero-text">
        <span className="hero-kicker">{greeting()}{first ? ',' : ''}</span>
        <h1 className="hero-name">{first || 'IE student'}</h1>
        <HeroWeek picks={picks} now={now} />
        <WeekBadge now={now} />
      </div>
      <HeroArt />
    </section>
  )
}

const DATE = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' })

/** Week of the term, or YET TO START before classes begin. */
function WeekBadge({ now }: { now: number }) {
  const w = studyWeek(now)
  const nWeek = useCountUp(w.state === 'week' ? w.week : 0)
  let big: ReactNode, sub: string
  if (w.state === 'before') {
    big = 'YET TO START'
    sub = `Classes begin ${DATE(TERM.start)} · in ${w.days} day${w.days === 1 ? '' : 's'}`
  } else if (w.state === 'week') {
    big = <>Week {nWeek}<small> / {TOTAL_WEEKS}</small></>
    sub = `${TOTAL_WEEKS - w.week} teaching week${TOTAL_WEEKS - w.week === 1 ? '' : 's'} left before the finals`
  } else if (w.state === 'break') {
    big = 'ON BREAK'
    sub = `${w.name} · classes resume ${DATE(w.back)}`
  } else if (w.state === 'finals') {
    big = 'FINALS'
    sub = 'Final exams period. Good luck!'
  } else {
    big = 'TERM OVER'
    sub = 'See you next term'
  }
  return (
    <div className="week-badge">
      <span className="week-label">Study week</span>
      <b className="week-big">{big}</b>
      <span className="week-sub">{sub}</span>
      {w.state === 'week' && <span className="hero-bar"><span style={{ width: `${(w.week / TOTAL_WEEKS) * 100}%` }} /></span>}
    </div>
  )
}

interface Block { code: string; kind: 'lec' | 'tut' | 'lab'; d: number; s: number; e: number; color: string }

/** Next class from the saved timetable: day/time from now (or from the first day of term). */
function nextClass(blocks: Block[], now: number): { b: Block; at: number } | null {
  if (!blocks.length) return null
  const from = Math.max(now, TERM.start)
  // Riyadh wall clock
  const r = new Date(from + 3 * 3600000)
  const dayStart = from - (r.getUTCHours() * 60 + r.getUTCMinutes()) * 60000 - r.getUTCSeconds() * 1000
  const mins = r.getUTCHours() * 60 + r.getUTCMinutes()
  for (let i = 0; i < 8; i++) {
    const d = ((r.getUTCDay() + i) % 7) + 1 // 1 = Sunday
    const at0 = dayStart + i * 86400000
    if (TERM.breaks.some((x) => at0 >= x.from && at0 < x.to)) continue
    const todays = blocks.filter((b) => b.d === d && (i > 0 || b.s > mins)).sort((a, b) => a.s - b.s)
    if (todays.length) return { b: todays[0], at: at0 + todays[0].s * 60000 }
  }
  return null
}

/** The saved timetable as a small week grid, with the next lecture spelled out. */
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
  const next = nextClass(blocks, now)
  const START = Math.min(8 * 60, ...blocks.map((b) => b.s))
  const END = Math.max(16 * 60, ...blocks.map((b) => b.e))
  const span = END - START
  const kindLabel = { lec: 'Lecture', tut: 'Tutorial', lab: 'Lab' }
  const inDays = next ? Math.floor((next.at - now) / 86400000) : 0
  const when = next
    ? inDays >= 7 || now < TERM.start
      ? `${DATE(next.at)}, ${fmt(next.b.s)}`
      : `${new Date(next.at).toDateString() === date.toDateString() ? 'Today' : DAYS[next.b.d]} ${fmt(next.b.s)}`
    : ''

  return (
    <Link to="/schedule" className="hero-week" aria-label="My schedule">
      <span className="hero-today">
        {next ? <>Next {kindLabel[next.b.kind].toLowerCase()}: <b>{next.b.code}</b> · {when}</> : 'No classes with set times'}
      </span>
      <span className="hw-grid">
        {[1, 2, 3, 4, 5].map((d) => (
          <span key={d} className={`hw-col${d === today ? ' today' : ''}${next && d === next.b.d ? ' next' : ''}`}>
            <span className="hw-dh">{DAYS[d]}</span>
            <span className="hw-body">
              {blocks.filter((b) => b.d === d).map((b, i) => (
                <span key={i} className={`hw-blk${next && b === next.b ? ' is-next' : ''}`} title={`${b.code} ${kindLabel[b.kind]} ${fmt(b.s)}–${fmt(b.e)}`}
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
