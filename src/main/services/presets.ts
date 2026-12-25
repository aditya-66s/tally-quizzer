import type { DB } from '../db/connection'
import type { MarkingMode } from '../../shared/types'
import { describePreset, isBuiltInPresetId, PRESETS, type BuiltInPresetId, type Preset, type PresetInput } from '../../shared/presets'
import { UserError } from './rows'
import { changeStamp } from './quizSettings'

const MODES: MarkingMode[] = ['strict', 'partial', 'moodle', 'custom']

const whole = (n: unknown, min: number, max: number): number | null =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : null

function clean(input: PresetInput): PresetInput {
  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const last = typeof input.lastOption === 'string' ? input.lastOption.trim().slice(0, 120) : ''
  return {
    name,
    scoring: MODES.includes(input.scoring) ? input.scoring : 'strict',
    timeLimitMinutes: whole(input.timeLimitMinutes, 1, 600) ?? 60,
    questionCount: whole(input.questionCount, 1, 500),
    marksPerQuestion: whole(input.marksPerQuestion, 1, 100),
    answers: input.answers === 'single' ? 'single' : 'any',
    optionsPerQuestion: whole(input.optionsPerQuestion, 2, 26),
    lastOption: last || null,
    warnUnanswered: input.warnUnanswered === true
  }
}

function toPreset(uid: string, s: PresetInput, builtIn: BuiltInPresetId | null = null): Preset {
  const body: Omit<Preset, 'id' | 'summary'> = {
    name: builtIn ? PRESETS[builtIn].name : s.name,
    ...(builtIn ? { edited: true } : { custom: true }),
    scoring: s.scoring,
    timeLimitMinutes: s.timeLimitMinutes,
    questionCount: s.questionCount,
    marksPerQuestion: s.marksPerQuestion,
    equalMarks: s.marksPerQuestion !== null,
    answers: s.answers,
    optionsPerQuestion: s.optionsPerQuestion,
    lastOption: s.lastOption,
    penalties: s.scoring === 'moodle' || s.scoring === 'custom',
    warnUnanswered: s.warnUnanswered,
    wantsOptionMarks: s.scoring === 'custom'
  }
  // A changed FC1 keeps FC1's own rules that the form doesn't ask about.
  if (builtIn) {
    const o = PRESETS[builtIn]
    body.equalMarks = s.marksPerQuestion !== null || o.equalMarks
    body.penalties = s.scoring === o.scoring ? o.penalties : body.penalties
    body.wantsOptionMarks = s.scoring === o.scoring ? o.wantsOptionMarks : body.wantsOptionMarks
  }
  return { id: builtIn ?? `custom:${uid}`, summary: describePreset(body), ...body }
}

interface Stored {
  uid: string
  name: string
  settings_json: string
  updated_at: string
}

/** A stored row's settings, and which of Tally's presets it changes, if it does. */
function read(r: Stored): { s: PresetInput; builtIn: BuiltInPresetId | null } {
  let v: Partial<PresetInput> & { builtIn?: unknown } = {}
  try {
    v = JSON.parse(r.settings_json) as typeof v
  } catch {
    /* defaults */
  }
  const builtIn = typeof v.builtIn === 'string' && isBuiltInPresetId(v.builtIn) ? v.builtIn : null
  return { s: clean({ ...(v as PresetInput), name: r.name }), builtIn }
}

const allRows = (db: DB): Stored[] =>
  db.prepare('SELECT uid, name, settings_json, updated_at FROM presets ORDER BY updated_at DESC, id DESC').all() as Stored[]

/** The rows that change one of Tally's presets, newest first. */
const editRows = (db: DB, id: BuiltInPresetId): Stored[] => allRows(db).filter((r) => read(r).builtIn === id)

/**
 * The presets you made, by name, and Tally's presets you changed (marked edited). A change to one
 * of Tally's is kept as a row with builtIn in its settings; if two computers each changed it, the
 * newest wins.
 */
export function listCustomPresets(db: DB): Preset[] {
  const mine: Preset[] = []
  const edits = new Map<BuiltInPresetId, Preset>()
  for (const r of allRows(db)) {
    const { s, builtIn } = read(r)
    if (builtIn) {
      if (!edits.has(builtIn)) edits.set(builtIn, toPreset(r.uid, s, builtIn))
    } else mine.push(toPreset(r.uid, s))
  }
  mine.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  return [...edits.values(), ...mine]
}

/** Change one of Tally's presets (FC1, CS1, ELA). Modules and quizzes using it follow the change. */
export function saveBuiltInEdit(db: DB, id: BuiltInPresetId, input: PresetInput): Preset {
  const s = clean({ ...input, name: PRESETS[id].name })
  const { name: _name, ...settings } = s
  const json = JSON.stringify({ ...settings, builtIn: id })
  const now = new Date().toISOString()
  const [latest, ...older] = editRows(db, id)
  return db.transaction(() => {
    for (const r of older) db.prepare('DELETE FROM presets WHERE uid = ?').run(r.uid)
    if (latest) {
      db.prepare('UPDATE presets SET settings_json = ?, updated_at = ? WHERE uid = ?').run(json, now, latest.uid)
      return toPreset(latest.uid, s, id)
    }
    const rowId = db.prepare('INSERT INTO presets (name, settings_json, created_at, updated_at) VALUES (?, ?, ?, ?)').run(`${PRESETS[id].name} (changed)`, json, now, now).lastInsertRowid
    return toPreset(db.prepare('SELECT uid FROM presets WHERE id = ?').pluck().get(rowId) as string, s, id)
  })()
}

/** Put one of Tally's presets back as Tally ships it. */
export function resetBuiltIn(db: DB, id: BuiltInPresetId): void {
  db.transaction(() => {
    for (const r of editRows(db, id)) db.prepare('DELETE FROM presets WHERE uid = ?').run(r.uid)
  })()
}

function checkName(db: DB, name: string, uid: string | null): void {
  if (!name) throw new UserError('Give the preset a name.')
  const lower = name.toLowerCase()
  if (Object.values(PRESETS).some((p) => p.name.toLowerCase() === lower || p.id.toLowerCase() === lower)) {
    throw new UserError(`${name} is one of Tally's presets. Choose another name.`)
  }
  const other = allRows(db).find((r) => !read(r).builtIn && r.name.toLowerCase() === lower)
  if (other && other.uid !== uid) throw new UserError(`You already have a preset called ${name}.`)
}

const uidOf = (id: string): string => {
  const m = /^custom:([0-9a-f]+)$/.exec(id)
  if (!m) throw new UserError('That preset no longer exists.')
  return m[1]
}

/** Make a preset, or change one (by its id). Returns it as it is saved. */
export function savePreset(db: DB, input: PresetInput, id: string | null): Preset {
  if (id !== null && isBuiltInPresetId(id)) return saveBuiltInEdit(db, id, input)
  const s = clean(input)
  const now = new Date().toISOString()
  const { name, ...settings } = s
  if (id === null) {
    checkName(db, name, null)
    const rowId = db.prepare('INSERT INTO presets (name, settings_json, created_at, updated_at) VALUES (?, ?, ?, ?)').run(name, JSON.stringify(settings), now, now).lastInsertRowid
    const uid = db.prepare('SELECT uid FROM presets WHERE id = ?').pluck().get(rowId) as string
    return toPreset(uid, s)
  }
  const uid = uidOf(id)
  checkName(db, name, uid)
  const r = db.prepare('UPDATE presets SET name = ?, settings_json = ?, updated_at = ? WHERE uid = ?').run(name, JSON.stringify(settings), now, uid)
  if (r.changes === 0) throw new UserError('That preset no longer exists.')
  return toPreset(uid, s)
}

/** Delete a preset. Modules, quizzes and drafts that used it go back to no preset. */
export function deletePreset(db: DB, id: string): void {
  if (isBuiltInPresetId(id)) return resetBuiltIn(db, id)
  const uid = uidOf(id)
  db.transaction(() => {
    for (const table of ['modules', 'quizzes']) {
      const rows = db.prepare(`SELECT id, settings_json FROM ${table} WHERE settings_json LIKE ?`).all(`%${id}%`) as { id: number; settings_json: string }[]
      for (const r of rows) {
        try {
          const v = JSON.parse(r.settings_json) as Record<string, unknown>
          if (v.preset !== id) continue
          v.preset = null
          if (table === 'modules') v.changedAt = changeStamp(typeof v.changedAt === 'string' ? v.changedAt : undefined)
          db.prepare(`UPDATE ${table} SET settings_json = ? WHERE id = ?`).run(JSON.stringify(v), r.id)
        } catch {
          /* leave it */
        }
      }
    }
    db.prepare('UPDATE quiz_drafts SET preset = NULL WHERE preset = ?').run(id)
    db.prepare('DELETE FROM presets WHERE uid = ?').run(uid)
  })()
}
