import { useEffect, useState } from 'react'
import { CRAM_MINUTES, cramSecondsLeft } from '../../../shared/cram'
import type { CramInfo, ModuleRow, StudyOverview } from '../../../shared/types'
import { api, errorCode, errorMessage } from '../api'
import { fmtClock, plural } from '../lib/format'
import { go, href } from '../lib/router'
import { Chips } from './Study'
import { Dialog, ErrorNote, Segmented, useLoad } from './ui'
import { Icon } from './Icon'
import { useReloadOnFocus } from './Exams'

// Cram mode: short rounds of eight against the clock, the questions you most need first. What you
// miss comes back in the next round until you get it right.

/** A question's text as one plain line for a list: code fences, backticks and maths marks dropped. */
export function plainLine(text: string, max = 110): string {
  const t = text
    .replace(/```[a-z0-9+-]*\n?/gi, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\$\$?([^$]*)\$\$?/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '[$1]')
    .replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** Seconds left in a cram session, ticking each second; null outside one. */
export function useCramClock(cram: CramInfo | undefined): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!cram) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [cram])
  return cram ? cramSecondsLeft(cram, new Date(now)) : null
}

/** The dialog that starts a session: how long, and which topics. */
export function CramDialog({ module: m, study, onClose }: { module: ModuleRow; study: StudyOverview; onClose: () => void }) {
  const [minutes, setMinutes] = useState<string>('20')
  const [topics, setTopics] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clash, setClash] = useState(false)
  const all = study.topics.filter((t) => t.questions > 0).map((t) => t.topic)
  const start = async (replace: boolean): Promise<void> => {
    setBusy(true)
    setError(null)
    setClash(false)
    try {
      const s = await api('cram:start', { moduleId: m.id, minutes: Number(minutes), topics, replaceInProgress: replace })
      go({ name: 'attempt', id: s.id })
    } catch (e) {
      if (errorCode(e) === 'IN_PROGRESS') {
        setError('You have an unfinished practice set in this module. Finish it from the dashboard, or start cramming instead.')
        setClash(true)
      } else setError(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title="Cram"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {clash ? (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void start(true)}>
              Discard it and cram
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void start(false)} data-testid="start-cram">
            <Icon name="bolt" size={15} /> Start cramming
          </button>
        </>
      }
    >
      <p className="muted small">
        Rounds of eight questions, the ones you most need first, with each answer shown straight away. Anything you miss comes back in the
        next round until you get it right. The clock keeps running between rounds. Written questions are left out, since they need marking.
      </p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="setup-row">
        <Segmented label="How long" value={minutes} onChange={setMinutes} options={CRAM_MINUTES.map((n) => ({ value: String(n), label: `${n} min` }))} />
      </div>
      <Chips label="Topics (leave all off for the whole module)" all={all} chosen={topics} onChange={setTopics} testid="cram-topics" />
    </Dialog>
  )
}

/** On a cram round's results: the session so far, and the next round. */
export function CramPanel({ attemptId }: { attemptId: number }) {
  const { data, error, reload } = useLoad(() => api('cram:status', { attemptId }), [attemptId])
  useReloadOnFocus(reload)
  const left = useCramClock(data?.cram)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // When the time runs out while you read, the button goes.
  useEffect(() => {
    if (left === 0 && data?.more) reload()
  }, [left, data?.more, reload])
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!data) return null
  const next = async (): Promise<void> => {
    setBusy(true)
    setProblem(null)
    try {
      const s = await api('cram:next', { attemptId: data.inProgressAttemptId ?? attemptId })
      go({ name: 'attempt', id: s.id })
    } catch (e) {
      setProblem(errorMessage(e))
      setBusy(false)
    }
  }
  const right = data.rounds.reduce((n, r) => n + r.right, 0)
  const answered = data.rounds.reduce((n, r) => n + r.questions, 0)
  const over = (left ?? 0) === 0
  return (
    <section className="card cram-panel" aria-labelledby="cram-h" data-testid="cram-panel">
      <div className="cram-head">
        <h2 id="cram-h">
          <Icon name="bolt" size={18} /> Cram session
        </h2>
        <span className={over ? 'cram-clock is-over' : 'cram-clock'} data-testid="cram-left">
          {over ? 'Time is up' : `${fmtClock(left ?? 0)} left`}
        </span>
      </div>
      <p className="muted" data-testid="cram-summary">
        {plural(data.rounds.length, 'round')} · {right} of {plural(answered, 'answer')} right · {plural(data.asked, 'question')} asked
        {data.fixed.length ? ` · ${data.fixed.length} fixed` : ''}
      </p>
      {problem ? <ErrorNote>{problem}</ErrorNote> : null}
      <div className="cram-lists">
        <div>
          <h3 className="h-small">Still to get right</h3>
          {data.stillWeak.length ? (
            <ul className="cram-list" data-testid="cram-weak">
              {data.stillWeak.slice(0, 8).map((q) => (
                <li key={q.key}>{plainLine(q.prompt)}</li>
              ))}
              {data.stillWeak.length > 8 ? <li className="faint">and {data.stillWeak.length - 8} more</li> : null}
            </ul>
          ) : (
            <p className="muted small">Nothing: every question you were asked, you got right last time.</p>
          )}
        </div>
        <div>
          <h3 className="h-small">Fixed this session</h3>
          {data.fixed.length ? (
            <ul className="cram-list" data-testid="cram-fixed">
              {data.fixed.slice(0, 8).map((q) => (
                <li key={q.key}>{plainLine(q.prompt)}</li>
              ))}
              {data.fixed.length > 8 ? <li className="faint">and {data.fixed.length - 8} more</li> : null}
            </ul>
          ) : (
            <p className="muted small">None yet: a question you miss and then get right shows here.</p>
          )}
        </div>
      </div>
      <div className="row-actions">
        {data.inProgressAttemptId !== null ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void next()} data-testid="cram-next">
            Carry on with round {data.rounds.length + 1}
          </button>
        ) : data.more ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void next()} data-testid="cram-next">
            Next round <Icon name="arrowRight" size={16} />
          </button>
        ) : (
          <p className="muted small" data-testid="cram-done">
            {over ? 'That’s the session. Start another from the module to keep going.' : 'You’ve got everything right, so there’s nothing left to ask.'}
          </p>
        )}
        <a className="btn btn-secondary" href={href({ name: 'module', id: data.moduleId })}>
          Back to {data.moduleName}
        </a>
      </div>
    </section>
  )
}
