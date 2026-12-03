// IE study plan (Bachelor of Science in Industrial Engineering, KSU, plan 1440 H / 2018, 165 credit hours).
// Source: engineering.ksu.edu.sa/sites/engineering.ksu.edu.sa/files/imce_images/ie_bsc_plan_0.pdf
// A student's ticks are saved as the progress row course_id = "plan": { d: string[], g?: planner options }.
import { getProgress, setCourseData, type CourseProgress } from './progress'

export interface PlanCourse {
  code: string
  title: string
  hours: number
  /** Prerequisites (must be passed before). */
  pre?: string[]
  /** Co-requisites (taken before or in the same term). */
  co?: string[]
  /** Extra condition shown as text, e.g. credit hours completed. */
  note?: string
  /** Credit hours that must be completed first. */
  minHours?: number
  /** Elective slot: the student picks any course of this kind. */
  slot?: boolean
}

export interface PlanLevel {
  level: number
  courses: PlanCourse[]
}

export const PLAN_ID = 'plan'
export const PLAN_TOTAL = 165

export const PLAN: PlanLevel[] = [
  {
    level: 1,
    courses: [
      { code: 'ENGS 10X', title: 'English Language', hours: 6 },
      { code: 'MATH 101', title: 'Differential Calculus', hours: 3 },
      { code: 'CHEM 101', title: 'General Chemistry', hours: 4 },
      { code: 'ARAB 100', title: 'Writing Skills', hours: 2 },
    ],
  },
  {
    level: 2,
    courses: [
      { code: 'ENGS 11X', title: 'English (specialised)', hours: 6 },
      { code: 'CUR 101', title: 'University Skills', hours: 3 },
      { code: 'ENT 101', title: 'Entrepreneurship', hours: 1 },
      { code: 'CT 101', title: 'IT Skills', hours: 3 },
      { code: 'STAT 101', title: 'Introduction to Statistics', hours: 3 },
      { code: 'EPH 101', title: 'Health & Fitness', hours: 1 },
    ],
  },
  {
    level: 3,
    courses: [
      { code: 'IC 107', title: 'Ethics of the Profession', hours: 2 },
      { code: 'PHYS 103', title: 'General Physics (1)', hours: 4 },
      { code: 'MATH 106', title: 'Integral Calculus', hours: 3, pre: ['MATH 101'] },
      { code: 'MATH 107', title: 'Vectors & Matrices', hours: 3, pre: ['MATH 101'] },
      { code: 'ENGL 109', title: 'Language & Communication', hours: 2 },
      { code: 'GE 104', title: 'Basics of Engineering Drawing', hours: 3 },
    ],
  },
  {
    level: 4,
    courses: [
      { code: 'PHYS 104', title: 'General Physics (2)', hours: 4, pre: ['PHYS 103'] },
      { code: 'MATH 203', title: 'Differential and Integral Calculus', hours: 3, pre: ['MATH 106', 'MATH 107'] },
      { code: 'GE 106', title: 'Introduction to Engineering Design', hours: 3, pre: ['GE 104'] },
      { code: 'GE 201', title: 'Statics', hours: 3, pre: ['MATH 106', 'MATH 107'] },
      { code: 'GE 203', title: 'Engineering and Environment', hours: 2, pre: ['CHEM 101', 'MATH 101'] },
      { code: 'ENGL 110', title: 'Technical Writing', hours: 2, pre: ['ENGL 109'] },
    ],
  },
  {
    level: 5,
    courses: [
      { code: 'GE 211', title: 'Computer Programming in C++', hours: 3 },
      { code: 'MATH 204', title: 'Differential Equations', hours: 3, pre: ['MATH 203'] },
      { code: 'MATH 244', title: 'Linear Algebra', hours: 3, pre: ['MATH 107'] },
      { code: 'IE 214', title: 'Industrial Operations Management (1)', hours: 3, pre: ['STAT 101'] },
      { code: 'IE 222', title: 'Industrial Operations Analysis (1)', hours: 3, pre: ['MATH 107'], co: ['GE 211'] },
      { code: 'IE 251', title: 'Manufacturing Materials', hours: 3, pre: ['PHYS 104', 'CHEM 101'] },
    ],
  },
  {
    level: 6,
    courses: [
      { code: 'IE 314', title: 'Industrial Operations Management (2)', hours: 3, pre: ['IE 214'] },
      { code: 'IE 322', title: 'Industrial Operations Analysis (2)', hours: 3, pre: ['IE 222', 'GE 211'] },
      { code: 'IE 333', title: 'Design & Analysis of Experiments', hours: 3, pre: ['STAT 101'] },
      { code: 'IE 337', title: 'Automatic Control Systems', hours: 3, pre: ['MATH 204', 'GE 211'] },
      { code: 'IE 252', title: 'Manufacturing Processes (1)', hours: 3, pre: ['IE 251', 'GE 104'] },
      { code: 'IC-1', title: 'Islamic studies elective', hours: 2, slot: true },
    ],
  },
  {
    level: 7,
    courses: [
      { code: 'IC-2', title: 'Islamic studies elective', hours: 2, slot: true },
      { code: 'GE 403', title: 'Engineering Economy', hours: 2 },
      { code: 'IE 339', title: 'Quality Engineering', hours: 3, pre: ['IE 333'], co: ['IE 352'] },
      { code: 'IE 341', title: 'Human Factors Engineering', hours: 3, pre: ['IE 333'] },
      { code: 'IE 352', title: 'Manufacturing Processes (2)', hours: 4, pre: ['IE 252'] },
      { code: 'IE 360', title: 'CAD/CAM', hours: 3, pre: ['GE 104'], co: ['IE 352'] },
    ],
  },
  {
    level: 8,
    courses: [
      { code: 'GE 402', title: 'Engineering Projects Management', hours: 3 },
      { code: 'IE 420', title: 'Industrial Systems Simulation', hours: 3, pre: ['IE 322'] },
      { code: 'IE 438', title: 'Engineering Reliability & Maintenance', hours: 3, pre: ['IE 314'] },
      { code: 'IE 342', title: 'Work Analysis & Design', hours: 3, pre: ['IE 352'] },
      { code: 'IE 449', title: 'Safety Engineering', hours: 3, pre: ['IE 341', 'GE 203'] },
      { code: 'IE 361', title: 'Product Design and Innovation', hours: 3, pre: ['GE 106', 'IE 339', 'IE 360'] },
    ],
  },
  {
    level: 9,
    courses: [
      { code: 'IE 405', title: 'Manufacturing Economics', hours: 3, pre: ['IE 342'] },
      { code: 'IE 450', title: 'Industrial Facility Design', hours: 3, pre: ['IE 342'] },
      { code: 'IE 462', title: 'Industrial Information Systems', hours: 2, pre: ['IE 314'] },
      { code: 'IE 469', title: 'Manufacturing Systems', hours: 3, pre: ['IE 438'], co: ['IE 450'] },
      { code: 'IE-E1', title: 'IE elective', hours: 3, slot: true },
      {
        code: 'IE 496',
        title: 'Graduation Project (1)',
        hours: 2,
        minHours: 129,
        note: '129 credit hours and all courses of levels 1–7',
      },
    ],
  },
  {
    level: 10,
    courses: [
      { code: 'FREE', title: 'Free course', hours: 2, slot: true },
      { code: 'IC-3', title: 'Islamic studies elective', hours: 2, slot: true },
      { code: 'IE 461', title: 'Computer Integrated Manufacturing', hours: 3, pre: ['IE 360', 'IE 450'] },
      { code: 'IE-E2', title: 'IE elective', hours: 3, slot: true },
      { code: 'IE 497', title: 'Graduation Project (2)', hours: 2, pre: ['IE 496'] },
      { code: 'IE 999', title: 'Practical Training (pass/fail)', hours: 1, minHours: 110, note: '110 credit hours' },
      { code: 'IE 998', title: 'Research Project (pass/fail)', hours: 0, minHours: 129, note: '129 credit hours' },
    ],
  },
]

export const ALL_PLAN = PLAN.flatMap((l) => l.courses.map((c) => ({ ...c, level: l.level })))
export const planByCode = new Map(ALL_PLAN.map((c) => [c.code, c]))

export function readDone(p: Record<string, unknown>): Set<string> {
  const d = p.d
  return new Set(Array.isArray(d) ? d.filter((x): x is string => typeof x === 'string' && planByCode.has(x)) : [])
}

export function saveDone(done: Set<string>) {
  setCourseData(PLAN_ID, { ...getProgress(PLAN_ID), d: [...done] } as unknown as CourseProgress)
}

/** Save the graduation planner's options and pinned terms (kept next to the ticks). */
export function savePlanner(g: unknown) {
  setCourseData(PLAN_ID, { ...getProgress(PLAN_ID), g } as unknown as CourseProgress)
}

export function doneHours(done: Set<string>): number {
  let h = 0
  for (const c of done) h += planByCode.get(c)?.hours ?? 0
  return h
}

export type CourseState = 'done' | 'open' | 'locked'

/** Whether a course can be registered now, and what is missing. */
export function stateOf(c: PlanCourse & { level: number }, done: Set<string>, hours: number): { state: CourseState; missing: string[] } {
  if (done.has(c.code)) return { state: 'done', missing: [] }
  const missing = (c.pre ?? []).filter((p) => !done.has(p))
  if (c.minHours && hours < c.minHours) missing.push(`${c.minHours} credit hours (you have ${hours})`)
  if (c.code === 'IE 496') {
    const left = ALL_PLAN.filter((x) => x.level <= 7 && !done.has(x.code)).length
    if (left) missing.push(`${left} course${left === 1 ? '' : 's'} of levels 1–7`)
  }
  return { state: missing.length ? 'locked' : 'open', missing }
}

/** Courses that list `code` as a prerequisite (what it opens). */
export function opens(code: string): string[] {
  return ALL_PLAN.filter((c) => c.pre?.includes(code)).map((c) => c.code)
}
