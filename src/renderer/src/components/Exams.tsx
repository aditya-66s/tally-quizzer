import { useEffect, useState } from 'react'
import type { ExamCountdown, ModuleRow } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { plural } from '../lib/format'
import { href } from '../lib/router'
import { Dialog, ErrorNote, Field, Swatch, useLoad, useToast } from './ui'
import { Icon } from './Icon'

// Exam dates: a countdown, and how much is left to learn. They only inform; nothing is planned or
// locked because of one.

/** Reload when the window comes back into view, so a countdown kept open overnight moves on. */
export function useReloadOnFocus(reload: () => void): void {
  useEffect(() => {
    const on = (): void => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', on)
    window.addEventListener('tally:data-replaced', reload)
    return () => {
      document.removeEventListener('visibilitychange', on)
      window.removeEventListener('tally:data-replaced', reload)
    }
  }, [reload])
}

/** "Today", "Tomorrow", "In 12 days", "3 days ago". */
export function whenLabel(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days > 1) return `In ${days} days`
  return days === -1 ? 'Yesterday' : `${-days} days ago`
}

/** A YYYY-MM-DD day as "Mon 12 Jan 2027", on this computer's calendar. */
export function fmtDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

/** About how long, rounded the way people say it: "about 40 minutes", "about 3 hours". */
function aboutTime(seconds: number): string {
  if (seconds < 90) return 'about a minute'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `about ${minutes} minutes`
  const hours = Math.round(seconds / 1800) / 2
  return `about ${hours} ${hours === 1 ? 'hour' : 'hours'}`
}

function toGoLine(e: ExamCountdown): string {
  if (e.questions === 0) return 'No questions yet.'
  if (e.toGo === 0) return `All ${e.questions} questions secure.`
  const time = e.seconds !== null ? `: ${aboutTime(e.seconds)} to go through them once at your usual pace` : ''
  return `${e.toGo} of ${plural(e.questions, 'question')} not secure yet${time}.`
}

const today = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** On a module's page: its exam date and countdown, or a button to set one. */
export function ExamCard({ module: m }: { module: ModuleRow }) {
  const { data, error, reload } = useLoad(() => api('exams:of', { id: m.id }), [m.id, m.settings.examDate])
  useReloadOnFocus(reload)
  const [editing, setEditing] = useState(false)
  if (error) return <ErrorNote>{error}</ErrorNote>
  return (
    <div className={`exam-card${data && data.daysLeft >= 0 && data.daysLeft <= 7 ? ' is-near' : ''}`} data-testid="exam-card">
      <Icon name="calendar" size={18} />
      {data ? (
        <div className="exam-what">
          <p>
            <strong data-testid="exam-when">{whenLabel(data.daysLeft)}</strong> <span className="muted">· exam on {fmtDay(data.date)}</span>
          </p>
          {data.daysLeft >= 0 ? <p className="muted small" data-testid="exam-to-go">{toGoLine(data)}</p> : <p className="muted small">This exam has passed.</p>}
        </div>
      ) : (
        <p className="exam-what muted">No exam date. Add one for a countdown here and on the dashboard.</p>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)} data-testid="set-exam">
        {data ? 'Change' : 'Add exam date'}
      </button>
      {editing ? (
        <ExamDateDialog
          module={m}
          current={m.settings.examDate}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
            window.dispatchEvent(new Event('tally:exams-changed'))
          }}
        />
      ) : null}
    </div>
  )
}

function ExamDateDialog({ module: m, current, onClose, onSaved }: { module: ModuleRow; current: string | null; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(current ?? '')
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const save = async (value: string | null): Promise<void> => {
    try {
      await api('exams:set', { id: m.id, date: value })
      toast(value ? 'Exam date saved.' : 'Exam date removed.', 'good')
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${m.name} exam`}
      footer={
        <>
          {current ? (
            <button type="button" className="btn btn-ghost" onClick={() => void save(null)} data-testid="clear-exam">
              Remove date
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!date} onClick={() => void save(date)} data-testid="save-exam">
            Save
          </button>
        </>
      }
    >
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Field label="Exam day" htmlFor="exam-date" hint="Tally counts down to it here and on the dashboard. It syncs with the module.">
        <input id="exam-date" type="date" className="input" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
    </Dialog>
  )
}

/** On the dashboard: exams still to come, soonest first. Nothing shows without any. */
export function UpcomingExams() {
  const { data, reload } = useLoad(() => api('exams:upcoming'), [])
  useReloadOnFocus(reload)
  useEffect(() => {
    window.addEventListener('tally:exams-changed', reload)
    return () => window.removeEventListener('tally:exams-changed', reload)
  }, [reload])
  if (!data || data.length === 0) return null
  return (
    <section className="section" aria-labelledby="exams-h" data-testid="upcoming-exams">
      <div className="section-head">
        <h2 id="exams-h">Exams</h2>
      </div>
      <ul className="exam-list">
        {data.map((e) => (
          <li key={e.moduleId} className={e.daysLeft <= 7 ? 'is-near' : undefined}>
            <a href={href({ name: 'module', id: e.moduleId })} className="exam-row" data-testid="exam-row">
              <span className="exam-days">
                <span className="num">{e.daysLeft}</span>
                <span className="small">{e.daysLeft === 1 ? 'day' : 'days'}</span>
              </span>
              <span className="exam-what">
                <span className="exam-module">
                  <Swatch colour={e.moduleColour} /> {e.moduleName}
                </span>
                <span className="muted small">
                  {fmtDay(e.date)} · {toGoLine(e)}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
