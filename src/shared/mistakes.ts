import type { ReviewQuestion } from './types'

/** Whether a question in a result has a mistake for Claude to explain: marked, and not full marks. */
export const canExplain = (q: Pick<ReviewQuestion, 'isCorrect' | 'written' | 'marksAwarded' | 'marks'>): boolean =>
  !q.isCorrect && !(q.written && !q.written.marking) && q.marksAwarded < q.marks
