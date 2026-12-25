import { afterEach, describe, expect, it } from 'vitest'
import { allPresets, attemptPace, parsePresetId, presetOf, setCustomPresetSource, type PresetInput } from '../../src/shared/presets'
import { deletePreset, listCustomPresets, savePreset } from '../../src/main/services/presets'
import { validateQuizCsv } from '../../src/main/csv/validate'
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

describe("changing Tally's presets", () => {
  const cs1 = (): PresetInput => {
    const p = presetOf('CS1')!
    return { name: p.name, scoring: p.scoring, timeLimitMinutes: p.timeLimitMinutes, questionCount: p.questionCount, marksPerQuestion: p.marksPerQuestion, answers: p.answers, optionsPerQuestion: p.optionsPerQuestion, lastOption: p.lastOption, warnUnanswered: p.warnUnanswered }
  }
  const CS1_ROW = 'Q,a,b,c,d,None of the other answers,single,A'
  const CS1_HEAD = 'question,option_a,option_b,option_c,option_d,option_e,type,correct'

  it('CS1 is one mark a question; a change keeps its name and id, and modules using it follow', () => {
    const d = db()
    expect(presetOf('CS1')).toMatchObject({ marksPerQuestion: 1, timeLimitMinutes: 120 })
    const m = createModule(d, { name: 'Programming', code: null, colour: 'cobalt', description: null })
    setModuleSettings(d, m.id, { ...readModuleSettings(d, m.id), preset: 'CS1' })

    const saved = savePreset(d, { ...cs1(), name: 'ignored', timeLimitMinutes: 90, marksPerQuestion: 2 }, 'CS1')
    expect(saved).toMatchObject({ id: 'CS1', name: 'CS1', edited: true, timeLimitMinutes: 90, marksPerQuestion: 2 })
    expect(saved.custom).toBeUndefined()
    expect(presetOf('CS1')).toMatchObject({ timeLimitMinutes: 90, marksPerQuestion: 2, lastOption: 'None of the other answers', equalMarks: true, penalties: false })
    expect(allPresets().map((p) => p.id)).toEqual(['FC1', 'CS1', 'ELA'])
    expect(allPresets().filter((p) => p.custom)).toEqual([])
    expect(readModuleSettings(d, m.id).preset).toBe('CS1')
    expect(validateQuizCsv(`${CS1_HEAD}\n${CS1_ROW}`, { preset: 'CS1' }).questions[0].marks).toBe(2)
    expect(parsePresetId('cs1')).toBe('CS1')
    // Changing it again keeps one change, not two.
    savePreset(d, { ...cs1(), marksPerQuestion: 3 }, 'CS1')
    expect(d.prepare('SELECT COUNT(*) FROM presets').pluck().get()).toBe(1)
    expect(presetOf('CS1')?.marksPerQuestion).toBe(3)
    // A preset you make can't take a changed preset's stored name.
    expect(savePreset(d, { ...MIDTERM, name: 'CS1 (changed)' }, null).name).toBe('CS1 (changed)')

    deletePreset(d, 'CS1')
    expect(presetOf('CS1')).toMatchObject({ marksPerQuestion: 1, timeLimitMinutes: 120 })
    expect(presetOf('CS1')?.edited).toBeUndefined()
    expect(readModuleSettings(d, m.id).preset).toBe('CS1')
  })

  it('FC1 keeps its option marks when changed; the change syncs, newest first, and so does a reset', () => {
    const a = db()
    const b = freshDb().db
    open.push(b)
    const fc1 = presetOf('FC1')!
    savePreset(a, { name: 'FC1', scoring: fc1.scoring, timeLimitMinutes: 100, questionCount: 8, marksPerQuestion: null, answers: 'any', optionsPerQuestion: null, lastOption: null, warnUnanswered: false }, 'FC1')
    expect(presetOf('FC1')).toMatchObject({ wantsOptionMarks: true, penalties: true, questionCount: 8 })

    mergeInto(b, a)
    expect(listCustomPresets(b)).toMatchObject([{ id: 'FC1', edited: true, timeLimitMinutes: 100 }])
    // Changed later on the other computer: that one wins on both.
    const later = listCustomPresets(b)[0]
    b.prepare("UPDATE presets SET settings_json = json_set(settings_json, '$.timeLimitMinutes', 75), updated_at = '2999-01-01T00:00:00.000Z'").run()
    mergeInto(a, b)
    expect(listCustomPresets(a)).toMatchObject([{ id: 'FC1', timeLimitMinutes: 75 }])
    expect(later.id).toBe('FC1')
    // Reset on one, then synced: back to Tally's on both.
    deletePreset(a, 'FC1')
    mergeInto(b, a)
    expect(listCustomPresets(b)).toEqual([])
  })
})
