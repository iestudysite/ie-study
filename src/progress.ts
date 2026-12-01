// Progress is kept in localStorage for now (moves to Supabase in session 5).
// Compact: one JSON object per course, keyed by question id.
//   { "l4-tf-1": { "a": 1 }, "l4-es-1": { "d": 1 } }
//   a = chosen option index (T/F and MCQ), d = 1 when an essay/problem is marked done.
import { useSyncExternalStore } from 'react'
import type { Course, Question } from './types'
import { EXTRA_GROUP } from './content'

export interface Entry {
  a?: number
  d?: 1
}
export type CourseProgress = Record<string, Entry>

const KEY = (courseId: string) => `ie-study:progress:${courseId}`
const cache = new Map<string, CourseProgress>()
const listeners = new Set<() => void>()
let version = 0

function read(courseId: string): CourseProgress {
  let p = cache.get(courseId)
  if (!p) {
    try {
      p = JSON.parse(localStorage.getItem(KEY(courseId)) ?? '{}') as CourseProgress
    } catch {
      p = {}
    }
    cache.set(courseId, p)
  }
  return p
}

function write(courseId: string, next: CourseProgress) {
  cache.set(courseId, next)
  try {
    localStorage.setItem(KEY(courseId), JSON.stringify(next))
  } catch {
    // storage full or blocked: progress stays for this visit only
  }
  version++
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith('ie-study:progress:')) {
      cache.clear()
      version++
      l()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', onStorage)
  }
}

export function useProgress(courseId: string): CourseProgress {
  return useSyncExternalStore(subscribe, () => read(courseId))
}

/** Re-renders when any course's progress changes; read values with getProgress. */
export function useProgressVersion(): number {
  return useSyncExternalStore(subscribe, () => version)
}

export const getProgress = read

export function setEntry(courseId: string, qid: string, entry: Entry | null) {
  const next = { ...read(courseId) }
  if (entry) next[qid] = entry
  else delete next[qid]
  write(courseId, next)
}

export function isAnswered(q: Question, e: Entry | undefined): boolean {
  if (!e) return false
  return q.type === 'tf' || q.type === 'mcq' ? e.a !== undefined : e.d === 1
}

export function isCorrect(q: Question, e: Entry | undefined): boolean | undefined {
  if (!e || e.a === undefined || (q.type !== 'tf' && q.type !== 'mcq')) return undefined
  return e.a === q.answer
}

export interface Stats {
  total: number
  answered: number
  checked: number // T/F + MCQ answered
  correct: number
  wrong: number
}

export function statsFor(questions: Question[], p: CourseProgress): Stats {
  const s: Stats = { total: questions.length, answered: 0, checked: 0, correct: 0, wrong: 0 }
  for (const q of questions) {
    const e = p[q.id]
    if (isAnswered(q, e)) s.answered++
    const ok = isCorrect(q, e)
    if (ok !== undefined) {
      s.checked++
      if (ok) s.correct++
      else s.wrong++
    }
  }
  return s
}

/** Questions that count for course stats (the "Not in the slides" group is left out). */
export function countedQuestions(course: Course): Question[] {
  return course.lectures
    .filter((l) => l.group !== EXTRA_GROUP)
    .flatMap((l) => course.lectureData[l.id].questions)
}

export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)

// ---- small UI preferences ----

const LAST = 'ie-study:last'
export interface LastVisit {
  course: string
  lecture: string
}
export function saveLast(v: LastVisit) {
  try {
    localStorage.setItem(LAST, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}
export function loadLast(): LastVisit | null {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? 'null') as LastVisit | null
  } catch {
    return null
  }
}

const AR = 'ie-study:arabic'
export function loadArabic(): boolean {
  try {
    return localStorage.getItem(AR) === '1'
  } catch {
    return false
  }
}
export function saveArabic(on: boolean) {
  try {
    localStorage.setItem(AR, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

