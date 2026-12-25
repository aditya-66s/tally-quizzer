import type { DB } from '../db/connection'
import type { MarkingMode } from '../../shared/types'
import { describePreset, PRESETS, type Preset, type PresetInput } from '../../shared/presets'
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

function toPreset(uid: string, s: PresetInput): Preset {
  const body: Omit<Preset, 'id' | 'summary'> = {
    name: s.name,
    custom: true,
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
  return { id: `custom:${uid}`, summary: describePreset(body), ...body }
}

/** The presets you made, by name. */
export function listCustomPresets(db: DB): Preset[] {
  const rows = db.prepare('SELECT uid, name, settings_json FROM presets ORDER BY name COLLATE NOCASE').all() as {
    uid: string
    name: string
    settings_json: string
  }[]
  return rows.map((r) => {
    let s: Partial<PresetInput> = {}
    try {
      s = JSON.parse(r.settings_json) as Partial<PresetInput>
    } catch {
      /* defaults */
    }
    return toPreset(r.uid, clean({ ...(s as PresetInput), name: r.name }))
  })
}

function checkName(db: DB, name: string, uid: string | null): void {
  if (!name) throw new UserError('Give the preset a name.')
  const lower = name.toLowerCase()
  if (Object.values(PRESETS).some((p) => p.name.toLowerCase() === lower || p.id.toLowerCase() === lower)) {
    throw new UserError(`${name} is one of Tally's presets. Choose another name.`)
  }
  const other = db.prepare('SELECT uid FROM presets WHERE name = ? COLLATE NOCASE').pluck().get(name) as string | undefined
  if (other && other !== uid) throw new UserError(`You already have a preset called ${name}.`)
}

const uidOf = (id: string): string => {
  const m = /^custom:([0-9a-f]+)$/.exec(id)
  if (!m) throw new UserError('That preset no longer exists.')
  return m[1]
}

/** Make a preset, or change one (by its id). Returns it as it is saved. */
export function savePreset(db: DB, input: PresetInput, id: string | null): Preset {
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
