// Head-to-head quiz challenges (table challenges + functions in supabase/upgrade-challenges.sql).
// One shared store for the signed-in student's challenges: loaded once, kept current by Supabase
// Realtime (with a focus / interval refresh as a fallback), read by the home bell, the tile,
// the toasts and the challenge pages.
import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { getCourse } from './content'
import type { Item } from './study'

export interface Challenge {
  id: string
  from_id: string
  from_name: string | null
  to_id: string
  to_name: string | null
  course: string
  scope_label: string
  qids: string[]
  seconds_per_q: number
  message: string
  status: 'pending' | 'accepted' | 'declined'
  created_at: string
  play_by: string
  answered_at: string | null
  from_started_at: string | null
  from_finished_at: string | null
  from_correct: number
  from_answered: number
  to_started_at: string | null
  to_finished_at: string | null
  to_correct: number
  to_answered: number
}

export const CH_COLS =
  'id, from_id, from_name, to_id, to_name, course, scope_label, qids, seconds_per_q, message, status, created_at, play_by, answered_at, from_started_at, from_finished_at, from_correct, from_answered, to_started_at, to_finished_at, to_correct, to_answered'

export const COUNTS = [5, 10, 15, 20]
export const SECONDS = [15, 30, 45, 60]
/** How long the challenge stays open, in hours. */
export const WINDOWS = [
  { h: 0.25, label: 'Now (15 min)' },
  { h: 1, label: '1 hour' },
  { h: 24, label: '1 day' },
  { h: 72, label: '3 days' },
]
export const MAX_MESSAGE = 200

// ---------- one player's side ----------

export interface Side {
  id: string
  name: string
  started: number | null
  finished: number | null
  correct: number
  answered: number
}

export const limitMs = (c: Challenge) => c.seconds_per_q * c.qids.length * 1000
const t = (s: string | null) => (s ? new Date(s).getTime() : null)

export function sides(c: Challenge, uid: string): { me: Side; them: Side; iSent: boolean } {
  const from: Side = { id: c.from_id, name: c.from_name ?? 'Student', started: t(c.from_started_at), finished: t(c.from_finished_at), correct: c.from_correct, answered: c.from_answered }
  const to: Side = { id: c.to_id, name: c.to_name ?? 'Student', started: t(c.to_started_at), finished: t(c.to_finished_at), correct: c.to_correct, answered: c.to_answered }
  const iSent = c.from_id === uid
  return iSent ? { me: from, them: to, iSent } : { me: to, them: from, iSent }
}

/** A run is over when it was finished or its time ran out. */
export const sideDone = (c: Challenge, s: Side, now: number) => s.finished !== null || (s.started !== null && now > s.started + limitMs(c))
const midRun = (c: Challenge, s: Side, now: number) => s.started !== null && !sideDone(c, s, now)
/** Time used, for the speed tiebreak. */
export const sideTime = (c: Challenge, s: Side) => (s.started === null ? null : (s.finished ?? s.started + limitMs(c)) - s.started)

export type Phase =
  | 'invite' // sent to me, waiting for my answer
  | 'sent' // I sent it, they have not answered; I can still play my turn
  | 'declined'
  | 'expired' // nobody accepted in time
  | 'play' // my turn: I can start
  | 'playing' // my run is going on
  | 'waiting' // I am done, the other student can still play
  | 'over' // results are final

export function phase(c: Challenge, uid: string, now: number): Phase {
  const { me, them, iSent } = sides(c, uid)
  const open = now < t(c.play_by)!
  if (c.status === 'declined') return 'declined'
  if (c.status === 'pending' && !open && !midRun(c, me, now)) return me.started !== null ? 'over' : 'expired'
  if (midRun(c, me, now)) return 'playing'
  const meDone = sideDone(c, me, now)
  const themDone = sideDone(c, them, now)
  if (!iSent && c.status === 'pending') return 'invite'
  if (!meDone && me.started === null) {
    if (!open) return 'over'
    return iSent && c.status === 'pending' ? 'sent' : 'play'
  }
  // I am done
  if (themDone || (!open && !midRun(c, them, now))) return 'over'
  if (c.status === 'pending') return open ? 'sent' : 'over'
  return 'waiting'
}

export type Outcome = 'win' | 'lose' | 'draw' | 'none'
/** More correct answers wins; equal scores go to the faster run. A student who never played loses. */
export function outcome(c: Challenge, uid: string): Outcome {
  const { me, them } = sides(c, uid)
  if (me.started === null && them.started === null) return 'none'
  if (them.started === null) return 'win'
  if (me.started === null) return 'lose'
  if (me.correct !== them.correct) return me.correct > them.correct ? 'win' : 'lose'
  const a = sideTime(c, me)!, b = sideTime(c, them)!
  if (Math.abs(a - b) < 1000) return 'draw'
  return a < b ? 'win' : 'lose'
}

// ---------- questions ----------

/** The challenge's questions in order (skips any id no longer in the content). */
export function challengeItems(c: Challenge): Item[] {
  const course = getCourse(c.course)
  if (!course) return []
  const map = new Map<string, Item>()
  for (const l of course.lectures) for (const q of course.lectureData[l.id].questions) map.set(q.id, { q, lectureId: l.id })
  return c.qids.map((id) => map.get(id)).filter((x): x is Item => !!x)
}

// ---------- results seen (per device) ----------

const SEEN_KEY = 'ie-study:challenges-seen'
function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
let seen = readSeen()
export function markSeen(id: string) {
  if (seen.has(id)) return
  seen = new Set(seen).add(id)
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-300)))
  } catch { /* private mode */ }
  emit()
}

// ---------- store ----------

export interface Toast {
  key: number
  text: string
  to: string
  action: string
}

interface State {
  uid: string
  list: Challenge[] | null
  error: string
  toasts: Toast[]
}

let state: State = { uid: '', list: null, error: '', toasts: [] }
const listeners = new Set<() => void>()
function emit() {
  state = { ...state }
  listeners.forEach((l) => l())
}
function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

let toastKey = 0
function pushToast(text: string, to: string, action: string) {
  const key = ++toastKey
  state.toasts = [...state.toasts, { key, text, to, action }].slice(-3)
  emit()
  window.setTimeout(() => dismissToast(key), 9000)
}
export function dismissToast(key: number) {
  if (!state.toasts.some((x) => x.key === key)) return
  state.toasts = state.toasts.filter((x) => x.key !== key)
  emit()
}

/** Shows a toast for changes made by the other student. */
function notify(prev: Challenge | undefined, next: Challenge) {
  const uid = state.uid
  if (location.pathname === `/challenge/${next.id}`) return
  const { me, them, iSent } = sides(next, uid)
  const link = `/challenge/${next.id}`
  if (!prev) {
    if (!iSent) pushToast(`${them.name} challenged you: ${next.course.toUpperCase()}, ${next.qids.length} questions`, link, 'View')
    return
  }
  if (iSent && prev.status === 'pending' && next.status === 'accepted') pushToast(`${them.name} accepted your challenge`, link, me.started ? 'Open' : 'Play')
  if (iSent && prev.status === 'pending' && next.status === 'declined') pushToast(`${them.name} declined your challenge`, link, 'Open')
  const prevThem = sides(prev, uid).them
  if (prevThem.finished === null && them.finished !== null)
    pushToast(`${them.name} finished: ${them.correct}/${next.qids.length}`, link, me.started ? 'See result' : 'Your turn')
}

export async function reloadChallenges() {
  if (!supabase || !state.uid) return
  const { data, error } = await supabase
    .from('challenges')
    .select(CH_COLS)
    .or(`from_id.eq.${state.uid},to_id.eq.${state.uid}`)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) {
    state.error = error.message
  } else {
    const old = new Map((state.list ?? []).map((c) => [c.id, c]))
    const list = (data as Challenge[] | null) ?? []
    // toasts for changes the realtime channel may have missed (only after the first load)
    if (state.list) for (const c of list) notify(old.get(c.id), c)
    state.list = list
    state.error = ''
  }
  emit()
}

/** Replace or add one row (after an RPC). */
export function putChallenge(c: Challenge) {
  const list = state.list ?? []
  state.list = list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [c, ...list]
  emit()
}
export function dropChallenge(id: string) {
  state.list = (state.list ?? []).filter((x) => x.id !== id)
  emit()
}

let channel: RealtimeChannel | null = null
let timer = 0
const onFocus = () => {
  if (document.visibilityState === 'visible') void reloadChallenges()
}

/** Starts the store for a signed-in student (called once from the approved layout). */
export function startChallenges(uid: string) {
  if (!supabase || !uid || state.uid === uid) return
  stopChallenges()
  state = { uid, list: null, error: '', toasts: [] }
  void reloadChallenges()
  const onChange = (payload: { eventType: string; new: unknown; old: unknown }) => {
    if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id
      if (id) dropChallenge(id)
      return
    }
    const next = payload.new as Challenge
    if (!next?.id) return
    const prev = state.list?.find((x) => x.id === next.id)
    if (state.list) notify(prev, next)
    putChallenge(next)
  }
  channel = supabase
    .channel(`challenges-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges', filter: `to_id=eq.${uid}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'challenges', filter: `from_id=eq.${uid}` }, onChange)
    .subscribe()
  document.addEventListener('visibilitychange', onFocus)
  window.addEventListener('focus', onFocus)
  timer = window.setInterval(onFocus, 60000)
}

export function stopChallenges() {
  if (channel && supabase) void supabase.removeChannel(channel)
  channel = null
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', onFocus)
  window.removeEventListener('focus', onFocus)
  state = { uid: '', list: null, error: '', toasts: [] }
  emit()
}

export function useChallengeStore(): State {
  return useSyncExternalStore(subscribe, () => state)
}

/** Count for the bell and the tile: invites, my turn, and results I have not opened. */
export function inboxCount(list: Challenge[] | null, uid: string, now: number): number {
  if (!list) return 0
  return list.filter((c) => {
    const p = phase(c, uid, now)
    if (p === 'invite') return true
    if (p === 'play') return c.to_id === uid || c.status === 'accepted'
    if (p === 'over') return !seen.has(c.id) && sides(c, uid).me.started !== null
    return false
  }).length
}

// ---------- formatting ----------

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "in 2 h", "in 35 min", "in 2 d" */
export function fmtLeft(ms: number): string {
  if (ms <= 0) return 'ended'
  const m = Math.ceil(ms / 60000)
  if (m < 60) return `${m} min left`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h left`
  return `${Math.round(h / 24)} days left`
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
