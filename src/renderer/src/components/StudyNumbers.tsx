import { useEffect, type ReactNode } from 'react'
import type { ModuleStudyRow, Rate, StudyStats } from '../../../shared/types'
import { api } from '../api'
import { fmtNumber, fmtPct, fmtRelative, plural } from '../lib/format'
import { go, href } from '../lib/router'
import { Icon } from './Icon'
import { ErrorNote, Score, Swatch, useLoad } from './ui'

/** Study time to the minute: "3h 10m", "25m". */
export function fmtStudy(seconds: number): string {
  const m = Math.round(Math.max(0, seconds) / 60)
  const h = Math.floor(m / 60)
  if (h > 0) return `${h}h ${m % 60}m`
  if (m === 0 && seconds > 0) return '<1m'
  return `${m}m`
}

const days = (n: number): string => plural(n, 'day')

function Tile({ label, value, sub, testId }: { label: string; value: ReactNode; sub?: ReactNode; testId?: string }) {
  return (
    <div className="kpi" data-testid={testId}>
      <dt>{label}</dt>
      <dd className="kpi-value">{value}</dd>
      {sub ? <dd className="kpi-sub">{sub}</dd> : null}
    </div>
  )
}

/** "+6 pts vs the 30 days before", coloured by direction with an arrow, never by colour alone. */
function Delta({ now, before, what }: { now: number | null; before: number | null; what: string }) {
  if (now === null || before === null) return <>{what}: not enough answers yet</>
  const d = Math.round(now - before)
  const dir = d > 0 ? 'up' : d < 0 ? 'down' : 'flat'
  return (
    <span className={`kpi-delta delta-${dir}`}>
      <span aria-hidden="true">{dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : ''}</span>
      {dir === 'flat' ? 'No change' : `${d > 0 ? '+' : '−'}${Math.abs(d)} pts`} {what}
    </span>
  )
}

const rateValue = (r: Rate): string => (r.percent === null ? '—' : fmtPct(r.percent))
const rateSub = (r: Rate, one: string, many?: string): string => (r.of === 0 ? 'Nothing to measure yet' : `Out of ${plural(r.of, one, many)}`)

const PARTS = [
  { key: 'secure', name: 'Secure', note: 'right enough times to wait a week or more' },
  { key: 'learning', name: 'Learning', note: 'right last time, still being reviewed' },
  { key: 'shaky', name: 'Shaky', note: 'wrong or part-right last time' },
  { key: 'unseen', name: 'Not tried', note: 'not answered yet' }
] as const

function MasteryBar({ m }: { m: StudyStats['mastery'] }) {
  const total = m.secure + m.learning + m.shaky + m.unseen
  if (total === 0) return <p className="muted">No questions in this module’s quizzes yet.</p>
  const share = (n: number): number => Math.round((n / total) * 100)
  return (
    <div className="mastery" data-testid="study-mastery">
      <div
        className="mastery-bar"
        role="img"
        aria-label={PARTS.map((p) => `${p.name}: ${m[p.key]} (${share(m[p.key])}%)`).join(', ')}
      >
        {PARTS.filter((p) => m[p.key] > 0).map((p) => (
          <span
            key={p.key}
            className={`mastery-part part-${p.key}`}
            style={{ flexGrow: m[p.key] }}
            title={`${p.name}: ${plural(m[p.key], 'question')} (${share(m[p.key])}%), ${p.note}`}
          >
            {share(m[p.key]) >= 8 ? <span className="mastery-label">{share(m[p.key])}%</span> : null}
          </span>
        ))}
      </div>
      <ul className="mastery-legend">
        {PARTS.map((p) => (
          <li key={p.key} title={p.note}>
            <span className={`mastery-key part-${p.key}`} aria-hidden="true" />
            {p.name} <span className="num muted">{fmtNumber(m[p.key])}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Meter({ label, value, of }: { label: string; value: number; of: number }) {
  const pct = of > 0 ? (value / of) * 100 : 0
  return (
    <div className="meter-row">
      <span className="meter-name">{label}</span>
      <span className="meter" aria-hidden="true">
        {pct > 0 ? <span className="meter-fill" style={{ width: `${Math.max(2, pct)}%` }} /> : null}
      </span>
      <span className="meter-figure num">
        {fmtNumber(value)} <span className="muted">of {fmtNumber(of)}</span>
      </span>
    </div>
  )
}

function Numbers({ s, scope }: { s: StudyStats; scope: 'all' | 'module' }) {
  const e = s.effect
  return (
    <>
      <h3 className="study-sub">How much</h3>
      <dl className="kpis" data-testid="study-quantity">
        <Tile
          label="Today"
          value={fmtStudy(s.time.today)}
          sub={s.days.today ? 'Studied today' : s.days.lastAt ? `Last studied ${fmtRelative(s.days.lastAt).toLowerCase()}` : 'Not started yet'}
        />
        <Tile label="This week" value={fmtStudy(s.time.week)} sub={`This month ${fmtStudy(s.time.month)}`} />
        <Tile label="All time" value={fmtStudy(s.time.all)} sub={s.time.perActiveDay !== null ? `${fmtStudy(s.time.perActiveDay)} a study day` : undefined} />
        <Tile
          label="Streak"
          value={days(s.days.streak)}
          sub={`Longest ${days(s.days.longest)}; ${fmtNumber(s.days.last30)} of the last 30 days`}
          testId="study-streak"
        />
        <Tile label="Questions answered" value={fmtNumber(s.volume.answered)} sub={`${fmtNumber(s.volume.answeredWeek)} this week`} />
        <Tile
          label="Finished"
          value={plural(s.volume.quizzes, 'quiz', 'quizzes')}
          sub={`${plural(s.volume.practice, 'practice run')}, ${plural(s.volume.sets, 'set')}`}
        />
      </dl>

      <h3 className="study-sub">Is it working?</h3>
      <dl className="kpis" data-testid="study-effect">
        <Tile
          label="Score, last 30 days"
          value={fmtPct(e.accuracy30)}
          sub={<Delta now={e.accuracy30} before={e.accuracyPrev30} what="on the month before" />}
        />
        <Tile label="Right first time" value={rateValue(e.firstTry)} sub={rateSub(e.firstTry, 'question')} />
        <Tile label="Fixed after a mistake" value={rateValue(e.fixed)} sub={rateSub(e.fixed, 'retry', 'retries')} />
        <Tile label="Still right a week later" value={rateValue(e.kept)} sub={rateSub(e.kept, 'check')} />
        <Tile
          label="Gain from retaking"
          value={
            e.improvement.points === null
              ? '—'
              : Math.round(e.improvement.points) === 0
                ? 'No change'
                : `${e.improvement.points > 0 ? '+' : '−'}${Math.abs(Math.round(e.improvement.points))} pts`
          }
          sub={e.improvement.quizzes ? `First to latest, over ${plural(e.improvement.quizzes, 'quiz', 'quizzes')}` : 'Take a quiz twice to see this'}
        />
        <Tile
          label="Marks an hour"
          value={e.marksPerHour === null ? '—' : fmtNumber(Math.round(e.marksPerHour))}
          sub={e.secondsPerQuestion !== null ? `${Math.round(e.secondsPerQuestion)}s a question` : 'Study for 10 minutes to see this'}
        />
      </dl>

      {e.changedAnswer.of > 0 ? (
        <p className="study-note" data-testid="study-changed">
          <strong>Changing your answer:</strong> right {fmtPct(e.changedAnswer.percent)} of the time after a change ({plural(e.changedAnswer.of, 'question')}),
          against {fmtPct(e.firstAnswer.percent)} when you kept your first answer.{' '}
          {e.changedAnswer.percent !== null && e.firstAnswer.percent !== null
            ? e.changedAnswer.percent >= e.firstAnswer.percent
              ? 'Second thoughts are working for you.'
              : 'Your first answer is usually the better one.'
            : null}
        </p>
      ) : null}

      <h3 className="study-sub">How much you know</h3>
      <div className="study-know">
        <MasteryBar m={s.mastery} />
        <div className="meters">
          <Meter label="Questions tried" value={s.coverage.seen} of={s.coverage.questions} />
          {s.coverage.topics > 0 ? <Meter label="Topics tried" value={s.coverage.topicsSeen} of={s.coverage.topics} /> : null}
          {scope === 'all' ? null : (
            <p className="faint small">Secure questions come up for review again after a week or more.</p>
          )}
        </div>
      </div>
    </>
  )
}

function ModuleTable({ rows }: { rows: ModuleStudyRow[] }) {
  if (rows.length < 1) return null
  return (
    <>
      <h3 className="study-sub">Modules compared</h3>
      <div className="table-wrap">
        <table className="table table-click study-table" data-testid="study-modules">
          <caption className="sr-only">Study in each module</caption>
          <thead>
            <tr>
              <th scope="col">Module</th>
              <th scope="col" className="num-col opt-col">This week</th>
              <th scope="col" className="num-col">All time</th>
              <th scope="col" className="num-col opt-col">Answered</th>
              <th scope="col" className="num-col">Score</th>
              <th scope="col" className="tried-col">Questions tried</th>
              <th scope="col" className="num-col">Secure</th>
              <th scope="col" className="num-col">Due</th>
              <th scope="col" className="num-col opt-col">Last studied</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const pct = r.questions ? (r.seen / r.questions) * 100 : 0
              return (
                <tr key={r.moduleId} onClick={() => go({ name: 'module', id: r.moduleId })}>
                  <td className="cell-module">
                    <Swatch colour={r.colour} />
                    <a href={href({ name: 'module', id: r.moduleId })} onClick={(ev) => ev.stopPropagation()}>
                      {r.name}
                    </a>
                  </td>
                  <td className="num-col num opt-col">{fmtStudy(r.secondsWeek)}</td>
                  <td className="num-col num">{fmtStudy(r.seconds)}</td>
                  <td className="num-col num opt-col">{fmtNumber(r.answered)}</td>
                  <td className="num-col"><Score value={r.accuracy} /></td>
                  <td className="tried-col">
                    <span className="tried-cell" title={`${r.seen} of ${r.questions} questions tried`}>
                      <span className="meter meter-thin" aria-hidden="true">
                        {pct > 0 ? <span className="meter-fill" style={{ width: `${Math.max(3, pct)}%` }} /> : null}
                      </span>
                      <span className="num">
                        {fmtNumber(r.seen)}
                        <span className="muted">/{fmtNumber(r.questions)}</span>
                      </span>
                    </span>
                  </td>
                  <td className="num-col num">{fmtNumber(r.secure)}</td>
                  <td className="num-col num">{r.due ? fmtNumber(r.due) : <span className="faint">0</span>}</td>
                  <td className="num-col nowrap muted opt-col">{r.lastAt ? fmtRelative(r.lastAt) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** "Your study": how much, how well it is working, and how much you know; for all modules or one. */
export function StudyNumbersSection({ moduleId }: { moduleId: number | null }) {
  const { data, error, reload } = useLoad(() => api('stats:study', { moduleId }), [moduleId])
  // Progress brought in by sync changes the numbers.
  useEffect(() => {
    window.addEventListener('tally:data-replaced', reload)
    return () => window.removeEventListener('tally:data-replaced', reload)
  }, [reload])
  return (
    <section className="section study-numbers" aria-labelledby="study-h" data-testid="study-numbers">
      <div className="section-head">
        <h2 id="study-h">Your study</h2>
        {data && data.days.streak > 1 ? (
          <p className="muted study-streak-note">
            <Icon name="flag" size={14} /> {days(data.days.streak)} in a row
          </p>
        ) : null}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      {data ? (
        <>
          <Numbers s={data} scope={moduleId === null ? 'all' : 'module'} />
          {moduleId === null ? <ModuleTable rows={data.modules} /> : null}
        </>
      ) : null}
    </section>
  )
}
