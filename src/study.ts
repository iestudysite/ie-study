// Helpers for the study tools: question sets, exam picking and search.
import type { Course, Question } from './types'
import { EXTRA_GROUP, courses, examCount, TYPE_ORDER } from './content'
import { isCorrect, type CourseProgress } from './progress'

/** A question together with the lecture it belongs to. */
export interface Item {
  q: Question
  lectureId: string
}

/** Every question of a course in lecture order. The extra group is left out unless asked for. */
export function courseItems(course: Course, includeExtra = false): Item[] {
  return course.lectures
    .filter((l) => includeExtra || l.group !== EXTRA_GROUP)
    .flatMap((l) => course.lectureData[l.id].questions.map((q) => ({ q, lectureId: l.id })))
}

export type SetKind = 'mistakes' | 'finals' | 'repeated' | 'topic'

export const SET_TITLES: Record<SetKind, string> = {
  mistakes: 'Review mistakes',
  finals: 'Final questions',
  repeated: 'Repeated questions',
  topic: 'Topic practice',
}

const typeRank = (q: Question) => TYPE_ORDER.indexOf(q.type)

/** Sort by question type (T/F, MCQ, Essay, Problems), keeping lecture order within a type. */
export function byType(items: Item[]): Item[] {
  return items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => typeRank(a.it.q) - typeRank(b.it.q) || a.i - b.i)
    .map((x) => x.it)
}

export function buildSet(
  course: Course,
  kind: SetKind,
  p: CourseProgress,
  opts: { lecture?: string; topic?: string } = {},
): Item[] {
  switch (kind) {
    case 'mistakes':
      // wrong answers, from every group (including "Not in the slides")
      return courseItems(course, true).filter(({ q }) => isCorrect(q, p[q.id]) === false)
    case 'finals':
      return byType(courseItems(course).filter(({ q }) => q.final))
    case 'repeated':
      return byType(courseItems(course).filter(({ q }) => examCount(q) >= 2)).sort(
        (a, b) => examCount(b.q) - examCount(a.q),
      )
    case 'topic':
      return byType(
        courseItems(course).filter(
          ({ q, lectureId }) => lectureId === opts.lecture && (q.topic ?? '') === (opts.topic ?? ''),
        ),
      )
  }
}

// ---------- weak points ----------

export interface TopicStat {
  lectureId: string
  topic: string
  total: number // T/F + MCQ questions on this topic
  checked: number
  correct: number
}

/** Accuracy per (lecture, topic) for auto-checked questions. Extra group left out. */
export function topicStats(course: Course, p: CourseProgress): TopicStat[] {
  const map = new Map<string, TopicStat>()
  for (const { q, lectureId } of courseItems(course)) {
    if (!q.topic || (q.type !== 'tf' && q.type !== 'mcq')) continue
    const key = `${lectureId}|${q.topic}`
    let s = map.get(key)
    if (!s) {
      s = { lectureId, topic: q.topic, total: 0, checked: 0, correct: 0 }
      map.set(key, s)
    }
    s.total++
    const ok = isCorrect(q, p[q.id])
    if (ok !== undefined) {
      s.checked++
      if (ok) s.correct++
    }
  }
  return [...map.values()]
}

// ---------- exam mode ----------

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export interface ExamScope {
  group?: string // exam group id, or undefined for the whole course
  lecture?: string // a single lecture
  finalsOnly: boolean
}

/** Auto-checked questions for an exam scope (never the extra group). */
export function examPool(course: Course, scope: ExamScope): Item[] {
  return courseItems(course).filter(({ q, lectureId }) => {
    if (q.type !== 'tf' && q.type !== 'mcq') return false
    if (scope.finalsOnly && !q.final) return false
    if (scope.lecture) return lectureId === scope.lecture
    if (scope.group) return course.lectureData[lectureId].group === scope.group
    return true
  })
}

/** Random pick of `count` questions, T/F first then MCQ. */
export function pickExam(pool: Item[], count: number): Item[] {
  const picked = shuffle(pool).slice(0, count)
  return [...picked.filter((x) => x.q.type === 'tf'), ...picked.filter((x) => x.q.type === 'mcq')]
}

// ---------- search ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }

export function stripHtml(html: string | undefined): string {
  if (!html) return ''
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e])
    .replace(/\s+/g, ' ')
    .trim()
}

export interface SearchHit {
  course: Course
  lectureId: string
  q: Question
  /** position (1-based) of the question in its lecture's type tab */
  index: number
  /** question text without HTML */
  text: string
  /** where the match is when it is only in the answer or explanation */
  snippet: string
  inQuestion: boolean
}

interface Indexed {
  course: Course
  lectureId: string
  q: Question
  index: number
  question: string
  rest: string
}

let index: Indexed[] | null = null

function buildIndex(): Indexed[] {
  const out: Indexed[] = []
  for (const course of courses) {
    for (const l of course.lectures) {
      const counters: Record<string, number> = {}
      for (const q of course.lectureData[l.id].questions) {
        counters[q.type] = (counters[q.type] ?? 0) + 1
        out.push({
          course,
          lectureId: l.id,
          q,
          index: counters[q.type],
          question: stripHtml(q.question),
          rest: [
            ...(q.options ?? []).map(stripHtml),
            stripHtml(q.explain_en),
            q.explain_ar ?? '',
            stripHtml(q.answer_html),
            q.topic ?? '',
            ...(q.sources ?? []).map(stripHtml),
          ].join(' · '),
        })
      }
    }
  }
  return out
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

function snippetAround(text: string, at: number, len: number): string {
  const start = Math.max(0, at - 50)
  const end = Math.min(text.length, at + len + 80)
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}

/** Every word of the query must appear in the question or its answer. Question matches first. */
export function search(query: string, limit = 60): SearchHit[] {
  const words = norm(query).split(/\s+/).filter((w) => w.length > 0)
  if (!words.length || query.trim().length < 2) return []
  index ??= buildIndex()
  const hits: SearchHit[] = []
  for (const it of index) {
    const qn = norm(it.question)
    const all = qn + ' ' + norm(it.rest)
    if (!words.every((w) => all.includes(w))) continue
    const inQuestion = words.every((w) => qn.includes(w))
    hits.push({
      course: it.course,
      lectureId: it.lectureId,
      q: it.q,
      index: it.index,
      inQuestion,
      text: it.question,
      snippet: inQuestion ? '' : snippetAround(it.rest, Math.max(0, norm(it.rest).indexOf(words[0])), words[0].length),
    })
  }
  hits.sort((a, b) => Number(b.inQuestion) - Number(a.inQuestion))
  return hits.slice(0, limit)
}
