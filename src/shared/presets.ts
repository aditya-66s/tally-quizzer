import type { MarkingMode } from './types'

// Exam presets: how a real exam is set and scored, so practice matches it. A preset fills in
// a quiz's settings and adds checks when a CSV is imported under it.

/** A built-in exam's id. */
export type BuiltInPresetId = 'FC1' | 'CS1' | 'ELA'
/** A preset's id: a built-in exam's, or `custom:<uid>` for one you made. */
export type PresetId = string

export interface Preset {
  id: PresetId
  name: string
  /** One you made in Settings (saved in your data and synced), not one of Tally's. */
  custom?: boolean
  /** One of Tally's that you changed in Settings (kept with your data, so it syncs). */
  edited?: boolean
  /** One line for menus and the docs. */
  summary: string
  scoring: MarkingMode
  timeLimitMinutes: number
  /** How many questions the exam has, or null when it varies. */
  questionCount: number | null
  /** Every question is worth this many marks (null: whatever the CSV says). */
  marksPerQuestion: number | null
  /** Every question should be worth the same. */
  equalMarks: boolean
  /** single: exactly one right option per question; any: one or more. */
  answers: 'single' | 'any'
  /** Exactly this many options on every choice question. */
  optionsPerQuestion: number | null
  /** The last option must read exactly this (and is pinned in place). */
  lastOption: string | null
  /** Whether wrong ticks cost marks. */
  penalties: boolean
  /** Warn about unanswered questions before submitting: worth it only without penalties. */
  warnUnanswered: boolean
  /** Choice questions should have option_marks (negative marking). */
  wantsOptionMarks: boolean
}

export const PRESETS: Record<BuiltInPresetId, Preset> = {
  FC1: {
    id: 'FC1',
    name: 'FC1',
    summary: '10 questions in 2 hours; one or more answers; all or nothing, with negative marks per option (option_marks); at least 0 per question.',
    scoring: 'custom',
    timeLimitMinutes: 120,
    questionCount: 10,
    marksPerQuestion: null,
    equalMarks: false,
    answers: 'any',
    optionsPerQuestion: null,
    lastOption: null,
    penalties: true,
    warnUnanswered: false,
    wantsOptionMarks: true
  },
  CS1: {
    id: 'CS1',
    name: 'CS1',
    summary: '25 questions × 1 mark in 2 hours; one answer from five options, the last always “None of the other answers”; no penalty for wrong answers.',
    scoring: 'strict',
    timeLimitMinutes: 120,
    questionCount: 25,
    marksPerQuestion: 1,
    equalMarks: true,
    answers: 'single',
    optionsPerQuestion: 5,
    lastOption: 'None of the other answers',
    penalties: false,
    warnUnanswered: true,
    wantsOptionMarks: false
  },
  ELA: {
    id: 'ELA',
    name: 'ELA',
    summary: '2 hours; any number of right options; partial credit with penalties for wrong ticks, at least 0 per question; equal marks.',
    scoring: 'moodle',
    timeLimitMinutes: 120,
    questionCount: null,
    marksPerQuestion: null,
    equalMarks: true,
    answers: 'any',
    optionsPerQuestion: null,
    lastOption: null,
    penalties: true,
    warnUnanswered: false,
    wantsOptionMarks: false
  }
}

/** What you choose when you make a preset; Tally works out the rest. */
export interface PresetInput {
  name: string
  scoring: MarkingMode
  timeLimitMinutes: number
  questionCount: number | null
  marksPerQuestion: number | null
  answers: 'single' | 'any'
  optionsPerQuestion: number | null
  lastOption: string | null
  warnUnanswered: boolean
}

export const BUILT_IN_PRESET_IDS = Object.keys(PRESETS) as BuiltInPresetId[]

// Presets you made. The main process reads them from your data; the window is told them by
// the main process. Either way, everything else asks presetOf().
let customSource: () => Preset[] = () => []

/** Where presets you made come from. */
export function setCustomPresetSource(source: () => Preset[]): void {
  customSource = source
}

export const isCustomPresetId = (id: string): boolean => id.startsWith('custom:')

export const isBuiltInPresetId = (id: string): id is BuiltInPresetId => (BUILT_IN_PRESET_IDS as string[]).includes(id)

/** One of Tally's presets as it is now: as you changed it, or as Tally ships it. */
const builtIn = (id: BuiltInPresetId): Preset => customSource().find((p) => p.edited && p.id === id) ?? PRESETS[id]

/** Every preset: Tally's (as you changed them), then yours by name. */
export function allPresets(): Preset[] {
  const mine = customSource()
    .filter((p) => p.custom)
    .sort((a, b) => a.name.localeCompare(b.name))
  return [...BUILT_IN_PRESET_IDS.map(builtIn), ...mine]
}

/** Every preset's id, Tally's first. */
export const presetIds = (): PresetId[] => allPresets().map((p) => p.id)

/** A preset by id: null when there is none (say, one you made and later deleted). */
export function presetOf(id: PresetId | null | undefined): Preset | null {
  if (!id) return null
  if (isBuiltInPresetId(id)) return builtIn(id)
  if (!isCustomPresetId(id)) return null
  return customSource().find((p) => p.id === id) ?? null
}

/** A preset named in a settings file or a CSV, by id or by name: case and spaces don't matter. */
export function parsePresetId(raw: unknown): PresetId | null {
  if (typeof raw !== 'string') return null
  const squash = (s: string): string => s.trim().toUpperCase().replace(/\s+/g, '')
  const w = squash(raw)
  if (!w) return null
  const found = allPresets().find((p) => squash(p.id) === w || squash(p.name) === w)
  return found ? found.id : null
}

/** The rules of a preset in a line, as menus and the docs show them: made from its settings. */
export function describePreset(p: Omit<Preset, 'summary' | 'id'>): string {
  const scoring: Record<MarkingMode, string> = {
    strict: 'all or nothing, no penalties',
    partial: 'partial credit, no penalties',
    moodle: 'partial credit with penalties for wrong ticks, at least 0 per question',
    custom: 'marks per option (option_marks)'
  }
  const hours = p.timeLimitMinutes % 60 === 0 ? `${p.timeLimitMinutes / 60} hour${p.timeLimitMinutes === 60 ? '' : 's'}` : `${p.timeLimitMinutes} minutes`
  const parts = [
    p.questionCount ? `${p.questionCount} questions${p.marksPerQuestion ? ` × ${p.marksPerQuestion} mark${p.marksPerQuestion === 1 ? '' : 's'}` : ''} in ${hours}` : hours,
    p.answers === 'single' ? 'one answer per question' : 'one or more answers',
    p.optionsPerQuestion ? `${p.optionsPerQuestion} options` : null,
    p.lastOption ? `the last always “${p.lastOption}”` : null,
    scoring[p.scoring],
    p.warnUnanswered ? 'warns about blanks' : null
  ]
  return `${parts.filter(Boolean).join('; ')}.`
}

/** Whether an option's text is the preset's required last option (case, spacing and a final full stop aside). */
export function isLastOption(text: string, want: string): boolean {
  const n = (s: string): string => s.trim().replace(/\s+/g, ' ').replace(/\.$/, '').toLowerCase()
  return n(text) === n(want)
}

/**
 * Seconds per question to stay on pace: the time limit spread evenly over the questions. A
 * preset's own count wins (2 h ÷ 10 = 12 min for FC1, 2 h ÷ 25 = 4.8 min for CS1).
 */
export function paceSeconds(timeLimitMinutes: number | null, questions: number, preset: PresetId | null = null): number | null {
  if (!timeLimitMinutes) return null
  const n = presetOf(preset)?.questionCount ?? questions
  return n > 0 ? Math.round(((timeLimitMinutes * 60) / n) * 10) / 10 : null
}

/**
 * The target a question for one attempt: the exam's pace when the quiz has a preset, but never
 * slower than the attempt's own clock allows (its time limit over its questions). Without a
 * preset, the clock over the questions. Null with neither.
 */
export function attemptPace(timeLimitMinutes: number | null, questions: number, preset: PresetId | null = null): number | null {
  const p = presetOf(preset)
  const exam = p ? paceSeconds(p.timeLimitMinutes, questions, preset) : null
  const own = timeLimitMinutes && questions > 0 ? Math.round(((timeLimitMinutes * 60) / questions) * 10) / 10 : null
  if (exam === null) return own
  if (own === null) return exam
  return Math.min(exam, own)
}

/**
 * On pace while the time used fits the budget for the questions answered plus the one in hand
 * (no more than the whole quiz). `gap` is the seconds to spare, negative when behind.
 */
export function paceStatus(pace: number, answered: number, total: number, elapsed: number): { on: boolean; gap: number } {
  const gap = Math.round(pace * Math.min(answered + 1, total) - elapsed)
  return { on: gap >= 0, gap }
}

/** A preset's name for showing: its id if it no longer exists. */
export const presetName = (id: PresetId | null | undefined): string => (id ? (presetOf(id)?.name ?? id) : '')

/** The student's own presets as rules for Claude, one a line ("" when there are none). */
export function customPresetRules(): string {
  return allPresets()
    .filter((p) => p.custom || p.edited)
    .map((p) => (p.edited ? `- ${p.name}, as the student changed it (this replaces its rules above): ${p.summary}` : `- ${p.name} (the student's own preset): ${p.summary}`))
    .join('\n')
}

/** A guide with the student's own presets added after Tally's exam rules. */
export const withCustomPresetRules = (guide: string): string => {
  const rules = customPresetRules()
  return rules ? `${guide}\n\nThe student's own exam presets and changes (pass the name as exam):\n${rules}\n` : guide
}

/** The chat prompt with every preset named in its Exam line, and the student's own rules added. */
export function promptWithPresets(prompt: string): string {
  const names = allPresets().map((p) => p.name)
  const named = prompt.replace('Exam: [NONE / FC1 / CS1 / ELA]', `Exam: [NONE / ${names.join(' / ')}]`)
  const rules = customPresetRules()
  return rules ? named.replace('Check every row against these rules', `${rules}\n\nCheck every row against these rules`) : named
}
