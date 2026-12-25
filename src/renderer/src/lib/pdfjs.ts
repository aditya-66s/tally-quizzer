import type * as Pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'

let loading: Promise<typeof Pdfjs> | null = null

/** PDF.js, loaded the first time a PDF is opened, so the rest of Tally never waits for it. */
export function loadPdfjs(): Promise<typeof Pdfjs> {
  loading ??= import('pdfjs-dist')
    .then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl
      return lib
    })
    .catch((e: unknown) => {
      loading = null
      throw e
    })
  return loading
}

/** Start opening a PDF from its bytes (destroy the task to close it). Fonts, character maps and decoders come from the app itself. */
export async function openPdf(bytes: Uint8Array): Promise<Pdfjs.PDFDocumentLoadingTask> {
  const lib = await loadPdfjs()
  const base = new URL('pdfjs/', document.baseURI).href
  return lib.getDocument({
    // The worker takes the bytes over, so it gets a copy.
    data: bytes.slice(),
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    // The Content Security Policy allows no WebAssembly, so the JavaScript decoders are used.
    useWasm: false,
    verbosity: 0
  })
}
