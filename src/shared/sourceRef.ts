// A question's source, read as a material and a page: "Week 3 slides, p. 12", "lecture4.pdf
// page 7", "Slides L2 slide 5". Only a clear match counts, so a source that names no material
// (a past paper, "2023 Q2") gives no link and changes nothing.

export interface SourceRef {
  /** The text naming the material, page words taken out. */
  name: string
  page: number | null
}

const PAGE = /[,;:(\s-]*\b(?:pp?|pg|page|pages|slide|slides|sl)\.?\s*(\d{1,4})(?:\s*[-–]\s*\d{1,4})?\)?/i

/** Split a source into the material it names and the page, if it says one. */
export function parseSource(source: string | null | undefined): SourceRef | null {
  const s = (source ?? '').trim()
  if (!s) return null
  const m = PAGE.exec(s)
  const page = m ? Number(m[1]) : null
  const name = (m ? s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length) : s).replace(/[,;:\s-]+$/, '').trim()
  return name ? { name, page: page && page > 0 ? page : null } : null
}

/** Lower case, file extension and punctuation gone, spaces squeezed: "Week_3-Slides.PDF" → "week 3 slides". */
export function squashName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\.(pdf|docx|pptx|txt|md|markdown|csv|html?|rtf)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export interface NamedMaterial {
  id: number
  label: string
  filename: string
}

/**
 * The one material a source names: its label or file name is the source's name, or (when only one
 * material fits) appears whole in it. Null when none or several fit.
 */
export function matchMaterial<T extends NamedMaterial>(ref: SourceRef | null, materials: readonly T[]): T | null {
  if (!ref) return null
  const want = squashName(ref.name)
  if (want.length < 2) return null
  const names = (m: T): string[] => [squashName(m.label), squashName(m.filename)].filter((n) => n.length >= 2)
  // Spacing doesn't count: "Week 3 slides" is "week3_slides.pdf".
  const tight = (n: string): string => n.replace(/ /g, '')
  const exact = materials.filter((m) => names(m).some((n) => tight(n) === tight(want)))
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return null
  const within = materials.filter((m) => names(m).some((n) => n.length >= 4 && ` ${want} `.includes(` ${n} `)))
  return within.length === 1 ? within[0] : null
}

/** The pages of a material's text, split at Tally's [Page N] or [Slide N] marks. */
export function splitPages(text: string): { word: 'Page' | 'Slide' | null; pages: string[] } {
  const marks = [...text.matchAll(/^\[(Page|Slide) (\d+)\]\s*$/gm)]
  if (marks.length === 0) return { word: null, pages: [text] }
  const pages: string[] = []
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index! : text.length
    pages.push(text.slice(m.index! + m[0].length, end).trim())
  })
  return { word: marks[0][1] as 'Page' | 'Slide', pages }
}

/**
 * Quiz me on this page: a material's source cut to one page or slide, or null when the material
 * has no pages or that page has no text.
 */
export function onlyPageOf<T extends { name: string; chars: number; text: string }>(source: T, page: number): T | null {
  const { word, pages } = splitPages(source.text)
  const text = word ? pages[page - 1] : undefined
  if (!word || text === undefined || !text.trim()) return null
  return { ...source, name: `${source.name}, ${word.toLowerCase()} ${page}`, chars: text.length, text }
}

/** What to ask Claude Desktop for to make a quiz with Tally's tools. */
export function makeWithClaudePrompt(o: {
  moduleName: string
  count: number
  format: 'choice' | 'mixed' | 'written'
  materials: string[]
  page: number | null
}): string {
  const kind = o.format === 'choice' ? 'multiple-choice' : o.format === 'written' ? 'written-answer' : 'mixed'
  const from =
    o.page && o.materials.length === 1
      ? ` from page ${o.page} of “${o.materials[0]}” only (the text after [Page ${o.page}] or [Slide ${o.page}] and before the next one)`
      : o.materials.length
        ? ` from ${o.materials.map((m) => `“${m}”`).join(', ')}`
        : ''
  return (
    `Use Tally to make a ${o.count}-question ${kind} quiz for ${o.moduleName}${from}` +
    (o.format === 'mixed' ? `. Include about ${Math.max(1, Math.round(o.count / 4))} written questions with mark schemes.` : '.') +
    ' Save it to Tally when it’s ready.'
  )
}
