import { useState } from 'react'
import type { StudyPack } from '../../../shared/types'
import { api, errorMessage } from '../api'
import { Icon } from '../components/Icon'
import { RichText } from '../components/RichText'
import { Dialog, ErrorNote, Loading, Swatch, useLoad, useToast } from '../components/ui'
import { fmtDateTime } from '../lib/format'
import { go, href } from '../lib/router'

// A study pack: the report (how it went, patterns, plan, numbers) and one slide per idea.
// Each half prints on its own: the report on A4, the slides on 16:9 pages.

export function PackPage({ id }: { id: number }) {
  const { data, error } = useLoad(() => api('packs:get', { id }), [id])
  if (error) return <div className="page"><ErrorNote>{error}</ErrorNote></div>
  if (!data) return <Loading label="Opening the study pack" />
  return <Pack p={data} />
}

function Pack({ p }: { p: StudyPack }) {
  const toast = useToast()
  const [printing, setPrinting] = useState<'report' | 'slides' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const pdf = async (kind: 'report' | 'slides'): Promise<void> => {
    setPrinting(kind)
    document.documentElement.dataset.print = kind
    try {
      const file = await api('packs:pdf', { id: p.id, kind })
      if (file) toast(`Saved ${kind === 'slides' ? 'the slides' : 'the report'} as a PDF.`, 'good')
    } catch (e) {
      toast(errorMessage(e), 'bad')
    } finally {
      delete document.documentElement.dataset.print
      setPrinting(null)
    }
  }
  const c = p.content
  const s = p.stats
  return (
    <div className="page pack" data-testid="pack">
      <header className="page-head no-print">
        <div>
          <p className="eyebrow">
            <Swatch colour={p.moduleColour as never} size={12} />
            <a href={href({ name: 'module', id: p.moduleId })}>{p.moduleName}</a>
          </p>
          <h1 className="page-title">Study pack</h1>
          <p className="muted small">
            {p.title} · made {fmtDateTime(p.createdAt)} by {p.madeBy}
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void pdf('report')} disabled={printing !== null} data-testid="pack-pdf-report">
            <Icon name="download" size={14} /> Report PDF
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void pdf('slides')} disabled={printing !== null || c.concepts.length === 0} data-testid="pack-pdf-slides">
            <Icon name="download" size={14} /> Slides PDF
          </button>
          <button type="button" className="icon-btn" aria-label="Delete study pack" title="Delete" onClick={() => setDeleting(true)}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </header>

      <article className="pack-report" data-testid="pack-report">
        <h1 className="print-only">
          Study pack · {p.moduleName}
        </h1>
        <p className="print-only muted">{p.title}</p>
        <section className="pack-block">
          <h2>How it went</h2>
          <RichText text={c.summary} />
          <p className="pack-numbers num" data-testid="pack-numbers">
            {s.wrong} of {s.questions} questions wrong or partly wrong at their latest answer
          </p>
        </section>
        {s.topics.length ? (
          <section className="pack-block">
            <h2>By topic</h2>
            <table className="pack-table">
              <thead>
                <tr>
                  <th>Topic</th>
                  <th className="num">Score</th>
                  <th className="num">Wrong</th>
                </tr>
              </thead>
              <tbody>
                {s.topics.map((t) => (
                  <tr key={t.topic}>
                    <td>{t.topic}</td>
                    <td className="num">
                      <span className="pack-bar" style={{ ['--pct' as string]: `${t.percentage}%` }} aria-hidden="true" /> {Math.round(t.percentage)}%
                    </td>
                    <td className="num">
                      {t.wrong} of {t.questions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
        {c.patterns.length ? (
          <section className="pack-block">
            <h2>Patterns in your mistakes</h2>
            <ol className="pack-patterns">
              {c.patterns.map((x, i) => (
                <li key={i}>
                  <strong>{x.title}</strong>
                  <RichText text={x.detail} />
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {s.traps.length ? (
          <section className="pack-block">
            <h2>Traps you fell for</h2>
            <p>{s.traps.map((t) => `${t.trap} (${t.count})`).join(' · ')}</p>
          </section>
        ) : null}
        {c.plan.length ? (
          <section className="pack-block">
            <h2>What to do next</h2>
            <ol className="pack-plan">
              {c.plan.map((x, i) => (
                <li key={i}>
                  <RichText text={x} />
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {s.quizzes.length ? (
          <section className="pack-block">
            <h2>Covers</h2>
            <p className="small muted">
              {s.quizzes.map((q) => `${q.title} (${q.attempts} ${q.attempts === 1 ? 'attempt' : 'attempts'}${q.latest !== null ? `, latest ${Math.round(q.latest)}%` : ''})`).join(' · ')}
            </p>
          </section>
        ) : null}
      </article>

      {c.concepts.length ? (
        <section className="pack-slides" aria-label="Slides" data-testid="pack-slides">
          <h2 className="no-print">Slides</h2>
          {c.concepts.map((k, i) => (
            <article key={i} className="pack-slide" data-testid="pack-slide">
              <header className="pack-slide-head">
                <span className="pack-slide-n num">
                  {i + 1} / {c.concepts.length}
                </span>
                {k.topic ? <span className="tag">{k.topic}</span> : null}
              </header>
              <h3>{k.title}</h3>
              <div className="pack-slide-body">
                <div>
                  <span className="mini-h">The idea</span>
                  <RichText text={k.idea} />
                  {k.example ? (
                    <>
                      <span className="mini-h">Example</span>
                      <RichText text={k.example} />
                    </>
                  ) : null}
                </div>
                <div>
                  {k.misunderstanding ? (
                    <>
                      <span className="mini-h">Where you went wrong</span>
                      <RichText text={k.misunderstanding} />
                    </>
                  ) : null}
                  {k.remember ? (
                    <p className="pack-remember">
                      <RichText text={k.remember} />
                    </p>
                  ) : null}
                  {k.source ? <p className="faint small">Source: {k.source}</p> : null}
                </div>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this study pack?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleting(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                try {
                  await api('packs:delete', { id: p.id })
                  go({ name: 'module', id: p.moduleId })
                } catch (e) {
                  toast(errorMessage(e), 'bad')
                }
              }}
              data-testid="confirm-delete-pack"
            >
              Delete
            </button>
          </>
        }
      >
        <p>It is deleted on your other computers too when they sync. A draft practice quiz made with it stays.</p>
      </Dialog>
    </div>
  )
}
