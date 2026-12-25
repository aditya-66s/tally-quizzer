import { useEffect, useState } from 'react'
import type { ExplainStatus, PackScope, QuizRow, StudyPackRow } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { fmtDateTime } from '../lib/format'
import { go, href } from '../lib/router'
import { ClaudeLogo } from './Brand'
import { Icon } from './Icon'
import { Dialog, Toggle, useLoad, useToast } from './ui'

// Study packs: made by Claude from your mistakes in chosen quizzes.

/** A module's study packs, and the button to make one. */
export function PacksSection({ moduleId, archived }: { moduleId: number; archived: boolean }) {
  const { data, reload } = useLoad(() => api('packs:list', { moduleId }), [moduleId])
  const [making, setMaking] = useState(false)
  if (!data) return null
  return (
    <section className="section" aria-labelledby="packs-h" data-testid="packs">
      <div className="section-head">
        <h2 id="packs-h">Study packs</h2>
        {!archived ? (
          <div className="section-tools">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMaking(true)} data-testid="new-pack">
              <ClaudeLogo size={14} /> Make a study pack
            </button>
          </div>
        ) : null}
      </div>
      {data.length === 0 ? (
        <p className="muted small">Claude turns your mistakes into a short report and a set of slides on the ideas behind them, with practice questions if you want them.</p>
      ) : (
        <ul className="pack-list">
          {data.map((p) => (
            <PackRow key={p.id} p={p} />
          ))}
        </ul>
      )}
      <PackDialog
        open={making}
        moduleId={moduleId}
        quizIds={null}
        onClose={() => setMaking(false)}
        onMade={() => {
          setMaking(false)
          reload()
        }}
      />
    </section>
  )
}

function PackRow({ p }: { p: StudyPackRow }) {
  return (
    <li>
      <a className="pack-row" href={href({ name: 'pack', id: p.id })} data-testid="pack-row">
        <Icon name="file" size={16} />
        <span className="pack-row-title">{p.title}</span>
        <span className="faint small">
          {p.concepts} {p.concepts === 1 ? 'slide' : 'slides'} · {fmtDateTime(p.createdAt)}
        </span>
      </a>
    </li>
  )
}

/** Choose what a pack covers and make it: with Claude here, or by copying the request to Claude. */
export function PackDialog({
  open,
  moduleId,
  quizIds,
  onClose,
  onMade
}: {
  open: boolean
  moduleId: number
  /** Fixed quizzes (from a result), or null to choose. */
  quizIds: number[] | null
  onClose: () => void
  onMade: (id: number) => void
}) {
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null)
  const [chosen, setChosen] = useState<number[]>([])
  const [practice, setPractice] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ExplainStatus | null>(null)
  const [pasting, setPasting] = useState(false)
  const [reply, setReply] = useState('')
  const [copied, setCopied] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (!open) return
    setError(null)
    api('notes:explainStatus', null).then(setStatus, () => setStatus({ claudeCode: false, aiKey: false }))
    if (quizIds) return
    api('modules:detail', { id: moduleId })
      .then((d) => {
        const done = d.quizzes.filter((q) => q.attemptCount > 0 && !q.archivedAt)
        setQuizzes(done)
        setChosen(done.map((q) => q.id))
      })
      .catch(() => setQuizzes([]))
  }, [open, moduleId, quizIds])

  const scope: PackScope = { moduleId, quizIds: quizIds ?? chosen, practice }
  const ready = quizIds !== null || chosen.length > 0
  const canRun = !!status && (status.claudeCode || status.aiKey)
  const made = (r: { pack: StudyPackRow; draftId: number | null; practiceProblem: string | null }): void => {
    toast(r.draftId ? 'Study pack made. Its practice questions are waiting as a draft quiz in the module.' : 'Study pack made.', 'good')
    if (r.practiceProblem) toast(r.practiceProblem, 'bad')
    onMade(r.pack.id)
    go({ name: 'pack', id: r.pack.id })
  }
  const run = async (f: () => Promise<{ pack: StudyPackRow; draftId: number | null; practiceProblem: string | null }>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      made(await f())
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="Make a study pack"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {busy ? (
            <button type="button" className="btn btn-ghost" onClick={() => void api('packs:cancel', null)}>
              Stop
            </button>
          ) : null}
          {pasting ? (
            <button type="button" className="btn btn-primary" disabled={busy || !reply.trim() || !ready} onClick={() => void run(() => api('packs:fromReply', { ...scope, reply }))} data-testid="pack-save-reply">
              Make it from the reply
            </button>
          ) : canRun ? (
            <button type="button" className="btn btn-brand" disabled={busy || !ready} onClick={() => void run(() => api('packs:make', scope))} data-testid="pack-make">
              <ClaudeLogo size={16} /> {busy ? 'Claude is writing it…' : 'Make it with Claude'}
            </button>
          ) : null}
        </>
      }
    >
      <div className="pack-dialog">
        {quizIds ? null : quizzes === null ? null : quizzes.length === 0 ? (
          <p className="muted">Finish a quiz in this module first: a study pack is made from your answers.</p>
        ) : (
          <fieldset className="claude-materials">
            <legend className="field-label">From your mistakes in</legend>
            {quizzes.map((q) => (
              <label key={q.id} className="check-row">
                <input
                  type="checkbox"
                  checked={chosen.includes(q.id)}
                  onChange={(e) => setChosen((c) => (e.target.checked ? [...c, q.id] : c.filter((x) => x !== q.id)))}
                  disabled={busy}
                />
                <span>{q.title}</span>
              </label>
            ))}
          </fieldset>
        )}
        <Toggle checked={practice} onChange={setPractice} label="Practice questions too" description="Saved as a draft quiz in the module for you to check first." />
        {status && !canRun && !pasting ? (
          <p className="small muted">To make it here, install Claude Code or add an AI key in Settings. Or copy the request to Claude, then paste its reply.</p>
        ) : null}
        {pasting ? (
          <textarea className="input" rows={6} placeholder="Paste Claude's reply here" value={reply} onChange={(e) => setReply(e.target.value)} data-testid="pack-reply" />
        ) : null}
        {error ? (
          <p className="small error-text" role="alert">
            {error}
          </p>
        ) : null}
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy || !ready}
            onClick={async () => {
              try {
                await api('help:copy', { text: await api('packs:prompt', scope) })
                setCopied(true)
                setPasting(true)
                setTimeout(() => setCopied(false), 2000)
              } catch (e) {
                setError(errorMessage(e))
              }
            }}
            data-testid="pack-copy"
          >
            <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy the request for Claude'}
          </button>
          {!pasting ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPasting(true)} disabled={busy}>
              Paste a reply
            </button>
          ) : null}
        </div>
      </div>
    </Dialog>
  )
}
