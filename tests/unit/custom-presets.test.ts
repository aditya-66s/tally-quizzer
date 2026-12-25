import { afterEach, describe, expect, it } from 'vitest'
import { allPresets, attemptPace, parsePresetId, presetOf, setCustomPresetSource, type PresetInput } from '../../src/shared/presets'
import { deletePreset, listCustomPresets, savePreset } from '../../src/main/services/presets'
import { readModuleSettings, readQuizSettings, setModuleSettings } from '../../src/main/services/quizSettings'
import { commitImport, previewImport } from '../../src/main/services/quizzes'
import { createModule } from '../../src/main/services/modules'
import { mergeInto } from '../../src/main/sync/merge'
import { parseSettingsFile } from '../../src/main/csv/settingsFile'
import type { DB } from '../../src/main/db/connection'
import { freshDb } from './helpers'

const MIDTERM: PresetInput = {
  name: 'MATH1 midterm',
  scoring: 'partial',
  timeLimitMinutes: 50,
  questionCount: 10,
  marksPerQuestion: null,
  answers: 'single',
  optionsPerQuestion: 4,
  lastOption: null,
  warnUnanswered: true
}

const HEAD = 'question,option_a,option_b,option_c,option_d,type,correct'
const row = (q: string): string => `${q},one,two,three,four,single,A`

let open: DB[] = []
function db(): DB {
  const { db } = freshDb()
  open.push(db)
  setCustomPresetSource(() => listCustomPresets(db))
  return db
}
afterEach(() => {
  setCustomPresetSource(() => [])
  for (const d of open) d.close()
  open = []
})

describe('presets you make', () => {
  it('are listed after the built-in ones and found by id or name', () => {
    const d = db()
    const p = savePreset(d, MIDTERM, null)
    expect(p.id).toMatch(/^custom:[0-9a-f]{32}$/)
    expect(p.custom).toBe(true)
    expect(p.summary).toBe('10 questions in 50 minutes; one answer per question; 4 options; partial credit, no penalties; warns about blanks.')
    expect(allPresets().map((x) => x.name)).toEqual(['FC1', 'CS1', 'ELA', 'MATH1 midterm'])
    expect(parsePresetId('math1  MIDTERM')).toBe(p.id)
    expect(parsePresetId(p.id)).toBe(p.id)
    expect(presetOf(p.id)?.timeLimitMinutes).toBe(50)
    // Its question count sets the On pace target: 50 min ÷ 10 = 5 minutes.
    expect(attemptPace(null, 3, p.id)).toBe(300)
    expect(parseSettingsFile(JSON.stringify({ preset: 'MATH1 midterm' }), 'tally.json').preset).toBe(p.id)
  })

  it("refuse a built-in's name and a name you already used", () => {
    const d = db()
    savePreset(d, MIDTERM, null)
    expect(() => savePreset(d, { ...MIDTERM, name: 'cs1' }, null)).toThrow(/one of Tally's presets/)
    expect(() => savePreset(d, { ...MIDTERM, name: 'math1 midterm' }, null)).toThrow(/already have/)
    expect(() => savePreset(d, { ...MIDTERM, name: '  ' }, null)).toThrow(/name/)
  })

  it('work for any module, check imports, and set up the quizzes', () => {
    const d = db()
    const p = savePreset(d, MIDTERM, null)
    const moduleId = createModule(d, { name: 'Maths', code: 'MATH1', colour: 'cobalt', description: null }).id
    setModuleSettings(d, moduleId, { preset: p.id, topics: [] })
    const bad = previewImport(d, moduleId, 'm.csv', [HEAD, 'Q,one,two,three,,single,A'].join('\n'))
    expect(bad.ok).toBe(false)
    const text = [HEAD, row('Q1'), row('Q2')].join('\n')
    expect(previewImport(d, moduleId, 'm.csv', text).ok).toBe(true)
    const { quizId } = commitImport(d, { moduleId, filename: 'm.csv', text, title: 'Mock', mode: 'new', targetQuizId: null })
    expect(readQuizSettings(d, quizId)).toMatchObject({ preset: p.id, scoring: 'partial', timeLimitMinutes: 50, warnUnanswered: true })

    // Editing keeps its id; deleting takes it off the module and the quiz.
    savePreset(d, { ...MIDTERM, timeLimitMinutes: 60 }, p.id)
    expect(presetOf(p.id)?.timeLimitMinutes).toBe(60)
    deletePreset(d, p.id)
    expect(presetOf(p.id)).toBeNull()
    expect(readModuleSettings(d, moduleId).preset).toBeNull()
    expect(readQuizSettings(d, quizId).preset).toBeNull()
  })

  it('sync between computers, and a deleted one stays deleted', () => {
    const home = db()
    const laptop = db()
    const p = savePreset(laptop, MIDTERM, null)
    savePreset(home, { ...MIDTERM, name: 'Other', answers: 'any' }, null)
    expect(mergeInto(home, laptop).presets).toBe(1)
    expect(listCustomPresets(home).map((x) => x.name)).toEqual(['MATH1 midterm', 'Other'])
    expect(mergeInto(home, laptop).presets).toBe(0)

    // A later edit on the laptop wins.
    const later = { ...MIDTERM, timeLimitMinutes: 90 }
    laptop.prepare("UPDATE presets SET settings_json = ?, updated_at = '2999-01-01T00:00:00.000Z'").run(JSON.stringify(later))
    mergeInto(home, laptop)
    expect(listCustomPresets(home).find((x) => x.id === p.id)?.timeLimitMinutes).toBe(90)

    // Deleted at home: combining with the laptop doesn't bring it back.
    deletePreset(home, p.id)
    mergeInto(home, laptop)
    expect(listCustomPresets(home).map((x) => x.name)).toEqual(['Other'])
  })

  it('a different preset with a name you have gets a number', () => {
    const home = db()
    const laptop = db()
    savePreset(home, MIDTERM, null)
    savePreset(laptop, MIDTERM, null)
    mergeInto(home, laptop)
    expect(listCustomPresets(home).map((x) => x.name)).toEqual(['MATH1 midterm', 'MATH1 midterm (2)'])
  })
})
