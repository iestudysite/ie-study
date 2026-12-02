// Progress: one JSON object per course, keyed by question id.
//   { "l4-tf-1": { "a": 1 }, "l4-es-1": { "d": 1 } }
//   a = chosen option index (T/F and MCQ), d = 1 when an essay/problem is marked done.
// Kept in localStorage as a cache (per signed-in user) and synced to the Supabase
// `progress` table by sync.ts: one row per (user, course).
import { useSyncExternalStore } from 'react'
import type { Course, Question } from './types'
import { EXTRA_GROUP } from './content'

export interface Entry {
  a?: number
  d?: 1
}
export type CourseProgress = Record<string, Entry>

/** Progress saved before sign-in existed (or in dev mode). Merged into the account on first sign-in. */
export const LOCAL_PREFIX = 'ie-study:progress:'
let prefix = LOCAL_PREFIX
const KEY = (courseId: string) => prefix + courseId
const cache = new Map<string, CourseProgress>()
const listeners = new Set<() => void>()
let version = 0
let onChange: ((courseId: string) => void) | null = null

function notify() {
  version++
  listeners.forEach((l) => l())
}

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

function store(courseId: string, next: CourseProgress) {
  cache.set(courseId, next)
  try {
    localStorage.setItem(KEY(courseId), JSON.stringify(next))
  } catch {
    // storage full or blocked: progress stays for this visit (and in the account once saved)
  }
}

function write(courseId: string, next: CourseProgress) {
  store(courseId, next)
  notify()
  onChange?.(courseId)
}

// ---- used by sync.ts ----

/** Switch the local cache to a user's own keys (null = anonymous local progress). */
export function setScope(userId: string | null, changed: ((courseId: string) => void) | null) {
  prefix = userId ? `ie-study:u:${userId}:progress:` : LOCAL_PREFIX
  onChange = changed
  cache.clear()
  notify()
}

/** Replace a course's progress without triggering a save (data that came from the server). */
export function replaceCourse(courseId: string, data: CourseProgress) {
  store(courseId, data)
  notify()
}

/** Forget a course locally without saving (the server row is deleted by sync.ts). */
export function dropCourse(courseId: string) {
  cache.set(courseId, {})
  try {
    localStorage.removeItem(KEY(courseId))
  } catch {
    /* ignore */
  }
  notify()
}

/** Course ids that have progress in the current local scope (or under another prefix). */
export function localCourses(pfx = prefix): string[] {
  const out: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(pfx)) out.push(k.slice(pfx.length))
    }
  } catch {
    /* ignore */
  }
  return out
}

export function readRaw(key: string): CourseProgress {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as CourseProgress
  } catch {
    return {}
  }
}

function subscribe(l: () => void) {
  listeners.add(l)
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith(prefix)) {
      cache.clear()
      notify()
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

/** Replace a whole progress object and save it (used for the saved timetable). */
export function setCourseData(courseId: string, data: CourseProgress) {
  write(courseId, data)
}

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

