import { useState } from 'react'
import { describePreset, isBuiltInPresetId, PRESETS, type Preset, type PresetInput } from '../../../shared/presets'
import { SCORING_WORDS, type MarkingMode } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { presetsChanged, usePresets } from '../lib/presets'
import { Dialog, ErrorNote, Field, Toggle, useToast } from './ui'

const SCORING: { value: MarkingMode; label: string }[] = [
  { value: 'strict', label: 'All or nothing, no penalties' },
  { value: 'partial', label: 'Partial credit, no penalties' },
  { value: 'moodle', label: 'Partial credit with penalties for wrong ticks' },
  { value: 'custom', label: 'Marks for each option (option_marks)' }
]

const BLANK: PresetInput = {
  name: '',
  scoring: 'strict',
  timeLimitMinutes: 60,
  questionCount: 20,
  marksPerQuestion: null,
  answers: 'any',
  optionsPerQuestion: null,
  lastOption: null,
  warnUnanswered: true
}

const inputOf = (p: Preset): PresetInput => ({
  name: p.name,
  scoring: p.scoring,
  timeLimitMinutes: p.timeLimitMinutes,
  questionCount: p.questionCount,
  marksPerQuestion: p.marksPerQuestion,
  answers: p.answers,
  optionsPerQuestion: p.optionsPerQuestion,
  lastOption: p.lastOption,
  warnUnanswered: p.warnUnanswered
})

/** Settings → Exam presets: Tally's, and the ones you make for any module. */
export function PresetSettings() {
  const { presets } = usePresets()
  const mine = presets.filter((p) => p.custom)
  const tallys = presets.filter((p) => !p.custom)
  const [resetting, setResetting] = useState<Preset | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; start: PresetInput } | null>(null)
  const [deleting, setDeleting] = useState<Preset | null>(null)
  const toast = useToast()
  return (
    <div className="presets-settings" data-testid="preset-settings">
      <p className="muted small settings-intro">
        A preset sets a module or quiz up like an exam: its scoring, time limit, number of questions (which sets the On pace
        target) and whether Tally warns about blank answers. Imports into a module with a preset are checked against it.
        Presets you make are kept with your data, so they sync, and any module can use them, including ones you add later.
      </p>
      <ul className="preset-list">
        {tallys.map((p) => (
          <li key={p.id} className="preset-row" data-testid="builtin-preset" data-preset={p.id}>
            <div>
              <p className="setting-name">
                {p.name} <span className="tag">{p.edited ? 'Built in, changed' : 'Built in'}</span>
              </p>
              <p className="muted small">{p.summary}</p>
            </div>
            <div className="row-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ id: p.id, start: inputOf(p) })} data-testid="edit-preset">
                Edit
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ id: null, start: { ...inputOf(p), name: `${p.name} copy` } })}>
                Copy
              </button>
              {p.edited ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResetting(p)} data-testid="reset-preset">
                  Reset
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {mine.map((p) => (
          <li key={p.id} className="preset-row" data-testid="custom-preset">
            <div>
              <p className="setting-name">{p.name}</p>
              <p className="muted small">{p.summary}</p>
            </div>
            <div className="row-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ id: p.id, start: inputOf(p) })}>
                Edit
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleting(p)}>
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={() => setEditing({ id: null, start: BLANK })} data-testid="new-preset">
        New preset
      </button>
      {editing ? <PresetDialog id={editing.id} start={editing.start} onClose={() => setEditing(null)} /> : null}
      {resetting ? (
        <Dialog
          open
          onClose={() => setResetting(null)}
          title={`Reset ${resetting.name}?`}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setResetting(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                data-testid="confirm-reset-preset"
                onClick={async () => {
                  try {
                    await api('presets:delete', { id: resetting.id })
                    presetsChanged()
                    toast(`${resetting.name} is back to Tally’s settings.`, 'good')
                  } catch (e) {
                    toast(errorMessage(e), 'bad')
                  }
                  setResetting(null)
                }}
              >
                Reset
              </button>
            </>
          }
        >
          <p>{resetting.name} goes back to Tally’s settings: {PRESETS[resetting.id as keyof typeof PRESETS]?.summary}</p>
        </Dialog>
      ) : null}
      {deleting ? (
        <Dialog
          open
          onClose={() => setDeleting(null)}
          title={`Delete ${deleting.name}?`}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger-solid"
                data-testid="confirm-delete-preset"
                onClick={async () => {
                  try {
                    await api('presets:delete', { id: deleting.id })
                    presetsChanged()
                    toast(`${deleting.name} deleted.`, 'good')
                  } catch (e) {
                    toast(errorMessage(e), 'bad')
                  }
                  setDeleting(null)
                }}
              >
                Delete
              </button>
            </>
          }
        >
          <p>Modules and quizzes that use it go back to no preset. Their quizzes and attempts stay as they are.</p>
        </Dialog>
      ) : null}
    </div>
  )
}

function NumberOrNone({
  id,
  value,
  onChange,
  min,
  max,
  unit,
  label,
  fallback
}: {
  fallback: number
  id: string
  value: number | null
  onChange: (v: number | null) => void
  min: number
  max: number
  unit: string
  label: string
}) {
  return (
    <div className="limit-row">
      <Toggle id={`${id}-on`} checked={value !== null} onChange={(on) => onChange(on ? fallback : null)} label={label} />
      {value !== null ? (
        <label className="limit-input">
          <input
            id={id}
            type="number"
            className="input input-num mono"
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(Number(e.target.value) || min)}
            aria-label={label}
          />
          <span className="muted">{unit}</span>
        </label>
      ) : null}
    </div>
  )
}

function PresetDialog({ id, start, onClose }: { id: string | null; start: PresetInput; onClose: () => void }) {
  const [p, setP] = useState<PresetInput>(start)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const set = (patch: Partial<PresetInput>): void => setP({ ...p, ...patch })
  const builtIn = id !== null && isBuiltInPresetId(id)
  const save = async (): Promise<void> => {
    try {
      const saved = await api('presets:save', { id, preset: { ...p, lastOption: p.lastOption?.trim() || null } })
      presetsChanged()
      toast(builtIn ? `${saved.name} saved. Modules and quizzes using it follow the change.` : `${saved.name} saved. Choose it in a module’s or quiz’s settings.`, 'good')
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={id ? `Edit ${start.name}` : 'New preset'}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} data-testid="save-preset">
            Save
          </button>
        </>
      }
    >
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Field label="Name" htmlFor="pr-name" hint={builtIn ? 'Tally’s presets keep their names. Copy it to make one with another name.' : 'As menus show it, and the name to use in a tally.json settings file.'}>
        <input
          id="pr-name"
          className="input"
          value={p.name}
          maxLength={40}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. MATH1 midterm"
          autoFocus={!builtIn}
          readOnly={builtIn}
        />
      </Field>
      <Field label="Scoring" htmlFor="pr-scoring">
        <select id="pr-scoring" className="input" value={p.scoring} onChange={(e) => set({ scoring: e.target.value as MarkingMode })}>
          {SCORING.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label} ({SCORING_WORDS[s.value]})
            </option>
          ))}
        </select>
      </Field>
      <Field label="Time limit" htmlFor="pr-time">
        <label className="limit-input">
          <input id="pr-time" type="number" className="input input-num mono" min={1} max={600} value={p.timeLimitMinutes} onChange={(e) => set({ timeLimitMinutes: Number(e.target.value) || 1 })} />
          <span className="muted">minutes</span>
        </label>
      </Field>
      <NumberOrNone
        id="pr-count"
        label="The exam has a set number of questions (sets the On pace target)"
        value={p.questionCount}
        onChange={(v) => set({ questionCount: v })}
        min={1}
        max={500}
        unit="questions"
        fallback={20}
      />
      <NumberOrNone id="pr-marks" label="Every question is worth the same marks" value={p.marksPerQuestion} onChange={(v) => set({ marksPerQuestion: v })} min={1} max={100} unit="marks" fallback={1} />
      <NumberOrNone id="pr-options" label="Every question has the same number of options" value={p.optionsPerQuestion} onChange={(v) => set({ optionsPerQuestion: v })} min={2} max={26} unit="options" fallback={5} />
      <Toggle id="pr-single" checked={p.answers === 'single'} onChange={(on) => set({ answers: on ? 'single' : 'any' })} label="Exactly one right answer per question" />
      <Field label="Last option always reads (optional)" htmlFor="pr-last" hint="For exams whose last option is fixed, such as “None of the other answers”.">
        <input id="pr-last" className="input" value={p.lastOption ?? ''} maxLength={120} onChange={(e) => set({ lastOption: e.target.value || null })} />
      </Field>
      <Toggle
        id="pr-warn"
        checked={p.warnUnanswered}
        onChange={(v) => set({ warnUnanswered: v })}
        label="Warn about blank answers before submitting"
        description="Useful when a blank scores the same as a wrong answer, so guessing costs nothing."
      />
      <p className="muted small preset-preview" data-testid="preset-preview">
        {describePreset({ ...p, equalMarks: p.marksPerQuestion !== null, penalties: p.scoring === 'moodle' || p.scoring === 'custom', wantsOptionMarks: p.scoring === 'custom' })}
      </p>
    </Dialog>
  )
}
