import { describe, expect, it } from 'vitest'
import type { DB } from '../../src/main/db/connection'
import { getSession, saveAnswer, startAttempt, submitAttempt } from '../../src/main/services/attempts'
import { streaks, studyStats } from '../../src/main/services/stats'
import { freshDb, seedQuiz } from './helpers'

const SETTINGS = { shuffleQuestions: false, shuffleOptions: false, feedback: 'end', timeLimitMinutes: null, marking: 'strict' } as const

/** Local noon on a day in December 2026. */
const dec = (day: number, hour = 12): Date => new Date(2026, 11, day, hour)

/**
 * Take the quiz on a given day, for a given number of minutes, getting the listed question
 * positions wrong (0-based) and the rest right.
 */
function take(db: DB, quizId: number, day: number, minutes: number, wrong: number[] = [], practice = false): number {
  const id = startAttempt(db, { quizId, settings: { ...SETTINGS }, practiceFromAttemptId: null, replaceInProgress: true })
  if (practice) db.prepare('UPDATE attempts SET is_practice = 1 WHERE id = ?').run(id)
  getSession(db, id).questions.forEach((q, i) => {
    const right = db.prepare('SELECT id FROM options WHERE question_id = ? AND is_correct = 1').pluck().all(q.id) as number[]
    const other = q.options.map((o) => o.id).filter((o) => !right.includes(o))
    saveAnswer(db, { attemptId: id, questionId: q.id, selected: wrong.includes(i) ? [other[0]] : right })
  })
  db.prepare('UPDATE responses SET time_spent_seconds = ? WHERE attempt_id = ?').run((minutes * 60) / 12, id)
  submitAttempt(db, id, dec(day, 13).toISOString())
  db.prepare('UPDATE attempts SET started_at = ?, duration_seconds = ? WHERE id = ?').run(dec(day).toISOString(), minutes * 60, id)
  return id
}

describe('study numbers', () => {
  it('counts days in a row up to today, or up to yesterday before studying today', () => {
    const days = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08', '2026-12-09'])
    expect(streaks(days, dec(9))).toEqual({ streak: 2, longest: 3 })
    expect(streaks(days, dec(10))).toEqual({ streak: 2, longest: 3 })
    expect(streaks(days, dec(11))).toEqual({ streak: 0, longest: 3 })
    expect(streaks(new Set(), dec(11))).toEqual({ streak: 0, longest: 0 })
  })

  it('starts with every question untried and nothing to measure', () => {
    const { db } = freshDb()
    const { moduleId } = seedQuiz(db)
    const s = studyStats(db, moduleId, dec(10))
    expect(s.coverage).toEqual({ seen: 0, questions: 12, topicsSeen: 0, topics: 4 })
    expect(s.mastery).toEqual({ secure: 0, learning: 0, shaky: 0, unseen: 12 })
    expect(s.time.all).toBe(0)
    expect(s.days).toMatchObject({ active: 0, streak: 0, today: false, lastAt: null })
    expect(s.effect.accuracy).toBeNull()
    expect(s.effect.firstTry).toEqual({ percent: null, of: 0 })
    expect(s.effect.improvement).toEqual({ points: null, quizzes: 0 })
    expect(s.modules).toEqual([])
  })

  it('measures how much was studied and how well it stuck', () => {
    const { db } = freshDb()
    const { moduleId, quizId } = seedQuiz(db)
    // Dec 1: two wrong. Dec 10, nine days later: all right. Dec 11: a practice run, one wrong.
    take(db, quizId, 1, 20, [0, 4])
    take(db, quizId, 10, 15)
    take(db, quizId, 11, 10, [2], true)
    const s = studyStats(db, moduleId, dec(11, 18))

    // Quantity.
    expect(s.time).toEqual({ today: 600, week: 1500, month: 2700, all: 2700, perActiveDay: 900 })
    expect(s.days).toMatchObject({ active: 3, streak: 2, longest: 2, today: true })
    expect(s.volume).toMatchObject({ answered: 36, answeredWeek: 24, quizzes: 2, practice: 1, sets: 0 })
    expect(s.coverage).toEqual({ seen: 12, questions: 12, topicsSeen: 4, topics: 4 })

    // How well: first time 10 of 12 right; both mistakes put right next time; the ten right
    // answers still right nine days later; question 3 slipped in practice.
    expect(s.effect.firstTry).toEqual({ percent: 83.3, of: 12 })
    expect(s.effect.fixed).toEqual({ percent: 100, of: 2 })
    expect(s.effect.kept).toEqual({ percent: 100, of: 10 })
    expect(s.effect.improvement.quizzes).toBe(1)
    expect(s.effect.improvement.points).toBeGreaterThan(0)
    expect(s.effect.secondsPerQuestion).toBeCloseTo(75, 0)
    expect(s.effect.marksPerHour).toBeGreaterThan(0)
    // Right three times running (a week before the next review): secure. Twice: learning.
    expect(s.mastery.shaky).toBe(1)
    expect(s.mastery.secure + s.mastery.learning + s.mastery.shaky).toBe(12)
    expect(s.mastery.secure).toBeGreaterThan(0)
    expect(s.effect.firstAnswer.of).toBeGreaterThan(0)
    expect(s.effect.changedAnswer).toEqual({ percent: null, of: 0 })
  })

  it('gives every module a row to compare them, and the totals add up', () => {
    const { db } = freshDb()
    const a = seedQuiz(db, undefined, 'Logic')
    const b = seedQuiz(db, undefined, 'Logic again')
    take(db, a.quizId, 9, 30)
    take(db, b.quizId, 10, 10, [1, 2, 3])
    const all = studyStats(db, null, dec(10, 18))
    expect(all.modules).toHaveLength(2)
    expect(all.modules.map((m) => m.seconds).sort()).toEqual([1800, 600].sort())
    expect(all.time.all).toBe(2400)
    expect(all.coverage.questions).toBe(24)
    expect(all.modules.find((m) => m.moduleId === a.moduleId)?.accuracy).toBe(100)
    expect(all.modules.find((m) => m.moduleId === b.moduleId)?.accuracy).toBeLessThan(100)
    // Archived modules drop out of the totals.
    db.prepare('UPDATE modules SET archived_at = ? WHERE id = ?').run(dec(10).toISOString(), b.moduleId)
    expect(studyStats(db, null, dec(10, 18)).time.all).toBe(1800)
  })
})
