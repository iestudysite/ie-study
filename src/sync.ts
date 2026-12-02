// Saves progress to Supabase: one `progress` row per (user, course) holding the JSON object.
// - On sign-in: pull the account's rows, merge unsaved local changes and the old
//   device-only progress (from before accounts), then save what changed.
// - Each answer: saved after a short pause (debounced), so a burst of answers is one write.
// - Courses with unsaved changes are remembered in localStorage and retried next time.
import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import {
  LOCAL_PREFIX,
  getProgress,
  localCourses,
  dropCourse,
  readRaw,
  replaceCourse,
  setScope,
  type CourseProgress,
} from './progress'

const DEBOUNCE_MS = 1500
export type SyncState = 'off' | 'loading' | 'saved' | 'saving' | 'offline'

let userId: string | null = null
let state: SyncState = 'off'
let timer: number | undefined
const dirty = new Set<string>()
const statusListeners = new Set<() => void>()

const DIRTY_KEY = () => `ie-study:u:${userId}:dirty`

function setState(s: SyncState) {
  state = s
  statusListeners.forEach((l) => l())
}

function saveDirtyList() {
  try {
    localStorage.setItem(DIRTY_KEY(), JSON.stringify([...dirty]))
  } catch {
    /* ignore */
  }
}

function loadDirtyList(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DIRTY_KEY()) ?? '[]') as string[]
  } catch {
    return []
  }
}

function markDirty(courseId: string) {
  dirty.add(courseId)
  saveDirtyList()
  setState('saving')
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void flush(), DEBOUNCE_MS)
}

/** Save every course with unsaved changes. */
export async function flush(): Promise<void> {
  window.clearTimeout(timer)
  if (!supabase || !userId || dirty.size === 0) return
  const uid = userId
  const courses = [...dirty]
  const rows = courses.map((course_id) => ({
    user_id: uid,
    course_id,
    data: getProgress(course_id),
    updated_at: new Date().toISOString(),
  }))
  // snapshot what we send, so changes made while saving stay dirty
  const sent = new Map(courses.map((c) => [c, getProgress(c)]))
  const { error } = await supabase.from('progress').upsert(rows, { onConflict: 'user_id,course_id' })
  if (userId !== uid) return // signed out meanwhile
  if (error) {
    setState('offline')
    timer = window.setTimeout(() => void flush(), 15000) // retry later
    return
  }
  for (const c of courses) if (getProgress(c) === sent.get(c)) dirty.delete(c)
  saveDirtyList()
  setState(dirty.size ? 'saving' : 'saved')
  if (dirty.size) timer = window.setTimeout(() => void flush(), DEBOUNCE_MS)
}

/** Pull the account's progress. Local unsaved changes win over the server copy. */
async function pull(mergeDeviceProgress: boolean) {
  if (!supabase || !userId) return
  const uid = userId
  const { data, error } = await supabase.from('progress').select('course_id, data').eq('user_id', uid)
  if (userId !== uid) return
  if (error) {
    setState('offline')
    return
  }
  const remote = new Map<string, CourseProgress>()
  for (const r of (data ?? []) as { course_id: string; data: CourseProgress }[]) remote.set(r.course_id, r.data ?? {})

  const courses = new Set([...remote.keys(), ...localCourses(), ...dirty])
  if (mergeDeviceProgress) localCourses(LOCAL_PREFIX).forEach((c) => courses.add(c))

  for (const c of courses) {
    let merged: CourseProgress = remote.get(c) ?? {}
    if (dirty.has(c) || !remote.has(c)) merged = { ...merged, ...getProgress(c) }
    if (mergeDeviceProgress) {
      const device = readRaw(LOCAL_PREFIX + c)
      const added = Object.keys(device).filter((k) => !(k in merged))
      if (added.length) {
        merged = { ...device, ...merged } // account answers win; device fills the gaps
        dirty.add(c)
      }
    }
    if (!remote.has(c) && Object.keys(merged).length) dirty.add(c)
    replaceCourse(c, merged)
  }

  if (mergeDeviceProgress) {
    // device-only progress now lives in the account
    try {
      localCourses(LOCAL_PREFIX).forEach((c) => localStorage.removeItem(LOCAL_PREFIX + c))
    } catch {
      /* ignore */
    }
  }
  saveDirtyList()
  if (dirty.size) await flush()
  else setState('saved')
}

/**
 * Delete saved data rows for good (account and this device), e.g. "Delete my GPA data".
 * Returns an error message, or null when done.
 */
export async function deleteRows(courseIds: string[]): Promise<string | null> {
  for (const c of courseIds) {
    dirty.delete(c)
    dropCourse(c)
  }
  if (userId) saveDirtyList()
  if (!supabase || !userId) return null
  const { error } = await supabase.from('progress').delete().eq('user_id', userId).in('course_id', courseIds)
  if (error) {
    // could not reach the server: save the empty value instead, so the old data cannot come back
    for (const c of courseIds) markDirty(c)
    return 'Deleted on this device. It will be removed from your account when you are back online.'
  }
  return null
}

function onVisibility() {
  if (document.visibilityState === 'hidden') void flush()
  else if (dirty.size === 0) void pull(false) // pick up answers from another device
}

/** Start syncing for an approved user. Safe to call again with the same id. */
export function startSync(id: string) {
  if (!supabase || userId === id) return
  stopSync()
  userId = id
  dirty.clear()
  loadDirtyList().forEach((c) => dirty.add(c))
  setScope(id, markDirty)
  setState('loading')
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  void pull(true)
}

function onPageHide() {
  void flush()
}

/** Save what is pending, then go back to anonymous local progress. */
export async function stopSync() {
  if (!userId) return
  await flush()
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pagehide', onPageHide)
  userId = null
  dirty.clear()
  setScope(null, null)
  setState('off')
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l)
      return () => statusListeners.delete(l)
    },
    () => state,
  )
}
