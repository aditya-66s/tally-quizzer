import fs from 'node:fs'
import type { DB } from '../db/connection'
import { splitPages } from '../../shared/sourceRef'
import type { ViewerMaterial } from '../../shared/types'
import { materialCopyPath } from './materials'
import { UserError } from './rows'

/** The most bytes of a PDF the viewer is sent. */
const MAX_PDF = 200 * 1024 * 1024

/** A material, ready to read: its pages as text, and whether its original PDF can be shown. */
export function viewerMaterial(db: DB, dataDir: string | null, id: number): ViewerMaterial {
  const m = db
    .prepare(
      `SELECT mt.id, mt.module_id AS moduleId, md.name AS moduleName, md.colour AS moduleColour, mt.label, mt.filename, mt.kind, mt.text
       FROM materials mt JOIN modules md ON md.id = mt.module_id WHERE mt.id = ?`
    )
    .get(id) as Omit<ViewerMaterial, 'pages' | 'pageWord' | 'hasPdf'> & { text: string } | undefined
  if (!m) throw new UserError('That material no longer exists.', 'NOT_FOUND')
  const { word, pages } = splitPages(m.text)
  const copy = m.kind === 'pdf' && dataDir ? materialCopyPath(db, dataDir, id) : null
  const { text: _text, ...rest } = m
  return { ...rest, pages, pageWord: word, hasPdf: !!copy && fs.existsSync(copy) }
}

/** The original PDF's bytes, for the viewer. */
export function viewerPdf(db: DB, dataDir: string | null, id: number): Uint8Array {
  const copy = dataDir ? materialCopyPath(db, dataDir, id) : null
  if (!copy || !fs.existsSync(copy)) throw new UserError('The original file isn’t on this computer, so it is shown as text.')
  const size = fs.statSync(copy).size
  if (size > MAX_PDF) throw new UserError('This PDF is too big to show here, so it is shown as text.')
  return new Uint8Array(fs.readFileSync(copy))
}
