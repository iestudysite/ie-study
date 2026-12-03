import { useEffect, useState } from 'react'
import { motionOn } from '../motion'

const KEY = 'ie-study:bot-intro'
const LINES = [
  'هلا! أنا مساعد IE Study',
  'أقولك مواعيد اختباراتك النهائية',
  'وأدوّر لك أسئلة أي محاضرة',
  'وأجاوب عن المتطلبات والدكاترة',
  'تلقاني هنا تحت يمين، اضغطني بأي وقت',
]
/** Length of the whole intro, must match the bot-tour animation in styles.css. */
export const INTRO_MS = 23000
/** The opening close-up of the robot's head; speech bubbles start after it. */
const CLOSEUP_MS = 4400

/** Should the intro play? Once per browser session, unless animations are off in Settings. */
export function introWanted(): boolean {
  try {
    if (sessionStorage.getItem(KEY)) return false
  } catch {
    return false
  }
  return motionOn()
}

export function markIntroSeen() {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}

/**
 * Motion intro: the robot's head starts in a big close-up, pulls back into the page, tours the screen with speech bubbles, then shrinks into the
 * bottom-right help button. Only the robot and the skip button take clicks; the page stays usable.
 */
export default function BotIntro({ onDone, onOpen }: { onDone: () => void; onOpen: () => void }) {
  const [line, setLine] = useState(-1)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    markIntroSeen()
    const step = (INTRO_MS - CLOSEUP_MS - 4000) / LINES.length
    let t: number | undefined
    const first = window.setTimeout(() => {
      setLine(0)
      t = window.setInterval(() => setLine((l) => (l < 0 ? l : Math.min(LINES.length - 1, l + 1))), step)
    }, CLOSEUP_MS)
    const end = window.setTimeout(onDone, INTRO_MS)
    // hide the bubble before the robot shrinks into the button
    const quiet = window.setTimeout(() => {
      window.clearInterval(t)
      setLine(-1)
    }, INTRO_MS - 3600)
    return () => {
      window.clearTimeout(first)
      window.clearTimeout(quiet)
      window.clearInterval(t)
      window.clearTimeout(end)
    }
  }, [onDone])

  function skip() {
    setLeaving(true)
    window.setTimeout(onDone, 350)
  }

  return (
    <div className={`bot-intro${leaving ? ' leaving' : ''}`} dir="rtl" lang="ar">
      <div className="bot-tour">
        <button type="button" className="bot-hero" onClick={onOpen} aria-label="افتح المساعد">
          {line >= 0 && <span key={line} className="bot-say" aria-live="polite">{LINES[line]}</span>}
          <RobotArt />
        </button>
      </div>
      <button type="button" className="bot-skip" onClick={skip}>تخطي</button>
    </div>
  )
}

function RobotArt() {
  return (
    <svg className="robot" viewBox="0 0 120 140" aria-hidden="true">
      <ellipse className="robot-shadow" cx="60" cy="134" rx="28" ry="5" />
      {/* jet flame */}
      <path className="robot-flame" d="M50 112 Q60 136 70 112 Z" />
      {/* antenna */}
      <path d="M60 22V8" stroke="#13254b" strokeWidth="4" strokeLinecap="round" />
      <circle className="robot-bulb" cx="60" cy="7" r="6" />
      {/* arms */}
      <g className="robot-arm left">
        <path d="M24 74 Q10 70 8 56" stroke="#13254b" strokeWidth="7" strokeLinecap="round" fill="none" />
        <circle cx="8" cy="53" r="6" fill="#e2b65a" />
      </g>
      <g className="robot-arm right">
        <path d="M96 74 Q108 82 108 94" stroke="#13254b" strokeWidth="7" strokeLinecap="round" fill="none" />
        <circle cx="108" cy="97" r="6" fill="#e2b65a" />
      </g>
      {/* body */}
      <rect x="30" y="72" width="60" height="42" rx="14" fill="#1f3d70" />
      <rect x="44" y="82" width="32" height="18" rx="5" fill="#13254b" />
      <path className="robot-pulse" d="M47 91h7l3-6 4 12 3-6h9" fill="none" stroke="#e2b65a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {/* head */}
      <rect x="18" y="20" width="84" height="58" rx="20" fill="#13254b" />
      <rect x="18" y="20" width="84" height="58" rx="20" fill="url(#robot-shine)" />
      <rect x="27" y="30" width="66" height="38" rx="14" fill="#0a1429" />
      <g className="robot-eyes">
        <ellipse cx="46" cy="48" rx="7" ry="8" fill="#f3dca6" />
        <ellipse cx="74" cy="48" rx="7" ry="8" fill="#f3dca6" />
      </g>
      <path d="M50 60 Q60 66 70 60" stroke="#e2b65a" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="14" cy="49" r="5" fill="#e2b65a" />
      <circle cx="106" cy="49" r="5" fill="#e2b65a" />
      <defs>
        <linearGradient id="robot-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".18" />
          <stop offset=".5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  )
}
