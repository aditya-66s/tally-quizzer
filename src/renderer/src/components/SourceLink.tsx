import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { matchMaterial, parseSource } from '../../../shared/sourceRef'
import type { MaterialRow } from '../../../shared/types'
import { api } from '../api'
import { href } from '../lib/router'
import { Icon } from './Icon'

// "Open source" on a question whose source names one of the module's materials. It shows only on
// a clear match and while the setting is on (Settings → Materials); any other question looks
// exactly as it did.

type Finder = (source: string | null) => { href: string; page: number | null; label: string } | null

const Ctx = createContext<Finder>(() => null)

/** Give the questions below a way to find their source in the module's materials. */
export function SourceLinks({ moduleId, back, children }: { moduleId: number; back: string; children: ReactNode }) {
  const [materials, setMaterials] = useState<MaterialRow[]>([])
  const [on, setOn] = useState(false)
  useEffect(() => {
    let gone = false
    void Promise.all([api('settings:getPrefs'), api('materials:list', { moduleId })])
      .then(([prefs, list]) => {
        if (gone) return
        setOn(prefs.sourceLinks)
        setMaterials(list)
      })
      .catch(() => undefined)
    return () => {
      gone = true
    }
  }, [moduleId])
  const find = useMemo<Finder>(
    () => (source) => {
      if (!on || materials.length === 0) return null
      const ref = parseSource(source)
      const m = matchMaterial(ref, materials)
      return m ? { href: href({ name: 'viewer', id: m.id, page: ref?.page ?? null, back }), page: ref?.page ?? null, label: m.label } : null
    },
    [on, materials, back]
  )
  return <Ctx.Provider value={find}>{children}</Ctx.Provider>
}

/** The link for one question's source, or nothing. */
export function SourceLink({ source }: { source: string | null }) {
  const found = useContext(Ctx)(source)
  if (!found) return null
  return (
    <a className="source-link" href={found.href} data-testid="open-source" title={`Open ${found.label}${found.page ? ` at page ${found.page}` : ''}`}>
      <Icon name="external" size={13} /> Open source{found.page ? `, p. ${found.page}` : ''}
    </a>
  )
}
