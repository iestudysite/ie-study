// Loads every course from content/<course>/ at build time.
// Question HTML is trusted (written by editors); image paths "img/<file>" are
// rewritten to the hashed URLs Vite produces for content/<course>/img/<file>.
import type { Course, CourseMeta, Lecture, Question } from './types'

const courseFiles = import.meta.glob<CourseMeta>('../content/*/course.json', {
  eager: true,
  import: 'default',
})
const lectureFiles = import.meta.glob<Lecture>(['../content/*/*.json', '!../content/*/course.json'], {
  eager: true,
  import: 'default',
})
const imageFiles = import.meta.glob<string>('../content/*/img/*', {
  eager: true,
  query: '?url',
  import: 'default',
})

const folderOf = (path: string) => path.split('/')[2]

function imageMap(folder: string): Record<string, string> {
  const map: Record<string, string> = {}
  const prefix = `../content/${folder}/img/`
  for (const [path, url] of Object.entries(imageFiles)) {
    if (path.startsWith(prefix)) map[path.slice(prefix.length)] = url
  }
  return map
}

function fixImages(html: string | undefined, images: Record<string, string>): string | undefined {
  if (!html) return html
  return html.replace(/src="img\/([^"]+)"/g, (whole, file: string) =>
    images[file] ? `src="${images[file]}"` : whole,
  )
}

function prepareQuestion(q: Question, images: Record<string, string>): Question {
  return {
    ...q,
    question: fixImages(q.question, images) ?? '',
    answer_html: fixImages(q.answer_html, images),
    figure_html: fixImages(q.figure_html, images),
  }
}

function load(): Course[] {
  const courses: Course[] = []
  for (const [path, meta] of Object.entries(courseFiles)) {
    const folder = folderOf(path)
    const images = imageMap(folder)
    const lectureData: Record<string, Lecture> = {}
    for (const [lpath, lec] of Object.entries(lectureFiles)) {
      if (folderOf(lpath) !== folder) continue
      lectureData[lec.id] = {
        ...lec,
        notes_ar_html: fixImages(lec.notes_ar_html, images),
        questions: lec.questions.map((q) => prepareQuestion(q, images)),
      }
    }
    // keep only lectures that have a file, in course.json order
    const lectures = meta.lectures
      .filter((l) => lectureData[l.id])
      .map((l) => ({ ...l, count: lectureData[l.id].questions.length }))
    courses.push({ ...meta, lectures, lectureData })
  }
  return courses.sort((a, b) => a.code.localeCompare(b.code))
}

export const courses: Course[] = load()

export function getCourse(id: string | undefined): Course | undefined {
  return courses.find((c) => c.id === id)
}

/** The "Not in the slides" group: kept apart and left out of stats. */
export const EXTRA_GROUP = 'extra'

/** Sources that are not real exams (do not count toward "repeated"). */
function isRealExam(source: string): boolean {
  const s = source.trim().toLowerCase()
  return !(s.startsWith('slide') || /^\d+\s*marks?$/.test(s))
}

/** Number of real exams a question came in. "Repeated" means 2 or more. */
export function examCount(q: Question): number {
  return (q.sources ?? []).filter(isRealExam).length
}

export const TYPE_LABELS: Record<string, string> = {
  tf: 'True/False',
  mcq: 'MCQ',
  essay: 'Essay',
  problem: 'Problems',
}
export const TYPE_ORDER = ['tf', 'mcq', 'essay', 'problem'] as const

/** "Lec 4–5 · Mechanical" → { num: "L4–5", name: "Mechanical" } */
export function splitShort(short: string): { num: string; name: string } {
  const parts = short.split(' · ')
  if (parts.length < 2) return { num: '', name: short }
  return { num: parts[0].replace(/^Lec\s*/, 'L'), name: parts.slice(1).join(' · ') }
}
