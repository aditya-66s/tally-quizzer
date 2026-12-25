import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MaterialNote, NoteColour, ViewerMaterial } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { Icon } from '../components/Icon'
import { AskBox, MarkedText, NoteCard, PdfMarks, readSelection, SelectionBar, type Picked } from '../components/Notes'
import { ErrorNote, Loading, Segmented, Swatch, useLoad, useToast } from '../components/ui'
import { openPdf, type PDFDocumentLoadingTask, type PDFDocumentProxy, type PDFPageProxy } from '../lib/pdfjs'
import { href } from '../lib/router'

// Reading a module's material inside Tally: a PDF as it looks (drawn with PDF.js), or any file's
// text page by page. Opens at a page when asked (a question's source), else where you left off.

const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
const memoryKey = (id: number): string => `tally.viewer.${id}`

/** Where you were in a material last time: page and zoom, on this computer. */
function remembered(id: number): { page: number; zoom: number | null } {
  try {
    const v = JSON.parse(localStorage.getItem(memoryKey(id)) ?? '{}') as { page?: unknown; zoom?: unknown }
    return { page: typeof v.page === 'number' && v.page > 0 ? v.page : 1, zoom: typeof v.zoom === 'number' ? v.zoom : null }
  } catch {
    return { page: 1, zoom: null }
  }
}

export function ViewerPage({ id, page, back }: { id: number; page: number | null; back: string | null }) {
  const { data, error } = useLoad(() => api('viewer:material', { id }), [id])
  if (error) return <div className="page"><ErrorNote>{error}</ErrorNote></div>
  if (!data) return <Loading label="Opening" />
  return <Viewer m={data} start={page ?? remembered(id).page} back={back} key={`${id}:${page ?? ''}`} />
}

function Viewer({ m, start, back }: { m: ViewerMaterial; start: number; back: string | null }) {
  const [mode, setMode] = useState<'pdf' | 'text'>(m.hasPdf ? 'pdf' : 'text')
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const taskRef = useRef<PDFDocumentLoadingTask | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number | 'fit'>(remembered(m.id).zoom ?? 'fit')
  const [current, setCurrent] = useState(start)
  const [jump, setJump] = useState<{ page: number; n: number }>({ page: start, n: 0 })
  const word = m.pageWord ?? 'Page'
  const toast = useToast()
  const [notes, setNotes] = useState<MaterialNote[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [asking, setAsking] = useState<{ page: number; quote: string; rects: Picked['rects']; noteId: number | null } | null>(null)
  const [panel, setPanel] = useState(false)
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api('notes:list', { materialId: m.id })
      .then((list) => {
        setNotes(list)
        if (list.length) setPanel(true)
      })
      .catch(() => undefined)
  }, [m.id])
  const put = useCallback((n: MaterialNote) => setNotes((all) => [...all.filter((x) => x.id !== n.id), n].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt) || a.id - b.id)), [])

  // Text chosen on a page: show the toolbar over it.
  useEffect(() => {
    const el = body.current
    if (!el) return
    const up = (): void => {
      // After the browser has settled the selection.
      setTimeout(() => setPicked(readSelection(el, mode === 'pdf')), 0)
    }
    const clear = (e: MouseEvent): void => {
      if (!(e.target as HTMLElement).closest('.selection-bar')) setPicked(null)
    }
    const scrolled = (): void => setPicked(null)
    el.addEventListener('mouseup', up)
    el.addEventListener('keyup', up)
    el.addEventListener('mousedown', clear)
    el.addEventListener('scroll', scrolled, true)
    return () => {
      el.removeEventListener('scroll', scrolled, true)
      el.removeEventListener('mouseup', up)
      el.removeEventListener('keyup', up)
      el.removeEventListener('mousedown', clear)
    }
  }, [mode])

  const highlight = async (colour: NoteColour, withNote: boolean): Promise<void> => {
    if (!picked) return
    try {
      const n = await api('notes:add', { materialId: m.id, page: picked.page, quote: picked.quote, rects: picked.rects, colour, note: null })
      put(n)
      setSelected(n.id)
      setPanel(true)
      if (withNote) setEditingNew(n.id)
    } catch (e) {
      toast(errorMessage(e), 'bad')
    }
    window.getSelection()?.removeAllRanges()
    setPicked(null)
  }
  const [editingNew, setEditingNew] = useState<number | null>(null)
  const pickNote = useCallback(
    (id: number) => {
      setSelected(id)
      setPanel(true)
    },
    []
  )
  const pageLabel = (p: number): string => (m.pageWord ? `${m.pageWord.toLowerCase()} ${p}` : m.label)

  useEffect(() => {
    if (mode !== 'pdf' || pdf) return
    let gone = false
    api('viewer:pdf', { id: m.id })
      .then((bytes) => openPdf(bytes))
      .then(async (task) => {
        taskRef.current = task
        const doc = await task.promise
        if (!gone) setPdf(doc)
      })
      .catch((e: unknown) => {
        if (gone) return
        setPdfError(errorMessage(e))
        setMode('text')
      })
    return () => {
      gone = true
    }
  }, [mode, pdf, m.id])
  // Close the PDF when leaving.
  useEffect(() => () => void taskRef.current?.destroy(), [])

  const total = mode === 'pdf' && pdf ? pdf.numPages : m.pages.length
  const goTo = useCallback((p: number) => setJump((j) => ({ page: Math.max(1, Math.min(total, p)), n: j.n + 1 })), [total])

  // Remember the page and zoom for next time.
  useEffect(() => {
    localStorage.setItem(memoryKey(m.id), JSON.stringify({ page: current, zoom: zoom === 'fit' ? null : zoom }))
  }, [m.id, current, zoom])

  // Keys: arrows or Page Up/Down move a page, + and − zoom.
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !e.altKey)) goTo(current + 1)
      else if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !e.altKey)) goTo(current - 1)
      else if (mode === 'pdf' && (e.key === '+' || e.key === '=') && !e.metaKey && !e.ctrlKey) setZoom((z) => step(z, 1))
      else if (mode === 'pdf' && e.key === '-' && !e.metaKey && !e.ctrlKey) setZoom((z) => step(z, -1))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [current, goTo, mode])

  return (
    <div className="viewer" data-testid="viewer">
      <header className="viewer-bar">
        <a className="btn btn-ghost btn-sm" href={back ?? href({ name: 'module', id: m.moduleId })} data-testid="viewer-back">
          <Icon name="arrowLeft" size={16} /> Back
        </a>
        <div className="viewer-title">
          <Swatch colour={m.moduleColour} />
          <span className="viewer-name" title={m.filename}>
            {m.label}
          </span>
          <span className="muted small">{m.moduleName}</span>
        </div>
        <div className="viewer-pages" role="group" aria-label={`${word}s`}>
          <button type="button" className="icon-btn" onClick={() => goTo(current - 1)} disabled={current <= 1} aria-label={`Previous ${word.toLowerCase()}`}>
            <Icon name="arrowLeft" size={16} />
          </button>
          <label className="viewer-page-input">
            <span className="sr-only">{word}</span>
            <input
              className="input input-num mono"
              type="number"
              min={1}
              max={total}
              value={current}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isInteger(n) && n >= 1 && n <= total) goTo(n)
              }}
              data-testid="viewer-page"
            />
          </label>
          <span className="muted small num" data-testid="viewer-total">
            of {total}
          </span>
          <button type="button" className="icon-btn" onClick={() => goTo(current + 1)} disabled={current >= total} aria-label={`Next ${word.toLowerCase()}`}>
            <Icon name="arrowRight" size={16} />
          </button>
        </div>
        {mode === 'pdf' ? (
          <div className="viewer-zoom" role="group" aria-label="Zoom">
            <button type="button" className="icon-btn" onClick={() => setZoom((z) => step(z, -1))} aria-label="Zoom out">
              −
            </button>
            <button type="button" className={zoom === 'fit' ? 'btn btn-ghost btn-sm is-on' : 'btn btn-ghost btn-sm'} onClick={() => setZoom('fit')} aria-pressed={zoom === 'fit'}>
              Fit width
            </button>
            <button type="button" className="icon-btn" onClick={() => setZoom((z) => step(z, 1))} aria-label="Zoom in">
              +
            </button>
          </div>
        ) : null}
        <a
          className="btn btn-ghost btn-sm"
          href={href({ name: 'upload', moduleId: m.moduleId, materialIds: [m.id], page: m.pageWord ? current : null })}
          data-testid="quiz-page"
          title={m.pageWord ? `Make a quiz from ${word.toLowerCase()} ${current}` : 'Make a quiz from this material'}
        >
          <Icon name="play" size={14} /> {m.pageWord ? `Quiz me on this ${word.toLowerCase()}` : 'Quiz me on this'}
        </a>
        <button type="button" className={panel ? 'btn btn-ghost btn-sm is-on' : 'btn btn-ghost btn-sm'} onClick={() => setPanel((v) => !v)} aria-pressed={panel} data-testid="notes-toggle">
          <Icon name="note" size={14} /> Notes{notes.length ? <span className="count-pill num">{notes.length}</span> : null}
        </button>
        {m.hasPdf ? (
          <Segmented
            label="Show"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'pdf', label: 'Page' },
              { value: 'text', label: 'Text' }
            ]}
          />
        ) : null}
      </header>
      {pdfError ? <p className="viewer-note muted small">{pdfError}</p> : null}
      <div className="viewer-body">
        <div className="viewer-main" ref={body}>
          {mode === 'pdf' ? (
            pdf ? (
              <PdfPages pdf={pdf} zoom={zoom} jump={jump} onPage={setCurrent} notes={notes} selected={selected} onPick={pickNote} />
            ) : (
              <Loading label="Opening the PDF" />
            )
          ) : (
            <TextPages m={m} jump={jump} onPage={setCurrent} notes={notes} selected={selected} onPick={pickNote} />
          )}
          {picked ? (
            <SelectionBar
              picked={picked}
              onHighlight={(c) => void highlight(c, false)}
              onNote={() => void highlight('yellow', true)}
              onExplain={() => {
                setAsking({ page: picked.page, quote: picked.quote, rects: picked.rects, noteId: null })
                setPanel(true)
                setPicked(null)
              }}
            />
          ) : null}
        </div>
        {panel ? (
          <aside className="notes-panel" aria-label="Notes" data-testid="notes-panel">
            {asking ? (
              <AskBox
                key={`${asking.page}:${asking.quote}:${asking.noteId ?? ''}`}
                materialId={m.id}
                page={asking.page}
                quote={asking.quote}
                rects={asking.rects}
                noteId={asking.noteId}
                pageLabel={pageLabel(asking.page)}
                onAnswered={(n) => {
                  put(n)
                  setSelected(n.id)
                  setAsking(null)
                }}
                onClose={() => setAsking(null)}
              />
            ) : null}
            {notes.length === 0 && !asking ? (
              <p className="small muted notes-empty">Select text on a page to highlight it, add a note, or ask Claude to explain it.</p>
            ) : (
              <ul className="note-list">
                {notes.map((n) => (
                  <NoteCard
                    key={n.id}
                    n={n}
                    word={word}
                    selected={selected === n.id}
                    editNow={editingNew === n.id}
                    onSelect={() => {
                      setSelected(n.id)
                      goTo(n.page)
                    }}
                    onChanged={(x) => {
                      put(x)
                      if (editingNew === x.id) setEditingNew(null)
                    }}
                    onDeleted={() => setNotes((all) => all.filter((x) => x.id !== n.id))}
                    onFollowUp={() => setAsking({ page: n.page, quote: n.quote, rects: n.rects, noteId: n.id })}
                  />
                ))}
              </ul>
            )}
          </aside>
        ) : null}
      </div>
    </div>
  )
}

/** The next zoom step in or out; from "fit width", starting at 100%. */
function step(z: number | 'fit', dir: 1 | -1): number {
  const now = z === 'fit' ? 1 : z
  const i = ZOOMS.findIndex((x) => x >= now - 0.001)
  const at = i < 0 ? ZOOMS.length - 1 : i
  return ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS[at] > now + 0.001 && dir === 1 ? at : at + dir))]
}

/**
 * Follow which page is in view and scroll to a page when asked. Pages are the children of the
 * scroller with data-page.
 */
function usePageScroll(scroller: React.RefObject<HTMLDivElement | null>, jump: { page: number; n: number }, onPage: (p: number) => void, ready: boolean): void {
  // The page just jumped to stays the current page while it is on screen, even when it
  // can't reach the top (the last page) or pages above it change height as they draw.
  const held = useRef<number | null>(null)
  useEffect(() => {
    if (!ready) return
    const el = scroller.current?.querySelector(`[data-page="${jump.page}"]`)
    held.current = el ? jump.page : null
    el?.scrollIntoView({ block: 'start' })
    onPage(jump.page)
  }, [jump, ready, scroller, onPage])
  useEffect(() => {
    const box = scroller.current
    if (!box || !ready) return
    const on = (): void => {
      const frame = box.getBoundingClientRect()
      if (held.current !== null) {
        const el = box.querySelector<HTMLElement>(`[data-page="${held.current}"]`)
        const r = el?.getBoundingClientRect()
        if (r && r.bottom > frame.top + 80 && r.top < frame.bottom - 80) return onPage(held.current)
        held.current = null
      }
      const pages = box.querySelectorAll<HTMLElement>('[data-page]')
      if (pages.length && box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) {
        return onPage(Number(pages[pages.length - 1].dataset.page))
      }
      const top = frame.top + 80
      let best = 1
      for (const el of pages) {
        if (el.getBoundingClientRect().top <= top) best = Number(el.dataset.page)
        else break
      }
      onPage(best)
    }
    // Scrolling by hand ends the hold.
    const release = (): void => {
      held.current = null
    }
    box.addEventListener('scroll', on, { passive: true })
    for (const ev of ['wheel', 'touchstart', 'pointerdown'] as const) box.addEventListener(ev, release, { passive: true })
    return () => {
      box.removeEventListener('scroll', on)
      for (const ev of ['wheel', 'touchstart', 'pointerdown'] as const) box.removeEventListener(ev, release)
    }
  }, [scroller, onPage, ready])
}

interface Marks {
  notes: MaterialNote[]
  selected: number | null
  onPick: (id: number) => void
}

function PdfPages({ pdf, zoom, jump, onPage, notes, selected, onPick }: { pdf: PDFDocumentProxy; zoom: number | 'fit'; jump: { page: number; n: number }; onPage: (p: number) => void } & Marks) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [first, setFirst] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    void pdf.getPage(1).then((p) => {
      const v = p.getViewport({ scale: 1 })
      setFirst({ w: v.width, h: v.height })
    })
  }, [pdf])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // CSS pixels per PDF point.
  const scale = first && width ? (zoom === 'fit' ? Math.min(3, Math.max(0.3, (width - 48 - 64) / first.w)) : zoom * (96 / 72)) : 0
  usePageScroll(box, jump, onPage, scale > 0)
  const pages = useMemo(() => Array.from({ length: pdf.numPages }, (_, i) => i + 1), [pdf])
  return (
    <div className="viewer-scroll" ref={box} data-testid="pdf-pages">
      {scale > 0 && first
        ? pages.map((n) => (
            <PdfPage key={n} pdf={pdf} n={n} scale={scale} guess={first} root={box} notes={notes.filter((x) => x.page === n && x.rects)} selected={selected} onPick={onPick} />
          ))
        : null}
    </div>
  )
}

/** One page: drawn when it comes near the view, with its text laid over it so it can be selected. */
function PdfPage({
  pdf,
  n,
  scale,
  guess,
  root,
  notes,
  selected,
  onPick
}: { pdf: PDFDocumentProxy; n: number; scale: number; guess: { w: number; h: number }; root: React.RefObject<HTMLDivElement | null> } & Marks) {
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const textBox = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [near, setNear] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const io = new IntersectionObserver((e) => setNear(e.some((x) => x.isIntersecting)), { root: root.current, rootMargin: '150% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [root])
  useEffect(() => {
    if (near && !page) void pdf.getPage(n).then(setPage, () => setFailed(true))
  }, [near, page, pdf, n])

  const size = page ? page.getViewport({ scale }) : null
  const w = size ? size.width : guess.w * scale
  const h = size ? size.height : guess.h * scale

  useEffect(() => {
    if (!page || !near || !canvas.current || !textBox.current) return
    const viewport = page.getViewport({ scale })
    const ratio = window.devicePixelRatio || 1
    const c = canvas.current
    c.width = Math.floor(viewport.width * ratio)
    c.height = Math.floor(viewport.height * ratio)
    const task = page.render({ canvas: c, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined })
    task.promise.catch((e: { name?: string }) => {
      if (e?.name !== 'RenderingCancelledException') setFailed(true)
    })
    const box = textBox.current
    box.replaceChildren()
    let layer: { cancel: () => void } | null = null
    void import('pdfjs-dist').then(({ TextLayer }) => {
      const t = new TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport })
      layer = t
      return t.render()
    }).catch(() => undefined)
    return () => {
      task.cancel()
      layer?.cancel()
    }
  }, [page, near, scale])

  return (
    <div
      className="pdf-page"
      ref={holder}
      data-page={n}
      style={{ width: w, height: h, ['--total-scale-factor' as string]: String(scale), ['--scale-round-x' as string]: '1px', ['--scale-round-y' as string]: '1px' }}
      aria-label={`Page ${n}`}
    >
      {near ? <canvas ref={canvas} style={{ width: w, height: h }} /> : null}
      {notes.length ? <PdfMarks notes={notes} selected={selected} onPick={onPick} /> : null}
      {near ? <div className="textLayer" ref={textBox} /> : null}
      {failed ? <p className="pdf-page-failed muted small">This page couldn’t be drawn. Switch to Text to read it.</p> : null}
      <span className="pdf-page-n faint small" aria-hidden="true">
        {n}
      </span>
    </div>
  )
}

function TextPages({ m, jump, onPage, notes, selected, onPick }: { m: ViewerMaterial; jump: { page: number; n: number }; onPage: (p: number) => void } & Marks) {
  const box = useRef<HTMLDivElement>(null)
  usePageScroll(box, jump, onPage, true)
  const word = m.pageWord
  return (
    <div className="viewer-scroll viewer-text" ref={box} data-testid="text-pages">
      {m.pages.map((text, i) => (
        <article key={i} className="text-page" data-page={i + 1} aria-label={word ? `${word} ${i + 1}` : undefined}>
          {word ? <h2 className="text-page-n">{`${word} ${i + 1}`}</h2> : null}
          {text.trim() ? (
            <div className="text-page-body">
              <MarkedText text={text} notes={notes.filter((x) => x.page === i + 1)} selected={selected} onPick={onPick} />
            </div>
          ) : <p className="faint small">No text on this {word?.toLowerCase() ?? 'page'}.</p>}
        </article>
      ))}
    </div>
  )
}
