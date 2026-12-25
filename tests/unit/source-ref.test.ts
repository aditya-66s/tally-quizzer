import { describe, expect, it } from 'vitest'
import { makeWithClaudePrompt, matchMaterial, onlyPageOf, parseSource, splitPages } from '../../src/shared/sourceRef'

const mats = [
  { id: 1, label: 'Week 3 slides', filename: 'week3_slides.pdf' },
  { id: 2, label: 'Lecture 4 Respiration', filename: 'Lecture 4 Respiration.pdf' },
  { id: 3, label: 'Notes', filename: 'notes.md' },
  { id: 4, label: 'Notes', filename: 'notes-2.md' }
]

describe('question sources', () => {
  it('reads a material and a page', () => {
    expect(parseSource('Week 3 slides, p. 12')).toEqual({ name: 'Week 3 slides', page: 12 })
    expect(parseSource('lecture4.pdf page 7')).toEqual({ name: 'lecture4.pdf', page: 7 })
    expect(parseSource('Slides L2 (slide 5)')).toEqual({ name: 'Slides L2', page: 5 })
    expect(parseSource('Week 3 slides pp. 4-6')).toEqual({ name: 'Week 3 slides', page: 4 })
    expect(parseSource('2023 Q2')).toEqual({ name: '2023 Q2', page: null })
    expect(parseSource('')).toBeNull()
    expect(parseSource(null)).toBeNull()
  })

  it('links only a clear match, so other sources change nothing', () => {
    expect(matchMaterial(parseSource('Week 3 slides, p. 2'), mats)?.id).toBe(1)
    expect(matchMaterial(parseSource('week3_slides.pdf p2'), mats)?.id).toBe(1)
    expect(matchMaterial(parseSource('Week 3 slides, p. 2'), [{ id: 9, label: 'Week3 slides', filename: 'week3_slides.pdf' }])?.id).toBe(9)
    expect(matchMaterial(parseSource('Lecture 4 Respiration, slide 9'), mats)?.id).toBe(2)
    // Named inside a longer source, when only one material fits.
    expect(matchMaterial(parseSource('From Lecture 4 Respiration handout p. 3'), mats)?.id).toBe(2)
    // A past paper, or a name two materials share: no link.
    expect(matchMaterial(parseSource('2023 Q2'), mats)).toBeNull()
    expect(matchMaterial(parseSource('Sample paper Q1'), mats)).toBeNull()
    expect(matchMaterial(parseSource('Notes p. 2'), mats)).toBeNull()
    expect(matchMaterial(parseSource('Week 3 slides'), [])).toBeNull()
  })

  it("splits a material's text into its pages", () => {
    expect(splitPages('[Page 1]\nOne\n\n[Page 2]\nTwo')).toEqual({ word: 'Page', pages: ['One', 'Two'] })
    expect(splitPages('[Slide 1]\nA\n[Slide 2]\n')).toEqual({ word: 'Slide', pages: ['A', ''] })
    expect(splitPages('Just text')).toEqual({ word: null, pages: ['Just text'] })
  })

  it('Quiz me on this page uses that page alone', () => {
    const src = { name: 'Week 3 slides (w3.pdf)', kind: 'pdf', chars: 40, text: '[Page 1]\nOne\n\n[Page 2]\nActive sites\n\n[Page 3]\n' }
    expect(onlyPageOf(src, 2)).toEqual({ name: 'Week 3 slides (w3.pdf), page 2', kind: 'pdf', chars: 12, text: 'Active sites' })
    expect(onlyPageOf(src, 3)).toBeNull()
    expect(onlyPageOf(src, 9)).toBeNull()
    expect(onlyPageOf({ ...src, text: 'No pages' }, 1)).toBeNull()
    const p = makeWithClaudePrompt({ moduleName: 'Biochem', count: 10, format: 'choice', materials: ['Week 3 slides'], page: 2 })
    expect(p).toBe(
      'Use Tally to make a 10-question multiple-choice quiz for Biochem from page 2 of “Week 3 slides” only (the text after [Page 2] or [Slide 2] and before the next one). Save it to Tally when it’s ready.'
    )
    expect(makeWithClaudePrompt({ moduleName: 'B', count: 8, format: 'mixed', materials: ['A', 'C'], page: 2 })).toBe(
      'Use Tally to make a 8-question mixed quiz for B from “A”, “C”. Include about 2 written questions with mark schemes. Save it to Tally when it’s ready.'
    )
  })
})

describe('what Claude is asked to write in source', () => {
  it('the examples it is given are sources Tally links', async () => {
    const { FULL_EXAMPLE, FULL_COLUMNS } = await import('../../src/shared/prompts')
    const { QUIZ_CSV_GUIDE, QUIZ_FORMAT_GUIDE } = await import('../../src/main/mcp/guides')
    const lectures = [
      { id: 1, label: 'Lecture 4', filename: 'lecture4.pdf' },
      { id: 2, label: 'Lecture 2', filename: 'L2 logic.pdf' }
    ]
    expect(matchMaterial(parseSource('Lecture 4, slide 12'), lectures)?.id).toBe(1)
    expect(parseSource('Lecture 4, slide 12')?.page).toBe(12)
    expect(FULL_EXAMPLE).toContain('"Lecture 4, slide 12"')
    expect(FULL_COLUMNS).toMatch(/Week 3 slides, p\. 12/)
    for (const g of [QUIZ_CSV_GUIDE, QUIZ_FORMAT_GUIDE]) expect(g).toMatch(/\[Page N\] or \[Slide N\]/)
  })
})
