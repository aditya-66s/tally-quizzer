import type { DB } from '../db/connection'
import { splitPages } from '../../shared/sourceRef'
import type { SearchHit } from '../../shared/types'

// Quick search (Ctrl+K): modules, quizzes, questions, materials and notes, by every word typed.

const PER_KIND = 6
const SNIPPET = 90

/** The words typed, without repeats; at most eight. */
export function queryWords(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8)
}

const like = (w: string): string => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/** SQL that every word appears in one of the columns, and its parameters. */
function allWords(columns: string[], words: string[]): { sql: string; args: string[] } {
  const parts = words.map(() => `(${columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`)
  return { sql: parts.join(' AND '), args: words.flatMap((w) => columns.map(() => like(w))) }
}

/** The words around the first word found, on one line. */
export function snippet(text: string, words: string[]): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const low = flat.toLowerCase()
  const at = Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0))
  if (!Number.isFinite(at)) return flat.slice(0, SNIPPET * 2)
  const from = Math.max(0, at - SNIPPET)
  return `${from > 0 ? '…' : ''}${flat.slice(from, at + SNIPPET)}${at + SNIPPET < flat.length ? '…' : ''}`
}

/** Where in a material the words are: the first page that has them all, or else the first word. */
function pageOf(text: string, words: string[]): { page: number | null; text: string } {
  const { word, pages } = splitPages(text)
  const low = pages.map((p) => p.toLowerCase())
  let i = low.findIndex((p) => words.every((w) => p.includes(w)))
  if (i < 0) i = low.findIndex((p) => words.some((w) => p.includes(w)))
  if (i < 0) return { page: null, text: '' }
  return { page: word ? i + 1 : null, text: pages[i] }
}

/** Ranks a title: starting with what was typed first, then containing all of it, then the rest. */
const rank = (title: string, q: string): number => {
  const t = title.toLowerCase()
  return t.startsWith(q) ? 0 : t.includes(q) ? 1 : 2
}

export function quickSearch(db: DB, text: string): SearchHit[] {
  const words = queryWords(text)
  if (words.length === 0 || words.every((w) => w.length < 2)) return []
  const q = text.trim().toLowerCase()
  const hits: SearchHit[] = []
  const sort = <T extends { title: string }>(rows: T[]): T[] => rows.sort((a, b) => rank(a.title, q) - rank(b.title, q))

  {
    const w = allWords(['m.name', "COALESCE(m.code, '')"], words)
    const rows = db
      .prepare(`SELECT m.id, m.name AS title, m.code, m.colour FROM modules m WHERE m.archived_at IS NULL AND ${w.sql} LIMIT 20`)
      .all(...w.args) as { id: number; title: string; code: string | null; colour: string }[]
    for (const r of sort(rows).slice(0, PER_KIND)) hits.push({ kind: 'module', id: r.id, title: r.title, detail: r.code, moduleColour: r.colour, targetId: r.id, page: null })
  }
  {
    const w = allWords(['q.title', 'm.name'], words)
    const rows = db
      .prepare(
        `SELECT q.id, q.title, m.name AS module, m.colour FROM quizzes q JOIN modules m ON m.id = q.module_id
         WHERE q.kind = 'quiz' AND q.archived_at IS NULL AND m.archived_at IS NULL AND ${w.sql} LIMIT 20`
      )
      .all(...w.args) as { id: number; title: string; module: string; colour: string }[]
    for (const r of sort(rows).slice(0, PER_KIND)) hits.push({ kind: 'quiz', id: r.id, title: r.title, detail: r.module, moduleColour: r.colour, targetId: r.id, page: null })
  }
  {
    const w = allWords(['qu.prompt', "COALESCE(qu.topic, '')"], words)
    const rows = db
      .prepare(
        `SELECT qu.id, qu.prompt, qu.position, q.id AS quiz_id, q.title AS quiz, m.colour FROM questions qu
         JOIN quiz_versions v ON v.id = qu.quiz_version_id JOIN quizzes q ON q.id = v.quiz_id JOIN modules m ON m.id = q.module_id
         WHERE q.kind = 'quiz' AND q.archived_at IS NULL AND m.archived_at IS NULL
           AND v.version_no = (SELECT MAX(version_no) FROM quiz_versions WHERE quiz_id = q.id) AND ${w.sql}
         ORDER BY q.id, qu.position LIMIT ?`
      )
      .all(...w.args, PER_KIND) as { id: number; prompt: string; position: number; quiz_id: number; quiz: string; colour: string }[]
    for (const r of rows) {
      hits.push({ kind: 'question', id: r.id, title: snippet(r.prompt, words), detail: `${r.quiz} · question ${r.position}`, moduleColour: r.colour, targetId: r.quiz_id, page: null })
    }
  }
  {
    const w = allWords(['mt.label', 'mt.filename', 'mt.text'], words)
    const rows = db
      .prepare(
        `SELECT mt.id, mt.label AS title, mt.text, m.name AS module, m.colour FROM materials mt JOIN modules m ON m.id = mt.module_id
         WHERE m.archived_at IS NULL AND ${w.sql} LIMIT 20`
      )
      .all(...w.args) as { id: number; title: string; text: string; module: string; colour: string }[]
    for (const r of sort(rows).slice(0, PER_KIND)) {
      const inTitle = words.every((x) => r.title.toLowerCase().includes(x))
      const found = inTitle ? { page: null, text: '' } : pageOf(r.text, words)
      hits.push({
        kind: 'material',
        id: r.id,
        title: r.title,
        detail: found.text ? `${found.page ? `p. ${found.page} · ` : ''}${snippet(found.text, words)}` : r.module,
        moduleColour: r.colour,
        targetId: r.id,
        page: found.page
      })
    }
  }
  {
    const w = allWords(['n.quote', "COALESCE(n.note, '')", "COALESCE(n.answer, '')"], words)
    const rows = db
      .prepare(
        `SELECT n.id, n.quote, n.note, n.answer, n.page, n.material_id, mt.label, m.colour FROM material_notes n
         JOIN materials mt ON mt.id = n.material_id JOIN modules m ON m.id = mt.module_id
         WHERE m.archived_at IS NULL AND ${w.sql} ORDER BY n.updated_at DESC LIMIT ?`
      )
      .all(...w.args, PER_KIND) as { id: number; quote: string; note: string | null; answer: string | null; page: number; material_id: number; label: string; colour: string }[]
    for (const r of rows) {
      const own = [r.note, r.quote, r.answer].find((t) => t && words.some((x) => t.toLowerCase().includes(x))) ?? r.quote
      hits.push({ kind: 'note', id: r.id, title: snippet(own, words), detail: `${r.label} · p. ${r.page}`, moduleColour: r.colour, targetId: r.material_id, page: r.page })
    }
  }
  return hits
}
