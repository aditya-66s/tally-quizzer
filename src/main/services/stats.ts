import type { DB } from '../db/connection'
import { percentage } from '../marking'
import { BOX_DAYS, scheduleFor } from '../../shared/study'
import type { ModuleColour, ModuleStudyRow, QuestionHistoryEntry, Rate, StudyNumbers, StudyStats } from '../../shared/types'
import { candidates, historyByKey } from './study'

// How much you study and how well it is working: for one module, or for every module together
// with a row each to compare them. Worked out from saved attempts, so it syncs with them.

const DAY = 86_400_000
/** A right answer counts as kept when it is still right this long after. */
const KEPT_AFTER_DAYS = 7
/** In review box 3 or above, the next review is a week or more away. */
const SECURE_BOX = BOX_DAYS.indexOf(7)

const r1 = (n: number): number => Math.round(n * 10) / 10

function localDate(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const dayBefore = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d - 1))
}

function rate(hits: number, of: number): Rate {
  return { percent: of > 0 ? r1((hits / of) * 100) : null, of }
}

/** Days in a row ending today, or ending yesterday when there has been no study yet today. */
export function streaks(days: ReadonlySet<string>, now: Date): { streak: number; longest: number } {
  let streak = 0
  let day = localDate(now)
  if (!days.has(day)) day = dayBefore(day)
  while (days.has(day)) {
    streak++
    day = dayBefore(day)
  }
  let longest = 0
  for (const d of days) {
    if (days.has(dayBefore(d))) continue
    let n = 0
    let cur = d
    while (days.has(cur)) {
      n++
      const [y, m, dd] = cur.split('-').map(Number)
      cur = localDate(new Date(y, m - 1, dd + 1))
    }
    longest = Math.max(longest, n)
  }
  return { streak, longest }
}

/** Where a module's current questions stand, from each one's answers so far. */
function questionNumbers(db: DB, moduleId: number, now: Date) {
  const pool = candidates(db, moduleId)
  const history = historyByKey(db, moduleId, now)
  const mastery = { secure: 0, learning: 0, shaky: 0, unseen: 0 }
  let due = 0
  const topics = new Set<string>()
  const topicsSeen = new Set<string>()
  for (const q of pool) {
    const h = history.get(q.key) ?? []
    const topic = q.topic?.trim().toLowerCase()
    if (topic) topics.add(topic)
    if (!h.length) {
      mastery.unseen++
      continue
    }
    if (topic) topicsSeen.add(topic)
    const s = scheduleFor(h, now)
    if (s && s.overdueDays >= 0) due++
    if (!h[h.length - 1].isCorrect) mastery.shaky++
    else if ((s?.box ?? 0) >= SECURE_BOX) mastery.secure++
    else mastery.learning++
  }
  return {
    pool: pool.length,
    mastery,
    due,
    topics: topics.size,
    topicsSeen: topicsSeen.size,
    // Every question answered in the module, current or not, for the measures of learning.
    histories: [...history.values()]
  }
}

/** First-try, fixed-after-a-mistake and kept-after-a-week, over each question's answers in order. */
function learning(histories: readonly QuestionHistoryEntry[][]) {
  let first = 0
  let fixedOf = 0
  let fixed = 0
  let keptOf = 0
  let kept = 0
  for (const h of histories) {
    if (!h.length) continue
    if (h[0].isCorrect) first++
    for (let i = 1; i < h.length; i++) {
      const prev = h[i - 1]
      const next = h[i]
      if (!prev.isCorrect) {
        fixedOf++
        if (next.isCorrect) fixed++
      } else if (Date.parse(next.at) - Date.parse(prev.at) >= KEPT_AFTER_DAYS * DAY) {
        keptOf++
        if (next.isCorrect) kept++
      }
    }
  }
  const met = histories.filter((h) => h.length > 0).length
  return { firstTry: rate(first, met), fixed: rate(fixed, fixedOf), kept: rate(kept, keptOf) }
}

interface AttemptRow {
  module_id: number
  kind: string
  status: string
  is_practice: number
  started_at: string
  submitted_at: string | null
  duration_seconds: number
  marks_awarded: number | null
}

interface ResponseRow {
  module_id: number
  type: string
  marks: number
  awarded: number
  correct: number
  seconds: number
  changes: number
  answered: number
  submitted_at: string
}

/** The numbers for a set of attempts and answers, and the questions of the modules they belong to. */
function numbers(attempts: AttemptRow[], responses: ResponseRow[], questions: ReturnType<typeof questionNumbers>[], quizScores: Map<number, number[]>, now: Date): StudyNumbers {
  const today = localDate(now)
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const time = { today: 0, week: 0, month: 0, all: 0 }
  const active = new Set<string>()
  let lastAt: string | null = null
  let marks = 0
  let quizzes = 0
  let practice = 0
  let sets = 0
  let finishedSeconds = 0
  for (const a of attempts) {
    const started = new Date(a.started_at)
    const t = started.getTime()
    const secs = a.duration_seconds
    time.all += secs
    if (t >= monday) time.week += secs
    if (t >= monthStart) time.month += secs
    if (localDate(started) === today) time.today += secs
    if (secs > 0 || a.status === 'submitted') {
      active.add(localDate(started))
      const at = a.submitted_at ?? a.started_at
      if (!lastAt || at > lastAt) lastAt = at
    }
    if (a.status !== 'submitted') continue
    marks += a.marks_awarded ?? 0
    finishedSeconds += secs
    if (a.kind === 'bank') sets++
    else if (a.is_practice) practice++
    else quizzes++
  }
  const last30Start = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29))
  const { streak, longest } = streaks(active, now)

  let awarded = 0
  let available = 0
  const window = { now: [0, 0], prev: [0, 0] }
  let answered = 0
  let answeredWeek = 0
  let secondsAnswered = 0
  const changed = [0, 0]
  const firstAnswer = [0, 0]
  for (const r of responses) {
    awarded += r.awarded
    available += r.marks
    const age = now.getTime() - Date.parse(r.submitted_at)
    const w = age < 30 * DAY ? window.now : age < 60 * DAY ? window.prev : null
    if (w) {
      w[0] += r.awarded
      w[1] += r.marks
    }
    if (!r.answered) continue
    answered++
    secondsAnswered += r.seconds
    if (Date.parse(r.submitted_at) >= monday) answeredWeek++
    // On select-all questions every extra tick counts as a change, so only choose-one says
    // whether changing your mind helped.
    if (r.type === 'single') {
      const bucket = r.changes > 0 ? changed : firstAnswer
      bucket[1]++
      if (r.correct) bucket[0]++
    }
  }

  const improvements = [...quizScores.values()].filter((s) => s.length >= 2).map((s) => s[s.length - 1] - s[0])
  const mastery = { secure: 0, learning: 0, shaky: 0, unseen: 0 }
  let pool = 0
  let topics = 0
  let topicsSeen = 0
  for (const q of questions) {
    pool += q.pool
    topics += q.topics
    topicsSeen += q.topicsSeen
    mastery.secure += q.mastery.secure
    mastery.learning += q.mastery.learning
    mastery.shaky += q.mastery.shaky
    mastery.unseen += q.mastery.unseen
  }
  const learnt = learning(questions.flatMap((q) => q.histories))

  return {
    time: {
      today: Math.round(time.today),
      week: Math.round(time.week),
      month: Math.round(time.month),
      all: Math.round(time.all),
      perActiveDay: active.size ? Math.round(time.all / active.size) : null
    },
    days: {
      active: active.size,
      last30: [...active].filter((d) => d >= last30Start).length,
      streak,
      longest,
      today: active.has(today),
      lastAt
    },
    volume: { answered, answeredWeek, quizzes, practice, sets, marks: r1(marks) },
    coverage: { seen: pool - mastery.unseen, questions: pool, topicsSeen, topics },
    mastery,
    effect: {
      accuracy: available > 0 ? percentage(awarded, available) : null,
      accuracy30: window.now[1] > 0 ? percentage(window.now[0], window.now[1]) : null,
      accuracyPrev30: window.prev[1] > 0 ? percentage(window.prev[0], window.prev[1]) : null,
      ...learnt,
      improvement: {
        points: improvements.length ? r1(improvements.reduce((a, b) => a + b, 0) / improvements.length) : null,
        quizzes: improvements.length
      },
      // Too little time makes a rate per hour meaningless.
      marksPerHour: finishedSeconds >= 600 ? r1(marks / (finishedSeconds / 3600)) : null,
      secondsPerQuestion: answered ? r1(secondsAnswered / answered) : null,
      changedAnswer: rate(changed[0], changed[1]),
      firstAnswer: rate(firstAnswer[0], firstAnswer[1])
    }
  }
}

/** Study numbers for one module, or for all of them (archived ones left out) with a row each. */
export function studyStats(db: DB, moduleId: number | null, now: Date = new Date()): StudyStats {
  const scope = `q.archived_at IS NULL AND (@moduleId IS NULL OR m.id = @moduleId) AND (@moduleId IS NOT NULL OR m.archived_at IS NULL)`
  const attempts = db
    .prepare(
      `SELECT m.id AS module_id, q.kind, a.status, a.is_practice, a.started_at, a.submitted_at, a.duration_seconds, a.marks_awarded
       FROM attempts a JOIN quizzes q ON q.id = a.quiz_id JOIN modules m ON m.id = q.module_id
       WHERE ${scope} AND a.started_at <= @now`
    )
    .all({ moduleId, now: now.toISOString() }) as AttemptRow[]
  const responses = db
    .prepare(
      `SELECT m.id AS module_id, qu.type, qu.marks, COALESCE(r.marks_awarded, 0) AS awarded, COALESCE(r.is_correct, 0) AS correct,
              r.time_spent_seconds AS seconds, r.answer_changes AS changes, a.submitted_at,
              (r.answered_at IS NOT NULL OR r.selected_option_ids_json <> '[]') AS answered
       FROM responses r JOIN attempts a ON a.id = r.attempt_id JOIN questions qu ON qu.id = r.question_id
       JOIN quizzes q ON q.id = a.quiz_id JOIN modules m ON m.id = q.module_id
       WHERE ${scope} AND a.status = 'submitted' AND a.submitted_at <= @now
         AND NOT (qu.type = 'written' AND r.marking_json IS NULL)`
    )
    .all({ moduleId, now: now.toISOString() }) as ResponseRow[]
  // Official scores per quiz, oldest first, for how much each quiz improved.
  const scores = db
    .prepare(
      `SELECT m.id AS module_id, q.id AS quiz_id, a.percentage FROM attempts a
       JOIN quizzes q ON q.id = a.quiz_id JOIN modules m ON m.id = q.module_id
       WHERE ${scope} AND q.kind = 'quiz' AND a.status = 'submitted' AND a.is_practice = 0 AND a.submitted_at <= @now
       ORDER BY a.submitted_at, a.id`
    )
    .all({ moduleId, now: now.toISOString() }) as { module_id: number; quiz_id: number; percentage: number }[]
  const modules = (
    db
      .prepare(`SELECT id, name, colour FROM modules m WHERE (@moduleId IS NULL AND m.archived_at IS NULL) OR m.id = @moduleId ORDER BY m.name COLLATE NOCASE`)
      .all({ moduleId }) as { id: number; name: string; colour: ModuleColour }[]
  ).map((m) => ({ ...m, questions: questionNumbers(db, m.id, now) }))

  const scoresByQuiz = (forModule: number | null): Map<number, number[]> => {
    const out = new Map<number, number[]>()
    for (const s of scores) {
      if (forModule !== null && s.module_id !== forModule) continue
      out.set(s.quiz_id, [...(out.get(s.quiz_id) ?? []), s.percentage])
    }
    return out
  }

  const all = numbers(attempts, responses, modules.map((m) => m.questions), scoresByQuiz(null), now)
  const rows: ModuleStudyRow[] =
    moduleId !== null
      ? []
      : modules.map((m) => {
          const n = numbers(
            attempts.filter((a) => a.module_id === m.id),
            responses.filter((r) => r.module_id === m.id),
            [m.questions],
            scoresByQuiz(m.id),
            now
          )
          return {
            moduleId: m.id,
            name: m.name,
            colour: m.colour,
            seconds: n.time.all,
            secondsWeek: n.time.week,
            answered: n.volume.answered,
            accuracy: n.effect.accuracy,
            questions: n.coverage.questions,
            seen: n.coverage.seen,
            secure: n.mastery.secure,
            due: m.questions.due,
            lastAt: n.days.lastAt
          }
        })
  return { ...all, modules: rows }
}
