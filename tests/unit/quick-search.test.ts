import { afterEach, describe, expect, it } from 'vitest'
import { addMaterial } from '../../src/main/services/materials'
import { createModule } from '../../src/main/services/modules'
import { addNote } from '../../src/main/services/notes'
import { commitImport } from '../../src/main/services/quizzes'
import { queryWords, quickSearch, snippet } from '../../src/main/services/search'
import type { DB } from '../../src/main/db/connection'
import { freshDb } from './helpers'

let open: DB[] = []
afterEach(() => {
  for (const d of open) d.close()
  open = []
})

async function seeded(): Promise<{ d: DB; moduleId: number; materialId: number; quizId: number }> {
  const { db: d } = freshDb()
  open.push(d)
  const m = createModule(d, { name: 'Enzyme kinetics', colour: 'teal', code: 'BIO2', description: null })
  createModule(d, { name: 'Logic', colour: 'cobalt', code: null, description: null })
  const csv = 'question,option_a,option_b,type,correct,topic\nWhat does a competitive inhibitor bind?,The active site,The product,single,A,Inhibition\nWhat is Vmax?,Top speed,Bottom,single,A,Kinetics\n'
  const r = commitImport(d, { moduleId: m.id, filename: 'Inhibitors.csv', text: csv, title: 'Inhibitors quiz', mode: 'new', targetQuizId: null })
  const mat = await addMaterial(d, null, m.id, 'w3.md', new TextEncoder().encode('[Page 1]\nIntro\n\n[Page 2]\nMichaelis constant and competitive inhibition'), 'Week 3 slides')
  return { d, moduleId: m.id, materialId: mat.id, quizId: r.quizId }
}

describe('quick search', () => {
  it('finds modules, quizzes, questions and materials by every word, at the right page', async () => {
    const { d, moduleId, materialId, quizId } = await seeded()
    const kinds = (q: string): string[] => quickSearch(d, q).map((h) => `${h.kind}:${h.targetId}`)
    expect(kinds('enzyme')).toContain(`module:${moduleId}`)
    expect(kinds('inhibitors quiz')).toContain(`quiz:${quizId}`)
    expect(kinds('competitive inhibit')).toEqual(expect.arrayContaining([`question:${quizId}`, `material:${materialId}`]))
    const m = quickSearch(d, 'michaelis').find((h) => h.kind === 'material')!
    expect(m.page).toBe(2)
    expect(m.detail).toMatch(/^p\. 2 · Michaelis constant/)
    // Every word must match: no result has both "logic" and "michaelis".
    expect(quickSearch(d, 'logic michaelis')).toEqual([])
    expect(quickSearch(d, 'a')).toEqual([])
    // Wildcards are plain text.
    expect(quickSearch(d, '%%')).toEqual([])
  })

  it('finds your notes and opens their page', async () => {
    const { d, materialId } = await seeded()
    addNote(d, { materialId, page: 2, quote: 'Michaelis constant', rects: null, colour: 'yellow', note: 'Km is half Vmax concentration' })
    const n = quickSearch(d, 'half vmax').find((h) => h.kind === 'note')!
    expect(n).toMatchObject({ targetId: materialId, page: 2, title: 'Km is half Vmax concentration', detail: 'Week 3 slides · p. 2' })
  })

  it('cuts long text to the words around the match', () => {
    expect(queryWords('  Foo foo BAR ')).toEqual(['foo', 'bar'])
    const s = snippet(`${'x '.repeat(200)}needle ${'y '.repeat(200)}`, ['needle'])
    expect(s.startsWith('…')).toBe(true)
    expect(s.endsWith('…')).toBe(true)
    expect(s).toContain('needle')
  })
})
