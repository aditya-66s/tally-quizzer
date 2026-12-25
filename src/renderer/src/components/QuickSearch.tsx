import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { ModuleRow, SearchHit, SearchKind } from '../../../shared/types'
import { api, errorMessage, platform } from '../api'
import { go, type Route } from '../lib/router'
import { Icon, type IconName } from './Icon'
import { Swatch } from './ui'

// Quick search: Ctrl+K (Cmd+K on a Mac) from anywhere but a quiz in progress.

const OPEN = 'tally:quick-search'
export const openQuickSearch = (): void => void window.dispatchEvent(new Event(OPEN))
export const searchKeys = (): string => (platform() === 'darwin' ? '⌘K' : 'Ctrl+K')

type Item = { key: string; kind: SearchKind | 'page'; title: string; detail: string | null; colour: string | null; route: Route }

const KIND: Record<Item['kind'], { label: string; icon: IconName }> = {
  page: { label: 'Go to', icon: 'arrowRight' },
  module: { label: 'Modules', icon: 'folder' },
  quiz: { label: 'Quizzes', icon: 'check' },
  question: { label: 'Questions', icon: 'info' },
  material: { label: 'Materials', icon: 'file' },
  note: { label: 'Notes', icon: 'note' }
}
const ORDER: Item['kind'][] = ['page', 'module', 'quiz', 'question', 'material', 'note']

const PAGES: { title: string; words: string; route: Route }[] = [
  { title: 'Dashboard', words: 'home dashboard', route: { name: 'dashboard' } },
  { title: 'Modules', words: 'modules courses', route: { name: 'modules' } },
  { title: 'New quiz', words: 'new quiz import upload generate make create', route: { name: 'upload', moduleId: null } },
  { title: 'History', words: 'history attempts results past', route: { name: 'history', moduleId: null, quizId: null } },
  { title: 'Settings', words: 'settings preferences options', route: { name: 'settings' } },
  { title: 'Exam presets', words: 'exam presets settings rules', route: { name: 'settings', section: 'presets' } },
  { title: 'Sync', words: 'sync computers drive cloud settings', route: { name: 'settings', section: 'sync' } },
  { title: 'Help', words: 'help guide how csv format', route: { name: 'help', section: null } }
]

function routeOf(h: SearchHit): Route {
  switch (h.kind) {
    case 'module':
      return { name: 'module', id: h.targetId }
    case 'quiz':
    case 'question':
      return { name: 'quiz', id: h.targetId }
    case 'material':
    case 'note':
      return { name: 'viewer', id: h.targetId, page: h.page }
  }
}

/** Text with the typed words marked, built from plain text pieces. */
function Marked({ text, words }: { text: string; words: string[] }): ReactNode {
  if (!words.length) return text
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}

export function QuickSearch({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!enabled) {
      setOpen(false)
      return
    }
    const mac = platform() === 'darwin'
    const onKey = (e: KeyboardEvent): void => {
      // Ctrl+K on a Mac edits text, so only Cmd counts there. Other layouts: go by the key's place.
      const k = e.key.toLowerCase() === 'k' || e.code === 'KeyK'
      if (!k || e.altKey || e.shiftKey || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      if (e.repeat) return
      setOpen((v) => (v ? false : !document.querySelector('dialog[open]:not(.quick-search)')))
    }
    const show = (): void => setOpen(true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener(OPEN, show)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener(OPEN, show)
    }
  }, [enabled])
  return open ? <Palette onClose={() => setOpen(false)} /> : null
}

function Palette({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [text, setText] = useState('')
  const [hits, setHits] = useState<{ text: string; hits: SearchHit[] } | null>(null)
  const [modules, setModules] = useState<ModuleRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const listId = useId()

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
    api('modules:list', { includeArchived: false }).then(setModules, () => undefined)
  }, [])
  useEffect(() => {
    const q = text.trim()
    if (q.length < 2) {
      setHits(null)
      return
    }
    let live = true
    const t = setTimeout(() => {
      api('search:query', { text: q })
        .then((h) => {
          if (!live) return
          setHits({ text: q, hits: h })
          setError(null)
        })
        .catch((e: unknown) => live && setError(errorMessage(e)))
    }, 80)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [text])

  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const pages: Item[] = PAGES.filter((p) => words.every((w) => p.words.includes(w) || p.title.toLowerCase().includes(w))).map((p) => ({
    key: `page:${p.title}`,
    kind: 'page',
    title: p.title,
    detail: null,
    colour: null,
    route: p.route
  }))
  const items: Item[] = words.length
    ? [
        ...pages.slice(0, 4),
        ...(hits?.hits ?? []).map((h) => ({ key: `${h.kind}:${h.id}`, kind: h.kind, title: h.title, detail: h.detail, colour: h.moduleColour, route: routeOf(h) }))
      ]
    : [
        ...modules.slice(0, 8).map((m) => ({ key: `module:${m.id}`, kind: 'module' as const, title: m.name, detail: m.code, colour: m.colour, route: { name: 'module', id: m.id } as Route })),
        ...pages
      ]
  const sorted = ORDER.flatMap((k) => items.filter((i) => i.kind === k))
  const at = Math.min(active, Math.max(0, sorted.length - 1))
  useEffect(() => setActive(0), [text, hits])
  useEffect(() => {
    list.current?.querySelector(`[data-index="${at}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const choose = (i: Item): void => {
    onClose()
    go(i.route)
  }
  const searching = words.length > 0 && text.trim().length >= 2 && hits?.text !== text.trim()

  return (
    <dialog
      ref={dialog}
      className="quick-search"
      aria-label="Search Tally"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
      data-testid="quick-search"
    >
      <div className="qs-box">
        <div className="qs-input-row">
          <Icon name="search" size={18} />
          <input
            className="qs-input"
            autoFocus
            placeholder="Search modules, quizzes, questions, materials and notes"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={sorted.length ? `${listId}-${at}` : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive(Math.min(sorted.length - 1, at + 1))
              else if (e.key === 'ArrowUp') setActive(Math.max(0, at - 1))
              else if (e.key === 'Enter' && sorted[at]) choose(sorted[at])
              else return
              e.preventDefault()
            }}
            data-testid="qs-input"
          />
          <kbd className="qs-kbd">Esc</kbd>
        </div>
        {error ? <p className="qs-empty small">{error}</p> : null}
        <ul className="qs-list" id={listId} role="listbox" ref={list} aria-label="Results">
          {sorted.map((i, n) => {
            const head = n === 0 || sorted[n - 1].kind !== i.kind
            return (
              <li key={i.key} role="presentation">
                {head ? (
                  <div className="qs-head" role="presentation">
                    {words.length || i.kind !== 'module' ? KIND[i.kind].label : 'Your modules'}
                  </div>
                ) : null}
                <div
                  id={`${listId}-${n}`}
                  role="option"
                  aria-selected={n === at}
                  className={n === at ? 'qs-item is-active' : 'qs-item'}
                  data-index={n}
                  data-testid="qs-item"
                  data-kind={i.kind}
                  onMouseMove={() => n !== at && setActive(n)}
                  onClick={() => choose(i)}
                >
                  {i.colour ? <Swatch colour={i.colour as ModuleRow['colour']} size={10} /> : <Icon name={KIND[i.kind].icon} size={15} />}
                  <span className="qs-text">
                    <span className="qs-title">
                      <Marked text={i.title} words={words} />
                    </span>
                    {i.detail ? (
                      <span className="qs-detail">
                        <Marked text={i.detail} words={words} />
                      </span>
                    ) : null}
                  </span>
                  {i.kind !== 'page' && words.length ? <span className="qs-kind faint small">{KIND[i.kind].label.replace(/s$/, '')}</span> : null}
                </div>
              </li>
            )
          })}
        </ul>
        {words.length && !searching && hits && sorted.length === 0 ? (
          <p className="qs-empty small muted" data-testid="qs-empty">
            Nothing matches “{text.trim()}”.
          </p>
        ) : null}
        <div className="qs-foot faint small">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
        </div>
      </div>
    </dialog>
  )
}
