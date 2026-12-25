import { useState } from 'react'
import type { StartSetRequest, StudyOverview } from '../../../shared/types'
import { plural } from '../lib/format'
import { href } from '../lib/router'
import { base } from './Study'

type Topic = StudyOverview['topics'][number]
type Level = keyof Topic['mastery']

const LEVELS: { key: Level; label: string }[] = [
  { key: 'secure', label: 'Secure' },
  { key: 'learning', label: 'Learning' },
  { key: 'shaky', label: 'Shaky' },
  { key: 'unseen', label: 'Not tried' }
]

/** Tiles shown before "Show all". */
const FIRST = 12

/**
 * How a topic stands, in one word: shaky when a quarter or more of its questions were last
 * answered wrong; secure when most are; not tried when none were answered; else learning.
 */
export function topicState(t: Topic): Level {
  const m = t.mastery
  const n = m.secure + m.learning + m.shaky + m.unseen
  if (n === 0 || m.unseen === n) return 'unseen'
  if (m.shaky / n >= 0.25) return 'shaky'
  if (m.secure / n >= 0.6) return 'secure'
  return 'learning'
}

const ORDER: Record<Level, number> = { shaky: 0, learning: 1, unseen: 2, secure: 3 }

/** The module's topics as tiles, the weakest first. Press one to practise it. */
export function TopicMap({
  study,
  moduleId,
  disabled,
  count,
  onStart
}: {
  study: StudyOverview
  moduleId: number
  disabled: boolean
  count: number
  onStart: (req: Omit<StartSetRequest, 'replaceInProgress'>) => void
}) {
  const [all, setAll] = useState(false)
  const topics = study.topics
    .filter((t) => t.questions > 0)
    .map((t, i) => ({ t, i, state: topicState(t) }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.t.percentage ?? 101) - (b.t.percentage ?? 101) || a.i - b.i)
  const shown = all ? topics : topics.slice(0, FIRST)
  return (
    <div className="topic-map" data-testid="topic-map">
      <h3 className="h-small">Topic map</h3>
      {topics.length === 0 ? (
        <p className="muted small">
          No topics yet, so there is nothing to map. <a href={href({ name: 'help', section: 'csv' })}>Add a topic column to your CSV</a>, or a topic list in
          Module settings.
        </p>
      ) : (
        <>
          <p className="muted small">Weakest first. Press a topic to practise it: up to {count} questions, the ones you most need first.</p>
          <ul className="topic-tiles" id="topic-tiles">
            {shown.map(({ t, state }) => (
              <li key={t.topic}>
                <Tile t={t} state={state} disabled={disabled} onClick={() => onStart({ ...base(moduleId, 'review'), count, topics: [t.topic] })} />
              </li>
            ))}
          </ul>
          {topics.length > FIRST ? (
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={all} aria-controls="topic-tiles" onClick={() => setAll(!all)}>
              {all ? `Show the first ${FIRST}` : `Show all ${topics.length} topics`}
            </button>
          ) : null}
          {study.untagged > 0 ? (
            <p className="viz-note" data-testid="untagged">
              {study.untagged === 1 ? '1 question has no topic, so it isn’t' : `${plural(study.untagged, 'question')} have no topic, so they aren’t`} on the map.
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

function Tile({ t, state, disabled, onClick }: { t: Topic; state: Level; disabled: boolean; onClick: () => void }) {
  const parts = LEVELS.filter((l) => t.mastery[l.key] > 0)
  const counts = parts.map((l) => `${t.mastery[l.key]} ${l.label.toLowerCase()}`).join(', ')
  const label = LEVELS.find((l) => l.key === state)!.label
  return (
    <button
      type="button"
      className={`topic-tile is-${state}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`Practise ${t.topic}: ${label}, ${counts}${t.percentage !== null ? `, ${Math.round(t.percentage)}% overall` : ''}`}
      title={counts}
      data-testid="topic-tile"
      data-state={state}
    >
      <span className="topic-name">{t.topic}</span>
      <span className="topic-line">
        <span className="topic-state">{label}</span>
        <span className="topic-count num">
          {t.percentage !== null ? `${Math.round(t.percentage)}% · ` : ''}
          {t.mastery.secure}/{t.questions} secure
        </span>
      </span>
      <span className="topic-bar" aria-hidden="true">
        {parts.map((l) => (
          <span key={l.key} className={`part-${l.key}`} style={{ flexGrow: t.mastery[l.key] }} />
        ))}
      </span>
    </button>
  )
}
