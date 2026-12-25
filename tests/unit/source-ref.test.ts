import { describe, expect, it } from 'vitest'
import { matchMaterial, parseSource, splitPages } from '../../src/shared/sourceRef'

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
})
