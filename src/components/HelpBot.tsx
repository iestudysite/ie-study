import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { answer, GREETING, SUGGESTIONS, type BotReply } from '../bot'
import BotIntro, { introWanted } from './BotIntro'

interface Msg extends BotReply { id: number; from: 'me' | 'bot' }

let nextId = 1

/** Floating help button; opens a chat panel that slides in from the right. Free, runs in the browser. */
export default function HelpBot() {
  const [open, setOpen] = useState(false)
  const [intro, setIntro] = useState(introWanted)
  const [arrived, setArrived] = useState(false)
  const endIntro = useCallback(() => {
    setIntro(false)
    setArrived(true)
  }, [])
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ id: nextId++, from: 'bot', text: GREETING, chips: SUGGESTIONS }])
  const [input, setInput] = useState('')
  const [typing, setTyping] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const { pathname } = useLocation()
  // pages with a bar at the bottom: lift the button above it
  const raised = pathname === '/schedule' || /\/exam$/.test(pathname)

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => inputRef.current?.focus(), 350)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    document.body.classList.add('bot-lock')
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('bot-lock')
    }
  }, [open])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [msgs, typing, open])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function ask(q: string) {
    const text = q.trim().slice(0, 200)
    if (!text || typing) return
    setInput('')
    setMsgs((m) => [...m, { id: nextId++, from: 'me', text }])
    setTyping(true)
    const reply = answer(text)
    timer.current = window.setTimeout(() => {
      setTyping(false)
      setMsgs((m) => [...m, { id: nextId++, from: 'bot', ...reply }])
    }, 450 + Math.min(700, reply.text.length * 2))
  }

  function restart() {
    window.clearTimeout(timer.current)
    setTyping(false)
    setMsgs([{ id: nextId++, from: 'bot', text: GREETING, chips: SUGGESTIONS }])
  }

  const last = msgs[msgs.length - 1]

  return (
    <>
      <button
        type="button"
        className={`bot-fab${raised ? ' raised' : ''}${open || intro ? ' hidden' : ''}${arrived ? ' arrive' : ''}`}
        onClick={() => setOpen(true)}
        aria-label="المساعد"
        aria-expanded={open}
        aria-controls="help-bot"
      >
        <span className="bot-fab-ring" aria-hidden="true" />
        <BotIcon />
        <span className="bot-fab-label">مساعد</span>
      </button>

      {intro && !open && <BotIntro onDone={endIntro} onOpen={() => { endIntro(); setOpen(true) }} />}

      <div className={open ? 'bot-backdrop show' : 'bot-backdrop'} onClick={() => setOpen(false)} aria-hidden="true" />

      <aside
        id="help-bot"
        className={open ? 'bot-panel open' : 'bot-panel'}
        role="dialog"
        aria-modal="true"
        aria-label="مساعد IE Study"
        aria-hidden={!open}
        inert={!open}
        dir="rtl"
        lang="ar"
      >
        <div className="bot-frame" aria-hidden="true" />
        <div className="bot-inner">
          <header className="bot-head">
            <span className="bot-avatar"><BotIcon size={22} /><span className="bot-dot" /></span>
            <span className="grow">
              <b>مساعد IE Study</b>
              <span className="bot-sub">يجاوب على طول · مجاني</span>
            </span>
            <button type="button" className="bot-icon-btn" onClick={restart} aria-label="محادثة جديدة" title="محادثة جديدة">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
            </button>
            <button type="button" className="bot-icon-btn" onClick={() => setOpen(false)} aria-label="إغلاق">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>

          <div className="bot-list" ref={listRef} aria-live="polite">
            {msgs.map((m) => (
              <div key={m.id} className={`bot-msg ${m.from}`}>
                <div className="bot-bubble" dir="auto">{m.text}</div>
                {m.links && (
                  <div className="bot-links">
                    {m.links.map((l) => (
                      <Link key={l.to} to={l.to} className="bot-link" onClick={() => setOpen(false)}>{l.label} ←</Link>
                    ))}
                  </div>
                )}
                {m.chips && m === last && !typing && (
                  <div className="bot-chips">
                    {m.chips.map((c, i) => (
                      <button key={c} type="button" className="bot-chip" style={{ animationDelay: `${i * 60}ms` }} onClick={() => ask(c)}>{c}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {typing && (
              <div className="bot-msg bot">
                <div className="bot-bubble bot-typing" aria-label="يكتب"><span /><span /><span /></div>
              </div>
            )}
          </div>

          <form className="bot-form" onSubmit={(e) => { e.preventDefault(); ask(input) }}>
            <input
              ref={inputRef}
              className="bot-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="اكتب سؤالك… مثل: متى اختبار IE 251؟"
              aria-label="سؤالك"
              maxLength={200}
              dir="auto"
            />
            <button type="submit" className="bot-send" disabled={!input.trim() || typing} aria-label="إرسال">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6" /></svg>
            </button>
          </form>
        </div>
      </aside>
    </>
  )
}

function BotIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="8" width="16" height="11" rx="3" />
      <path d="M12 4v4M9 13h.01M15 13h.01M10 16.5h4" />
      <circle cx="12" cy="3.5" r="1" />
    </svg>
  )
}
