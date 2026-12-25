import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NOTE_COLOURS, type ExplainStatus, type MaterialNote, type NoteColour, type NoteRect } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { ClaudeLogo } from './Brand'
import { Icon } from './Icon'
import { RichText } from './RichText'
import { useToast } from './ui'

// Highlights and notes on a material, and asking Claude about a passage.

/** Text chosen on a page: what it says, and where it is on a PDF page. */
export interface Picked {
  page: number
  quote: string
  rects: NoteRect[] | null
  /** Where to show the toolbar, in the viewer's coordinates. */
  at: { x: number; y: number }
}

export const COLOUR_NAME: Record<NoteColour, string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' }

/**
 * What is selected inside a page of the viewer, or null. Rects are fractions of the page, merged
 * by line, when the page is a drawn PDF page.
 */
export function readSelection(root: HTMLElement, pdf: boolean): Picked | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  const startEl = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) as Element | null
  const pageEl = startEl?.closest<HTMLElement>('[data-page]')
  if (!pageEl || !root.contains(pageEl)) return null
  const quote = sel.toString().replace(/\s+\n/g, '\n').trim()
  if (!quote) return null
  const box = pageEl.getBoundingClientRect()
  let rects: NoteRect[] | null = null
  if (pdf) {
    const lines: NoteRect[] = []
    for (const r of Array.from(range.getClientRects())) {
      if (r.width < 1 || r.height < 1) continue
      // Inside this page only.
      const x = Math.max(r.left, box.left)
      const right = Math.min(r.right, box.right)
      const y = Math.max(r.top, box.top)
      const bottom = Math.min(r.bottom, box.bottom)
      if (right <= x || bottom <= y) continue
      const f = { x: (x - box.left) / box.width, y: (y - box.top) / box.height, w: (right - x) / box.width, h: (bottom - y) / box.height }
      const same = lines.find((l) => Math.abs(l.y - f.y) < f.h * 0.5 && Math.abs(l.h - f.h) < f.h * 0.6 && f.x <= l.x + l.w + 0.02 && f.x + f.w >= l.x - 0.02)
      if (same) {
        const left = Math.min(same.x, f.x)
        same.w = Math.max(same.x + same.w, f.x + f.w) - left
        same.x = left
      } else lines.push(f)
    }
    rects = lines.slice(0, 200).map((r) => ({ x: clamp(r.x), y: clamp(r.y), w: clamp(r.w), h: clamp(r.h) }))
    if (rects.length === 0) rects = null
  }
  const last = range.getBoundingClientRect()
  const rootBox = root.getBoundingClientRect()
  return {
    page: Number(pageEl.dataset.page),
    quote,
    rects,
    // Kept inside the viewer, with room for the toolbar above.
    at: {
      x: Math.max(150, Math.min(rootBox.width - 150, last.left + last.width / 2 - rootBox.left)),
      y: Math.max(52, Math.min(rootBox.height - 8, last.top - rootBox.top))
    }
  }
}

const clamp = (n: number): number => Math.max(0, Math.min(1, Math.round(n * 10000) / 10000))

/** The highlights on one drawn PDF page. */
export function PdfMarks({ notes, selected, onPick }: { notes: MaterialNote[]; selected: number | null; onPick: (id: number) => void }) {
  return (
    <div className="note-marks" aria-hidden="true">
      {notes.flatMap((n) =>
        (n.rects ?? []).map((r, i) => (
          <span
            key={`${n.id}:${i}`}
            className={`note-mark note-${n.colour}${selected === n.id ? ' is-selected' : ''}`}
            style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
            onClick={() => onPick(n.id)}
          />
        ))
      )}
    </div>
  )
}

/** A page's text with its highlights marked, where their words are found. */
export function MarkedText({ text, notes, selected, onPick }: { text: string; notes: MaterialNote[]; selected: number | null; onPick: (id: number) => void }) {
  const spans: { from: number; to: number; note: MaterialNote }[] = []
  for (const n of notes) {
    const at = text.indexOf(n.quote)
    if (at < 0) continue
    const to = at + n.quote.length
    if (spans.some((s) => at < s.to && to > s.from)) continue
    spans.push({ from: at, to, note: n })
  }
  spans.sort((a, b) => a.from - b.from)
  const out: ReactNode[] = []
  let i = 0
  for (const s of spans) {
    if (s.from > i) out.push(text.slice(i, s.from))
    out.push(
      <mark
        key={s.note.id}
        className={`text-mark note-${s.note.colour}${selected === s.note.id ? ' is-selected' : ''}`}
        onClick={() => onPick(s.note.id)}
        data-testid="text-mark"
      >
        {text.slice(s.from, s.to)}
      </mark>
    )
    i = s.to
  }
  out.push(text.slice(i))
  return <>{out}</>
}

/** The buttons over selected text. */
export function SelectionBar({
  picked,
  onHighlight,
  onNote,
  onExplain
}: {
  picked: Picked
  onHighlight: (c: NoteColour) => void
  onNote: () => void
  onExplain: () => void
}) {
  return (
    <div
      className="selection-bar"
      style={{ left: picked.at.x, top: picked.at.y }}
      role="toolbar"
      aria-label="Selected text"
      data-testid="selection-bar"
      onMouseDown={(e) => e.preventDefault()}
    >
      {NOTE_COLOURS.map((c) => (
        <button key={c} type="button" className={`colour-dot note-${c}`} aria-label={`Highlight ${COLOUR_NAME[c].toLowerCase()}`} title={`Highlight ${COLOUR_NAME[c].toLowerCase()}`} onClick={() => onHighlight(c)} data-testid={`highlight-${c}`} />
      ))}
      <span className="selection-sep" />
      <button type="button" className="selection-btn" onClick={onNote} data-testid="add-note">
        <Icon name="note" size={15} /> Note
      </button>
      <button type="button" className="selection-btn" onClick={onExplain} data-testid="explain">
        <ClaudeLogo size={14} /> Explain
      </button>
    </div>
  )
}

/** Asking Claude about a passage: a question (or just "Explain this"), and the answer kept. */
export function AskBox({
  materialId,
  page,
  quote,
  rects,
  noteId,
  pageLabel,
  onAnswered,
  onClose
}: {
  materialId: number
  page: number
  quote: string
  rects: NoteRect[] | null
  noteId: number | null
  pageLabel: string
  onAnswered: (n: MaterialNote) => void
  onClose: () => void
}) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState<ExplainStatus | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const toast = useToast()
  useEffect(() => {
    api('notes:explainStatus', null).then(setStatus, () => setStatus({ claudeCode: false, aiKey: false }))
    input.current?.focus()
  }, [])
  const req = { materialId, page, quote, rects, question: question.trim() || null, noteId }
  const canRun = !!status && (status.claudeCode || status.aiKey)

  const ask = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const n = await api('notes:explain', req)
      onAnswered(n)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const copy = async (): Promise<void> => {
    try {
      await api('help:copy', { text: await api('notes:explainPrompt', req) })
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      toast(errorMessage(e), 'bad')
    }
  }

  return (
    <div className="ask-box" data-testid="ask-box">
      <div className="ask-head">
        <span className="mini-h">
          {noteId ? 'Ask a follow-up' : 'Ask Claude'} · {pageLabel}
        </span>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={busy}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <blockquote className="ask-quote">{quote.length > 400 ? `${quote.slice(0, 400)}…` : quote}</blockquote>
      <textarea
        ref={input}
        className="input ask-input"
        rows={2}
        maxLength={1000}
        placeholder="Explain this (or type your own question)"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && canRun && !busy) {
            e.preventDefault()
            void ask()
          }
        }}
        disabled={busy}
        data-testid="ask-question"
      />
      {error ? <p className="small error-text" role="alert">{error}</p> : null}
      {status && !canRun ? (
        <p className="small muted" data-testid="ask-setup">
          To get answers here, install Claude Code or add an AI key in Settings. Or copy the question and paste it into Claude.
        </p>
      ) : null}
      <div className="row-wrap">
        {canRun ? (
          busy ? (
            <>
              <span className="small muted" aria-live="polite" data-testid="ask-busy">
                Claude is answering…
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void api('notes:cancelExplain', null)}>
                Stop
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-brand btn-sm" onClick={() => void ask()} data-testid="ask-send">
              <ClaudeLogo size={14} /> {question.trim() ? 'Ask' : 'Explain this'}
            </button>
          )
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()} disabled={busy} data-testid="ask-copy">
          <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy for Claude'}
        </button>
      </div>
    </div>
  )
}

/** One note in the list beside the page. */
export function NoteCard({
  n,
  word,
  selected,
  editNow = false,
  onSelect,
  onChanged,
  onDeleted,
  onFollowUp
}: {
  n: MaterialNote
  word: string
  selected: boolean
  editNow?: boolean
  onSelect: () => void
  onChanged: (n: MaterialNote) => void
  onDeleted: () => void
  onFollowUp: () => void
}) {
  const [editing, setEditing] = useState(editNow)
  const [draft, setDraft] = useState(n.note ?? '')
  const toast = useToast()
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const save = async (patch: { colour?: NoteColour; note?: string | null }): Promise<void> => {
    try {
      onChanged(await api('notes:update', { id: n.id, ...patch }))
    } catch (e) {
      toast(errorMessage(e), 'bad')
    }
  }
  return (
    <li ref={ref} className={`note-card note-edge-${n.colour}${selected ? ' is-selected' : ''}`} data-testid="note-card">
      <button type="button" className="note-quote" onClick={onSelect} title={`Go to ${word.toLowerCase()} ${n.page}`}>
        <span className="note-page faint small num">
          {word.slice(0, 1).toLowerCase()}. {n.page}
        </span>
        <span className="note-quote-text">{n.quote.length > 220 ? `${n.quote.slice(0, 220)}…` : n.quote}</span>
      </button>
      {editing ? (
        <div className="note-edit">
          <textarea
            className="input"
            rows={3}
            maxLength={4000}
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Your note"
            data-testid="note-text"
          />
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await save({ note: draft.trim() || null })
                setEditing(false)
              }}
              data-testid="save-note"
            >
              Save
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : n.note ? (
        <p className="note-text" data-testid="note-body">
          {n.note}
        </p>
      ) : null}
      {n.answer ? (
        <div className="note-answer" data-testid="note-answer">
          <span className="mini-h">
            <ClaudeLogo size={12} /> {n.question ?? 'Explain this'}
          </span>
          <RichText text={n.answer} className="note-answer-text" />
          {n.answeredBy ? <span className="faint small">Answered by {n.answeredBy}</span> : null}
        </div>
      ) : null}
      <div className="note-actions">
        {NOTE_COLOURS.map((c) => (
          <button
            key={c}
            type="button"
            className={`colour-dot colour-dot-sm note-${c}${c === n.colour ? ' is-on' : ''}`}
            aria-label={`${COLOUR_NAME[c]}`}
            aria-pressed={c === n.colour}
            onClick={() => void save({ colour: c })}
          />
        ))}
        <span className="note-actions-gap" />
        <button
          type="button"
          className="icon-btn"
          title={n.note ? 'Edit note' : 'Add a note'}
          aria-label={n.note ? 'Edit note' : 'Add a note'}
          onClick={() => {
            setDraft(n.note ?? '')
            setEditing(true)
          }}
          data-testid="edit-note"
        >
          <Icon name="edit" size={14} />
        </button>
        <button type="button" className="icon-btn" title={n.answer ? 'Ask a follow-up' : 'Ask Claude'} aria-label="Ask Claude" onClick={onFollowUp} data-testid="note-ask">
          <ClaudeLogo size={14} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Delete"
          aria-label="Delete note"
          onClick={async () => {
            try {
              await api('notes:delete', { id: n.id })
              onDeleted()
            } catch (e) {
              toast(errorMessage(e), 'bad')
            }
          }}
          data-testid="delete-note"
        >
          <Icon name="trash" size={14} />
        </button>
      </div>
    </li>
  )
}
