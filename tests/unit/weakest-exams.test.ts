import { afterEach, describe, expect, it } from 'vitest'
import { masteryOf, scheduleFor, weakestFirst } from '../../src/shared/study'
import type { QuestionHistoryEntry } from '../../src/shared/types'
import { daysUntil, examOf, setExamDate, upcomingExams } from '../../src/main/services/exams'
import { readModuleSettings, setModuleSettings } from '../../src/main/services/quizSettings'
import { createModule } from '../../src/main/services/modules'
import { mergeInto } from '../../src/main/sync/merge'
import type { DB } from '../../src/main/db/connection'
import { freshDb, seedQuiz } from './helpers'

const DAY = 86_400_000
const at = (days: number): string => new Date(Date.UTC(2026, 10, 1) + days * DAY).toISOString()
const h = (...answers: [number, boolean][]): QuestionHistoryEntry[] =>
  answers.map(([day, right], i) => ({ attemptId: i + 1, at: at(day), awarded: right ? 1 : 0, marks: 1, isCorrect: right }))

describe('weakest first', () => {
  it('wrong last time, then still learning (lower box first), then not tried, then secure', () => {
    const now = new Date(at(40))
    const items = [
      { name: 'secure', history: h([0, true], [2, true], [6, true], [14, true]) },
      { name: 'unseen-1', history: h() },
      { name: 'learning-box2', history: h([0, true], [1, true]) },
      { name: 'wrong-old', history: h([0, false]) },
      { name: 'learning-box1', history: h([3, true]) },
      { name: 'unseen-2', history: h() },
      { name: 'wrong-new', history: h([0, true], [5, false]) }
    ].map((x) => ({ ...x, schedule: scheduleFor(x.history, now) }))
    expect(weakestFirst(items).map((x) => x.name)).toEqual(['wrong-old', 'wrong-new', 'learning-box1', 'learning-box2', 'unseen-1', 'unseen-2', 'secure'])
    expect(items.map((x) => masteryOf(x.history, x.schedule))).toEqual(['secure', 'unseen', 'learning', 'shaky', 'learning', 'unseen', 'shaky'])
  })
})

let open: DB[] = []
const db = (): DB => {
  const { db } = freshDb()
  open.push(db)
  return db
}
afterEach(() => {
  for (const d of open) d.close()
  open = []
})

describe('exam dates', () => {
  it('count calendar days, and refuse a day that has passed', () => {
    const now = new Date(2026, 11, 25, 23, 30)
    expect(daysUntil('2026-12-25', now)).toBe(0)
    expect(daysUntil('2026-12-26', now)).toBe(1)
    expect(daysUntil('2027-01-08', now)).toBe(14)
    const d = db()
    const { moduleId } = seedQuiz(d)
    expect(() => setExamDate(d, moduleId, '2026-12-24', now)).toThrow(/passed/)
    expect(() => setExamDate(d, moduleId, '2027-02-30', now)).toThrow(/date/)
    const e = setExamDate(d, moduleId, '2027-01-08', now)!
    expect(e).toMatchObject({ daysLeft: 14, date: '2027-01-08' })
    expect(e.toGo).toBe(e.questions)
    expect(upcomingExams(d, now).map((x) => x.moduleId)).toEqual([moduleId])
    // Long after: it's past, so not upcoming, but the module still shows it.
    expect(upcomingExams(d, new Date(2027, 0, 9))).toEqual([])
    expect(examOf(d, moduleId, new Date(2027, 0, 9))?.daysLeft).toBe(-1)
    setExamDate(d, moduleId, null, now)
    expect(examOf(d, moduleId, now)).toBeNull()
  })

  it('other module settings stay when the date changes, and the later settings win in sync', () => {
    const home = db()
    const laptop = db()
    const a = createModule(home, { name: 'Maths', code: null, colour: 'cobalt', description: null }).id
    mergeInto(laptop, home)
    const b = laptop.prepare("SELECT id FROM modules WHERE name = 'Maths'").pluck().get() as number
    setModuleSettings(home, a, { preset: 'CS1', topics: ['Loops'] })
    setExamDate(home, a, '2099-06-01')
    expect(readModuleSettings(home, a)).toMatchObject({ preset: 'CS1', topics: ['Loops'], examDate: '2099-06-01' })
    // The laptop hears about it.
    mergeInto(laptop, home)
    expect(readModuleSettings(laptop, b)).toMatchObject({ preset: 'CS1', examDate: '2099-06-01' })
    // A later change on the laptop comes back home; home's older one doesn't overwrite it.
    setExamDate(laptop, b, '2099-06-08')
    mergeInto(home, laptop)
    mergeInto(laptop, home)
    expect(readModuleSettings(home, a).examDate).toBe('2099-06-08')
    expect(readModuleSettings(laptop, b).examDate).toBe('2099-06-08')
  })
})
