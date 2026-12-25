import type { CramInfo } from './types'

// Cram: short rounds against the clock, the questions you most need first. What you miss comes
// back in the next round until you get it right.

/** Questions in a round; a group at the end can take it a question or two over. */
export const CRAM_ROUND = 8

/** The session lengths offered, in minutes. */
export const CRAM_MINUTES = [10, 20, 30, 45, 60] as const

/** Seconds left in the session, by the clock on the wall: time away counts, as it would before an exam. */
export function cramSecondsLeft(cram: Pick<CramInfo, 'endsAt'>, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((Date.parse(cram.endsAt) - now.getTime()) / 1000))
}

/** A round's name, as the history and the quiz bar show it: "Cram, round 2 · Loops, Lists". */
export function cramLabel(cram: Pick<CramInfo, 'round' | 'topics'>): string {
  const more = cram.topics.length - 2
  const topics = cram.topics.slice(0, 2).join(', ') + (more > 0 ? ` and ${more} more` : '')
  return topics ? `Cram, round ${cram.round} · ${topics}` : `Cram, round ${cram.round}`
}
