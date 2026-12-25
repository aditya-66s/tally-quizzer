import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { allPresets, setCustomPresetSource, type Preset } from '../../../shared/presets'
import { api } from '../api'

// Presets you made live in your data. This keeps the window's copy in step with it, so every
// screen that asks presetOf() or lists presets sees them.

const Ctx = createContext<{ presets: Preset[]; reload: () => void }>({ presets: allPresets(), reload: () => undefined })

/** Tell every screen that presets changed (made, edited, deleted, or brought in by sync). */
export const presetsChanged = (): void => {
  window.dispatchEvent(new Event('tally:presets-changed'))
}

export function PresetsProvider({ children }: { children: ReactNode }) {
  const [mine, setMine] = useState<Preset[]>([])
  const reload = useCallback(() => {
    api('presets:list')
      .then(setMine)
      .catch(() => undefined)
  }, [])
  useEffect(() => {
    reload()
    window.addEventListener('tally:presets-changed', reload)
    window.addEventListener('tally:data-replaced', reload)
    return () => {
      window.removeEventListener('tally:presets-changed', reload)
      window.removeEventListener('tally:data-replaced', reload)
    }
  }, [reload])
  // Set before the children render, so presetOf() already knows the new list.
  setCustomPresetSource(() => mine)
  return <Ctx.Provider value={{ presets: allPresets(), reload }}>{children}</Ctx.Provider>
}

export const usePresets = (): { presets: Preset[]; reload: () => void } => useContext(Ctx)

/** The presets as menu choices: Tally's, then yours. */
export function PresetOptions() {
  const { presets } = usePresets()
  const builtIn = presets.filter((p) => !p.custom)
  const mine = presets.filter((p) => p.custom)
  return (
    <>
      {builtIn.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
      {mine.length ? (
        <optgroup label="Your presets">
          {mine.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  )
}
