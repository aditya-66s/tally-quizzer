import { randomUUID } from 'node:crypto'
import type { DB } from '../db/connection'
import { CRAM_ROUND, cramLabel, cramSecondsLeft } from '../../shared/cram'
import { matchesFilter, scheduleFor, weakestFirst } from '../../shared/study'
import type { AttemptSettings, CramInfo, CramRequest, CramStatus } from '../../shared/types'
import { createAttempt } from './attempts'
import { UserError } from './rows'
import { bankQuiz, candidates, historyByKey, takeWithGroups, type Candidate } from './study'

// A cram session is only its rounds: practice attempts whose settings carry the same cram id. So
// it survives a restart and syncs like any attempt, and everything here is worked out from them.

interface Asked {
  key: string
  prompt: string
  topic: string | null
  right: boolean
  /** Not right at some point in this session. */
  missed: boolean
}

interface Session {
  moduleId: number
  moduleName: string
  archived: boolean
  cram: CramInfo
  rounds: CramStatus['rounds']
  /** By their latest answer, the longest ago first. */
  asked: Asked[]
  inProgressAttemptId: number | null
}

function load(db: DB, attemptId: number): Session {
  const a = db
    .prepare(
      `SELECT a.settings_json, m.id AS moduleId, m.name AS moduleName, m.archived_at AS archivedAt
       FROM attempts a JOIN quizzes q ON q.id = a.quiz_id JOIN modules m ON m.id = q.module_id WHERE a.id = ?`
    )
    .get(attemptId) as { settings_json: string; moduleId: number; moduleName: string; archivedAt: string | null } | undefined
  if (!a) throw new UserError('That attempt no longer exists.', 'NOT_FOUND')
  const own = (JSON.parse(a.settings_json) as AttemptSettings).cram
  if (!own) throw new UserError('That attempt is not a cram round.')
  const rounds = (
    db
      .prepare(
        `SELECT a.id AS attemptId, a.status, a.settings_json FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
         WHERE q.module_id = ? AND a.status != 'abandoned' AND json_extract(a.settings_json, '$.cram.id') = ?
         ORDER BY json_extract(a.settings_json, '$.cram.round'), a.id`
      )
      .all(a.moduleId, own.id) as { attemptId: number; status: string; settings_json: string }[]
  ).map((r) => ({ ...r, cram: (JSON.parse(r.settings_json) as AttemptSettings).cram! }))
  const answers = db.prepare(
    `SELECT COALESCE(qu.qkey, 'q' || qu.id) AS key, qu.prompt, qu.topic, COALESCE(r.is_correct, 0) AS correct
     FROM responses r JOIN questions qu ON qu.id = r.question_id WHERE r.attempt_id = ? ORDER BY r.display_position`
  )
  const asked = new Map<string, Asked>()
  const done: CramStatus['rounds'] = []
  for (const r of rounds.filter((x) => x.status === 'submitted')) {
    const rows = answers.all(r.attemptId) as { key: string; prompt: string; topic: string | null; correct: number }[]
    done.push({ attemptId: r.attemptId, right: rows.filter((x) => x.correct === 1).length, questions: rows.length })
    for (const x of rows) {
      const right = x.correct === 1
      const missed = !right || (asked.get(x.key)?.missed ?? false)
      asked.delete(x.key)
      asked.set(x.key, { key: x.key, prompt: x.prompt, topic: x.topic, right, missed })
    }
  }
  return {
    moduleId: a.moduleId,
    moduleName: a.moduleName,
    archived: !!a.archivedAt,
    cram: rounds.reduce((c, r) => (r.cram.round > c.round ? r.cram : c), own),
    rounds: done,
    asked: [...asked.values()],
    inProgressAttemptId: rounds.filter((r) => r.status === 'in_progress').at(-1)?.attemptId ?? null
  }
}

/**
 * What cram can ask: a written answer needs marking before anyone knows if it is right, so those
 * stay out, with any group they belong to.
 */
function askable(pool: Candidate[]): Candidate[] {
  const written = new Set(pool.filter((q) => q.type === 'written' && q.group).map((q) => q.group))
  return pool.filter((q) => q.type !== 'written' && !(q.group && written.has(q.group)))
}

/** The next round: what was missed and isn't right yet, then the weakest not yet asked in this session. */
function pick(db: DB, moduleId: number, topics: string[], asked: Asked[]): Candidate[] {
  const pool = askable(candidates(db, moduleId))
  const byKey = new Map(pool.map((q) => [q.key, q]))
  const again = asked.filter((x) => !x.right).flatMap((x) => byKey.get(x.key) ?? [])
  const seen = new Set(asked.map((x) => x.key))
  const history = historyByKey(db, moduleId)
  const fresh = weakestFirst(
    pool
      .filter((q) => !seen.has(q.key) && matchesFilter(q, { topics, sources: [], traps: [] }))
      .map((q) => ({ q, history: history.get(q.key) ?? [], schedule: scheduleFor(history.get(q.key) ?? []) }))
  )
  return takeWithGroups([...again, ...fresh.map((x) => x.q)], pool, CRAM_ROUND)
}

function createRound(db: DB, moduleId: number, picked: Candidate[], cram: CramInfo, replaceInProgress: boolean, random: () => number): number {
  const settings: AttemptSettings = {
    shuffleQuestions: false,
    shuffleOptions: true,
    feedback: 'each',
    timeLimitMinutes: null,
    marking: 'strict',
    timeWarning: false,
    practice: true,
    warnUnanswered: null,
    paceSeconds: null,
    showPace: false,
    set: { kind: 'review', label: cramLabel(cram), quizId: null },
    cram
  }
  const bank = bankQuiz(db, moduleId)
  return createAttempt(db, { quizId: bank.quizId, versionId: bank.versionId, isPractice: true, parentId: null, settings, questionIds: picked.map((q) => q.id), replaceInProgress }, random)
}

/** Start a session with its first round; returns that round's attempt. */
export function startCram(db: DB, req: CramRequest, random: () => number = Math.random, now: Date = new Date()): number {
  const mod = db.prepare('SELECT archived_at FROM modules WHERE id = ?').get(req.moduleId) as { archived_at: string | null } | undefined
  if (!mod) throw new UserError('That module no longer exists.', 'NOT_FOUND')
  if (mod.archived_at) throw new UserError('Restore this module from the archive before practising it.')
  const minutes = Math.max(1, Math.min(180, Math.round(req.minutes)))
  const picked = pick(db, req.moduleId, req.topics, [])
  if (picked.length === 0) {
    const pool = candidates(db, req.moduleId)
    if (pool.length === 0) throw new UserError('There are no questions here yet. Add a quiz to this module first.')
    if (!pool.some((q) => matchesFilter(q, { topics: req.topics, sources: [], traps: [] }))) throw new UserError('No questions match those topics. Choose others, or none for the whole module.')
    throw new UserError('Every question here is a written one (or shares a passage with one). Those need marking, so cram leaves them out. Take the quiz itself instead.')
  }
  const cram: CramInfo = { id: randomUUID(), round: 1, minutes, endsAt: new Date(now.getTime() + minutes * 60_000).toISOString(), topics: req.topics }
  return createRound(db, req.moduleId, picked, cram, req.replaceInProgress, random)
}

/** The next round; an unfinished one is returned as it is. */
export function nextCramRound(db: DB, attemptId: number, random: () => number = Math.random, now: Date = new Date()): number {
  const s = load(db, attemptId)
  if (s.inProgressAttemptId !== null) return s.inProgressAttemptId
  if (s.archived) throw new UserError('Restore this module from the archive before practising it.')
  if (cramSecondsLeft(s.cram, now) === 0) throw new UserError('Time is up for this cram session. Start another to carry on.')
  const picked = pick(db, s.moduleId, s.cram.topics, s.asked)
  if (picked.length === 0) throw new UserError('You have got every question right, so there is nothing left to ask in this session.')
  try {
    return createRound(db, s.moduleId, picked, { ...s.cram, round: s.rounds.length + 1 }, false, random)
  } catch (e) {
    if (e instanceof UserError && e.code === 'IN_PROGRESS') {
      throw new UserError('You have another unfinished practice set in this module. Finish or discard it from the dashboard, then carry on here.', 'IN_PROGRESS')
    }
    throw e
  }
}

/** Where a session stands, from any of its rounds. */
export function cramStatus(db: DB, attemptId: number, now: Date = new Date()): CramStatus {
  const s = load(db, attemptId)
  const left = cramSecondsLeft(s.cram, now)
  const brief = ({ key, prompt, topic }: Asked): CramStatus['fixed'][number] => ({ key, prompt, topic })
  return {
    moduleId: s.moduleId,
    moduleName: s.moduleName,
    cram: s.cram,
    secondsLeft: left,
    asked: s.asked.length,
    fixed: s.asked.filter((x) => x.missed && x.right).map(brief),
    stillWeak: s.asked.filter((x) => !x.right).map(brief),
    rounds: s.rounds,
    more: left > 0 && !s.archived && pick(db, s.moduleId, s.cram.topics, s.asked).length > 0,
    inProgressAttemptId: s.inProgressAttemptId
  }
}
