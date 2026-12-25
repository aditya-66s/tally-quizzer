import { afterEach, describe, expect, it } from 'vitest'
import { cramStatus, nextCramRound, startCram } from '../../src/main/services/cram'
import * as attempts from '../../src/main/services/attempts'
import { cramLabel, cramSecondsLeft } from '../../src/shared/cram'
import type { DB } from '../../src/main/db/connection'
import { csv, freshDb, seedQuiz } from './helpers'

let open: DB[] = []
afterEach(() => {
  for (const d of open) d.close()
  open = []
})

function setup(n = 12): { db: DB; moduleId: number } {
  const { db } = freshDb()
  open.push(db)
  const rows = Array.from({ length: n }, (_, i) => [`Q${i + 1}`, 'right', 'wrong', '', '', '', 'single', 'A', '1', '', i % 2 ? 'Odd' : 'Even'])
  const { moduleId } = seedQuiz(db, csv(rows), 'Bank')
  return { db, moduleId }
}

/** Answer a round: the prompts listed wrong, the rest right. */
function answer(db: DB, attemptId: number, wrong: string[]): void {
  const s = attempts.getSession(db, attemptId)
  for (const q of s.questions) {
    const pick = q.options.find((o) => o.text === (wrong.includes(q.prompt) ? 'wrong' : 'right'))!
    attempts.saveAnswer(db, { attemptId, questionId: q.id, selected: [pick.id] })
  }
  attempts.submitAttempt(db, attemptId)
}

const prompts = (db: DB, id: number): string[] => attempts.getSession(db, id).questions.map((q) => q.prompt)

describe('cram', () => {
  it('rounds of eight; what you miss comes back first until it is right; the clock is the wall clock', () => {
    const { db, moduleId } = setup()
    const now = new Date()
    const first = startCram(db, { moduleId, minutes: 20, topics: [], replaceInProgress: false }, Math.random, now)
    const r1 = prompts(db, first)
    expect(r1).toHaveLength(8)
    expect(attempts.getSession(db, first).settings).toMatchObject({ practice: true, feedback: 'each', cram: { round: 1, minutes: 20 } })
    // Asking again before finishing returns the same round.
    expect(nextCramRound(db, first)).toBe(first)
    answer(db, first, [r1[0], r1[3]])

    let s = cramStatus(db, first)
    expect(s).toMatchObject({ asked: 8, more: true, rounds: [{ right: 6, questions: 8 }] })
    expect(s.stillWeak.map((x) => x.prompt)).toEqual([r1[0], r1[3]])
    expect(s.secondsLeft).toBeGreaterThan(19 * 60)

    const second = nextCramRound(db, first)
    const r2 = prompts(db, second)
    expect(r2.slice(0, 2)).toEqual([r1[0], r1[3]])
    expect(r2).toHaveLength(6) // the 2 missed, then the 4 not yet asked
    expect(attempts.getSession(db, second).settings.cram?.round).toBe(2)
    answer(db, second, [])

    s = cramStatus(db, second)
    expect(s.fixed.map((x) => x.prompt).sort()).toEqual([r1[0], r1[3]].sort())
    expect(s.stillWeak).toEqual([])
    expect(s.more).toBe(false)
    expect(() => nextCramRound(db, second)).toThrow(/nothing left/)
  })

  it('stops when time is up, and keeps to the topics chosen', () => {
    const { db, moduleId } = setup()
    const past = new Date(Date.now() - 30 * 60_000)
    const id = startCram(db, { moduleId, minutes: 10, topics: ['Odd'], replaceInProgress: false }, Math.random, past)
    expect(prompts(db, id).every((p) => Number(p.slice(1)) % 2 === 0)).toBe(true) // Q2, Q4… are the odd-indexed rows
    answer(db, id, [])
    expect(cramStatus(db, id)).toMatchObject({ secondsLeft: 0, more: false })
    expect(() => nextCramRound(db, id)).toThrow(/Time is up/)
  })

  it('labels and clock', () => {
    expect(cramLabel({ round: 2, topics: [] })).toBe('Cram, round 2')
    expect(cramLabel({ round: 1, topics: ['A', 'B', 'C', 'D'] })).toBe('Cram, round 1 · A, B and 2 more')
    expect(cramSecondsLeft({ endsAt: new Date(10_000).toISOString() }, new Date(4_500))).toBe(6)
    expect(cramSecondsLeft({ endsAt: new Date(10_000).toISOString() }, new Date(20_000))).toBe(0)
  })
})
