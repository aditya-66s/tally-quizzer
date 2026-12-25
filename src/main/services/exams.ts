import type { DB } from '../db/connection'
import { masteryOf, scheduleFor } from '../../shared/study'
import type { ExamCountdown, ModuleRow } from '../../shared/types'
import { getModule, listModules } from './modules'
import { isDate, setModuleSettings } from './quizSettings'
import { UserError } from './rows'
import { candidates, historyByKey } from './study'

// Exam dates. They only inform: a countdown and how much is left to learn. Nothing is planned,
// held back or locked because of one. The date is kept in the module's settings, so it syncs.

/** Timed answers needed before estimating how long the rest will take. */
const MIN_TIMED = 5

/** Calendar days from today to a YYYY-MM-DD day, on this computer's clock: 0 on the day. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const [y, m, d] = date.split('-').map(Number)
  // Both as UTC midnights, so a clock change in between doesn't shift the count.
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000)
}

/** Your typical seconds an answer in a module (the median, so one left open over lunch doesn't count). */
function typicalSeconds(db: DB, moduleId: number): number | null {
  const times = db
    .prepare(
      `SELECT r.time_spent_seconds FROM responses r JOIN attempts a ON a.id = r.attempt_id JOIN quizzes q ON q.id = a.quiz_id
       WHERE q.module_id = ? AND a.status = 'submitted' AND r.answered_at IS NOT NULL AND r.time_spent_seconds > 0
       ORDER BY r.time_spent_seconds`
    )
    .pluck()
    .all(moduleId) as number[]
  if (times.length < MIN_TIMED) return null
  const mid = Math.floor(times.length / 2)
  return times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2
}

function countdownOf(db: DB, m: ModuleRow, date: string, now: Date): ExamCountdown {
  const pool = candidates(db, m.id)
  const history = historyByKey(db, m.id, now)
  const toGo = pool.filter((q) => {
    const h = history.get(q.key) ?? []
    return masteryOf(h, scheduleFor(h, now)) !== 'secure'
  }).length
  const each = typicalSeconds(db, m.id)
  return {
    moduleId: m.id,
    moduleName: m.name,
    moduleColour: m.colour,
    date,
    daysLeft: daysUntil(date, now),
    questions: pool.length,
    toGo,
    seconds: each === null ? null : Math.round(each * toGo)
  }
}

/** A module's exam, even once it has passed; null with no date. */
export function examOf(db: DB, moduleId: number, now: Date = new Date()): ExamCountdown | null {
  const m = getModule(db, moduleId)
  return m.settings.examDate ? countdownOf(db, m, m.settings.examDate, now) : null
}

/** Exams still to come (today's included) in modules not archived, soonest first. */
export function upcomingExams(db: DB, now: Date = new Date()): ExamCountdown[] {
  return listModules(db, false)
    .flatMap((m) => (m.settings.examDate && daysUntil(m.settings.examDate, now) >= 0 ? [countdownOf(db, m, m.settings.examDate, now)] : []))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.moduleName.localeCompare(b.moduleName))
}

/** Set, move or (null) clear a module's exam date. */
export function setExamDate(db: DB, moduleId: number, date: string | null, now: Date = new Date()): ExamCountdown | null {
  if (date !== null) {
    if (!isDate(date)) throw new UserError('Choose a date for the exam.')
    if (daysUntil(date, now) < 0) throw new UserError('That day has passed. Choose today or a later day.')
  }
  setModuleSettings(db, moduleId, { examDate: date })
  return examOf(db, moduleId, now)
}
