import { useEffect, useState } from 'react'

export type Route =
  | { name: 'dashboard' }
  | { name: 'modules' }
  | { name: 'module'; id: number }
  | { name: 'quiz'; id: number }
  | { name: 'attempt'; id: number }
  | { name: 'result'; id: number }
  | { name: 'history'; moduleId: number | null; quizId: number | null }
  | { name: 'help'; section: string | null }
  | { name: 'settings'; section?: string | null }
  | { name: 'pack'; id: number }
  | { name: 'viewer'; id: number; page?: number | null; back?: string | null }
  | { name: 'upload'; moduleId: number | null; materialIds?: number[]; quizId?: number | null; extend?: boolean; page?: number | null }

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '')
  const [pathPart, query = ''] = h.split('?')
  const parts = pathPart.split('/').filter(Boolean)
  const q = new URLSearchParams(query)
  const num = (v: string | null | undefined): number | null => {
    const n = Number(v)
    return v && Number.isInteger(n) && n > 0 ? n : null
  }
  switch (parts[0]) {
    case 'modules': {
      const id = num(parts[1])
      return id ? { name: 'module', id } : { name: 'modules' }
    }
    case 'quiz':
      return num(parts[1]) ? { name: 'quiz', id: num(parts[1]) as number } : { name: 'dashboard' }
    case 'attempt':
      return num(parts[1]) ? { name: 'attempt', id: num(parts[1]) as number } : { name: 'dashboard' }
    case 'result':
      return num(parts[1]) ? { name: 'result', id: num(parts[1]) as number } : { name: 'dashboard' }
    case 'history':
      return { name: 'history', moduleId: num(q.get('module')), quizId: num(q.get('quiz')) }
    case 'help':
      return { name: 'help', section: parts[1] ?? null }
    case 'settings':
      return { name: 'settings', section: parts[1] ?? null }
    case 'pack':
      return num(parts[1]) ? { name: 'pack', id: num(parts[1]) as number } : { name: 'dashboard' }
    case 'view':
      return num(parts[1]) ? { name: 'viewer', id: num(parts[1]) as number, page: num(q.get('page')), back: q.get('back') } : { name: 'dashboard' }
    case 'upload':
      return {
        name: 'upload',
        moduleId: num(q.get('module')),
        materialIds: (q.get('materials') ?? '')
          .split(',')
          .map((x) => num(x))
          .filter((x): x is number => x !== null),
        quizId: num(q.get('quiz')),
        extend: q.get('extend') === '1',
        page: num(q.get('page'))
      }
    default:
      return { name: 'dashboard' }
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'dashboard':
      return '#/'
    case 'modules':
      return '#/modules'
    case 'module':
      return `#/modules/${r.id}`
    case 'quiz':
      return `#/quiz/${r.id}`
    case 'attempt':
      return `#/attempt/${r.id}`
    case 'result':
      return `#/result/${r.id}`
    case 'history': {
      const q = new URLSearchParams()
      if (r.moduleId) q.set('module', String(r.moduleId))
      if (r.quizId) q.set('quiz', String(r.quizId))
      const s = q.toString()
      return `#/history${s ? `?${s}` : ''}`
    }
    case 'help':
      return r.section ? `#/help/${r.section}` : '#/help'
    case 'settings':
      return r.section ? `#/settings/${r.section}` : '#/settings'
    case 'pack':
      return `#/pack/${r.id}`
    case 'viewer': {
      const q = new URLSearchParams()
      if (r.page) q.set('page', String(r.page))
      if (r.back) q.set('back', r.back)
      const s = q.toString()
      return `#/view/${r.id}${s ? `?${s}` : ''}`
    }
    case 'upload': {
      const q = new URLSearchParams()
      if (r.moduleId) q.set('module', String(r.moduleId))
      if (r.materialIds?.length) q.set('materials', r.materialIds.join(','))
      if (r.quizId) q.set('quiz', String(r.quizId))
      if (r.extend) q.set('extend', '1')
      if (r.page) q.set('page', String(r.page))
      const s = q.toString()
      return `#/upload${s ? `?${s}` : ''}`
    }
  }
}

export function go(r: Route, replace = false): void {
  const h = href(r)
  if (replace) history.replaceState(null, '', h)
  else location.hash = h
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash))
  useEffect(() => {
    const on = (): void => setRoute(parseHash(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
