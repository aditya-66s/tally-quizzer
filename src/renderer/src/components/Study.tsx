import { useState } from 'react'
import { api, errorCode, errorMessage } from '../api'
import { paceSeconds, presetName, presetOf, type PresetId } from '../../../shared/presets'
import { PresetOptions } from '../lib/presets'
import type { ModuleRow, SetKind, StartSetRequest, StudyOverview } from '../../../shared/types'
import { Dialog, ErrorNote, Field, Segmented, Toggle, useLoad, useToast } from './ui'
import { Icon } from './Icon'
import { plural } from '../lib/format'
import { go, href } from '../lib/router'
import { TopicMap } from './TopicMap'
import { ExamCard } from './Exams'
import { CramDialog } from './Cram'

// Studying a module: its exam preset, date and topics, its weakest questions, mistakes to redo,
// traps that keep catching you, and practice sets drawn from all its quizzes.

/** How many questions Weakest first can ask, besides all of them. */
const WEAKEST_COUNTS = [10, 20, 40]
/** Weakest first's usual length: the preset's question count, or 20. */
export const weakestDefault = (preset: PresetId | null): number => presetOf(preset)?.questionCount ?? 20

export function presetLabel(id: PresetId | null): string {
  return id ? `${presetName(id)} preset` : 'No preset'
}

/** Start a set; offers to start over when one is already open. */
export function useStartSet(): { start: (req: Omit<StartSetRequest, 'replaceInProgress'>, replace?: boolean) => Promise<void>; busy: boolean; error: string | null; clash: (() => void) | null } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clash, setClash] = useState<(() => void) | null>(null)
  const start = async (req: Omit<StartSetRequest, 'replaceInProgress'>, replace = false): Promise<void> => {
    setBusy(true)
    setError(null)
    setClash(null)
    try {
      const s = await api('attempts:startSet', { ...req, replaceInProgress: replace })
      go({ name: 'attempt', id: s.id })
    } catch (e) {
      if (errorCode(e) === 'IN_PROGRESS') {
        setError('You have an unfinished practice set in this module. Finish it from the dashboard, or start this one instead.')
        setClash(() => () => void start(req, true))
      } else setError(errorMessage(e))
      setBusy(false)
    }
  }
  return { start, busy, error, clash }
}

export const base = (moduleId: number, kind: SetKind): Omit<StartSetRequest, 'replaceInProgress'> => ({
  moduleId,
  quizId: null,
  kind,
  count: 200,
  topics: [],
  sources: [],
  traps: [],
  weightWeak: false,
  practice: true,
  showPace: false
})

export function StudySection({ module: m, onChanged }: { module: ModuleRow; onChanged: () => void }) {
  const { data, error, reload } = useLoad(() => api('modules:study', { id: m.id }), [m.id])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [setOpen, setSetOpen] = useState(false)
  const run = useStartSet()
  const [weakest, setWeakest] = useState<number | null>(null)
  const [cramOpen, setCramOpen] = useState(false)
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!data) return null
  const archived = !!m.archivedAt
  const preset = m.settings.preset
  // A module with fewer questions than the number chosen is asked whole.
  const chosen = weakest ?? weakestDefault(preset)
  const weakestCount = chosen < data.questions ? chosen : 200

  return (
    <section className="section study" aria-labelledby="st-h" data-testid="study">
      <div className="section-head">
        <h2 id="st-h">Study</h2>
        <div className="section-tools">
          <span className="tag" data-testid="module-preset">{presetLabel(preset)}</span>
          {data.questions > 0 ? (
            <button type="button" className="btn btn-secondary btn-sm" disabled={archived} onClick={() => setCramOpen(true)} data-testid="cram">
              <Icon name="bolt" size={15} /> Cram
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSettingsOpen(true)} data-testid="module-settings">
            <Icon name="settings" size={16} /> Module settings
          </button>
        </div>
      </div>
      {presetOf(preset) ? <p className="muted small study-preset">{presetOf(preset)?.summary}</p> : null}
      <ExamCard module={m} />

      {data.questions === 0 ? (
        <p className="muted small">Add a quiz to this module to build practice sets from it.</p>
      ) : (
        <>
          <div className="study-actions">
            <div className="study-card">
              <span className="study-num num" data-testid="to-secure-count">{data.questions - data.secure}</span>
              <span className="study-what">not secure yet</span>
              <div className="study-weakest">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={archived || run.busy}
                  onClick={() => void run.start({ ...base(m.id, 'review'), count: weakestCount })}
                  data-testid="start-review"
                >
                  Weakest first
                </button>
                {data.questions > WEAKEST_COUNTS[0] ? (
                  <select
                    className="input input-sm"
                    aria-label="How many questions"
                    value={weakestCount}
                    onChange={(e) => setWeakest(Number(e.target.value))}
                    data-testid="weakest-count"
                  >
                    {[...new Set([...WEAKEST_COUNTS, weakestDefault(preset)])]
                      .filter((n) => n < data.questions)
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    <option value={200}>All {data.questions}</option>
                  </select>
                ) : null}
              </div>
            </div>
            <div className="study-card">
              <span className="study-num num" data-testid="mistake-count">{data.mistakes}</span>
              <span className="study-what">{data.mistakes === 1 ? 'mistake' : 'mistakes'} to redo</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={archived || run.busy || data.mistakes === 0}
                onClick={() => void run.start(base(m.id, 'mistakes'))}
                data-testid="start-mistakes"
              >
                Redo my mistakes
              </button>
            </div>
            <div className="study-card">
              <span className="study-num num">{data.questions}</span>
              <span className="study-what">
                {data.questions === 1 ? 'question' : 'questions'} in the bank, {data.seen} answered
              </span>
              <button type="button" className="btn btn-primary btn-sm" disabled={archived || run.busy} onClick={() => setSetOpen(true)} data-testid="generate-set">
                Generate a set
              </button>
            </div>
          </div>
          {run.error ? (
            <div className="study-error">
              <ErrorNote>{run.error}</ErrorNote>
              {run.clash ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={run.clash}>
                  Start this one instead
                </button>
              ) : null}
            </div>
          ) : null}
          <p className="viz-note">
            Weakest first asks the questions you most need: ones you got wrong last time, then ones you’re still learning, then ones you
            haven’t tried, then the ones you know best. A question is secure once you’ve got it right with a week or more between answers.
          </p>

          <TopicMap study={data} moduleId={m.id} disabled={archived || run.busy} count={weakestDefault(preset)} onStart={(req) => void run.start(req)} />

          <div className="split">
            <div>
              <h3 className="h-small">Traps that catch you</h3>
              {data.traps.length ? (
                <ol className="rank" data-testid="study-traps">
                  {data.traps.slice(0, 8).map((t) => (
                    <li key={t.trap}>
                      <span>{t.trap}</span>
                      <span className="num bad nowrap">{plural(t.total, 'time')}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="muted small">
                  {data.trapTags.length ? 'None yet: no wrong answers on questions with traps.' : 'Tag questions with a traps column to see which mistakes you keep making.'}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {cramOpen ? <CramDialog module={m} study={data} onClose={() => setCramOpen(false)} /> : null}
      {settingsOpen ? (
        <ModuleSettingsDialog
          module={m}
          found={data.topics.map((t) => t.topic)}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => {
            setSettingsOpen(false)
            onChanged()
            reload()
          }}
        />
      ) : null}
      {setOpen ? <GenerateSetDialog module={m} study={data} onClose={() => setSetOpen(false)} /> : null}
    </section>
  )
}

function ModuleSettingsDialog({ module: m, found, onClose, onSaved }: { module: ModuleRow; found: string[]; onClose: () => void; onSaved: () => void }) {
  const [preset, setPreset] = useState<PresetId | ''>(m.settings.preset ?? '')
  const [topics, setTopics] = useState((m.settings.topics.length ? m.settings.topics : []).join('\n'))
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const save = async (): Promise<void> => {
    try {
      await api('modules:settings', {
        id: m.id,
        settings: {
          preset: preset || null,
          topics: topics
            .split(/\n|;/)
            .map((t) => t.trim())
            .filter(Boolean)
        }
      })
      toast('Module settings saved.', 'good')
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${m.name} settings`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} data-testid="save-module-settings">
            Save
          </button>
        </>
      }
    >
      <Field
        label="Exam preset"
        htmlFor="ms-preset"
        hint="Quizzes imported into this module are checked against it and set up like the exam. Practice sets use its scoring and pace."
      >
        <select id="ms-preset" className="select" value={preset} onChange={(e) => setPreset(e.target.value as PresetId | '')}>
          <option value="">None</option>
          <PresetOptions />
        </select>
      </Field>
      {presetOf(preset) ? <p className="muted small">{presetOf(preset)?.summary}</p> : null}
      <p className="faint small">
        Make your own in <a href={href({ name: 'settings', section: 'presets' })}>Settings → Exam presets</a>.
      </p>
      <Field
        label="Topics"
        htmlFor="ms-topics"
        hint="One a line. Statistics and practice sets use these; an import warns about a topic that isn't listed. Leave empty to take topics from the quizzes."
      >
        <textarea id="ms-topics" className="input" rows={6} value={topics} onChange={(e) => setTopics(e.target.value)} placeholder={found.slice(0, 6).join('\n')} />
      </Field>
      {found.length && !topics.trim() ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTopics(found.join('\n'))}>
          Use the topics in this module's quizzes
        </button>
      ) : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </Dialog>
  )
}

export function Chips({ label, all, chosen, onChange, testid }: { label: string; all: string[]; chosen: string[]; onChange: (v: string[]) => void; testid: string }) {
  if (all.length === 0) return null
  return (
    <fieldset className="chips" data-testid={testid}>
      <legend className="field-label">{label}</legend>
      {all.map((x) => {
        const on = chosen.includes(x)
        return (
          <label key={x} className={on ? 'chip on' : 'chip'}>
            <input type="checkbox" checked={on} onChange={() => onChange(on ? chosen.filter((c) => c !== x) : [...chosen, x])} />
            {x}
          </label>
        )
      })}
    </fieldset>
  )
}

function GenerateSetDialog({ module: m, study, onClose }: { module: ModuleRow; study: StudyOverview; onClose: () => void }) {
  const preset = presetOf(m.settings.preset)
  const [count, setCount] = useState(Math.min(study.questions, preset?.questionCount ?? 10))
  const [topics, setTopics] = useState<string[]>([])
  const [sources, setSources] = useState<string[]>([])
  const [traps, setTraps] = useState<string[]>([])
  const [weightWeak, setWeightWeak] = useState(false)
  const [mode, setMode] = useState<'exam' | 'practice'>('exam')
  const [showPace, setShowPace] = useState(false)
  const run = useStartSet()
  const paceSecs = preset ? paceSeconds(preset.timeLimitMinutes, Math.max(1, count), preset.id) : null
  const pace = paceSecs !== null ? Math.round(paceSecs / 6) / 10 : null
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title="Generate a practice set"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {run.clash ? (
            <button type="button" className="btn btn-secondary" onClick={run.clash}>
              Start this one instead
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={run.busy || count < 1}
            onClick={() => void run.start({ ...base(m.id, 'bank'), count, topics, sources, traps, weightWeak, practice: mode === 'practice', showPace })}
            data-testid="start-set"
          >
            Start
          </button>
        </>
      }
    >
      <p className="muted small">
        Questions from every quiz in {m.name}, each once. Questions that share a stem come together, so a set can run a question or two over.
        {preset ? ` Scored like ${preset.name}.` : ''}
      </p>
      <Field label="Questions" htmlFor="set-count">
        <input
          id="set-count"
          className="input input-narrow num"
          type="number"
          min={1}
          max={200}
          value={count}
          onChange={(e) => setCount(Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))))}
        />
      </Field>
      <Chips label="Topics (any of)" all={study.topics.filter((t) => t.questions > 0).map((t) => t.topic)} chosen={topics} onChange={setTopics} testid="set-topics" />
      <Chips label="Sources (any of)" all={study.sources} chosen={sources} onChange={setSources} testid="set-sources" />
      <Chips label="Traps (any of)" all={study.trapTags} chosen={traps} onChange={setTraps} testid="set-traps" />
      <Toggle checked={weightWeak} onChange={setWeightWeak} label="More from my weak topics" description="Topics you score lowest in are picked up to three times as often." />
      <div className="setup-row">
        <Segmented
          label="Mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'exam', label: 'Exam' },
            { value: 'practice', label: 'Practice' }
          ]}
        />
        <span className="muted small">
          {mode === 'practice'
            ? 'No clock; see each answer straight away.'
            : pace
              ? `Timed at the ${preset!.name} pace: ${pace} minutes a question.`
              : 'Untimed: set a preset in Module settings to time sets like the exam.'}
        </span>
      </div>
      {mode === 'exam' && pace ? (
        <Toggle checked={showPace} onChange={setShowPace} label="Show whether I'm on pace" description="A note by the clock says whether you are ahead of or behind the exam pace." />
      ) : null}
      {run.error ? <ErrorNote>{run.error}</ErrorNote> : null}
    </Dialog>
  )
}
