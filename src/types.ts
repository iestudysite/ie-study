export type QType = 'tf' | 'mcq' | 'essay' | 'problem'

export interface Group {
  id: string
  name: string
  note?: string
}

export interface LectureRef {
  id: string
  group: string
  short: string
  title: string
  count: number
}

export interface CourseMeta {
  id: string
  code: string
  title: string
  groups: Group[]
  lectures: LectureRef[]
}

export interface Question {
  id: string
  type: QType
  question: string
  options?: string[]
  answer?: number
  explain_en?: string
  explain_ar?: string
  answer_html?: string
  figure_html?: string
  sources?: string[]
  final?: boolean
  flag?: boolean
  basis?: string
  topic?: string
}

export interface Lecture {
  id: string
  group: string
  short: string
  title: string
  subtitle?: string
  topics?: string[]
  notes_ar_html?: string
  questions: Question[]
}

export interface Course extends CourseMeta {
  lectureData: Record<string, Lecture>
}
