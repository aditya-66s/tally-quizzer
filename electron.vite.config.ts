import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { CSP } from './src/main/window-csp'
import pkg from './package.json'

/** Add the Content Security Policy as a meta tag in production builds. */
function cspMeta(): Plugin {
  return {
    name: 'tally-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
    }
  }
}

/**
 * The files PDF.js reads for some PDFs (character maps, the standard fonts a PDF may use without
 * embedding them, and the JavaScript image decoders: the CSP allows no WebAssembly), copied into
 * the app at pdfjs/ so nothing comes from the network.
 */
function pdfjsAssets(): Plugin {
  const root = resolve(__dirname, 'node_modules/pdfjs-dist')
  const pick: [string, RegExp][] = [
    ['cmaps', /./],
    ['standard_fonts', /./],
    ['wasm', /_nowasm_fallback\.js$|^LICENSE/]
  ]
  const files = pick.flatMap(([dir, keep]) => fs.readdirSync(join(root, dir)).filter((f) => keep.test(f)).map((f) => `${dir}/${f}`))
  return {
    name: 'tally-pdfjs-assets',
    generateBundle() {
      for (const f of files) this.emitFile({ type: 'asset', fileName: `pdfjs/${f}`, source: fs.readFileSync(join(root, f)) })
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const f = (req.url ?? '').replace(/^\//, '').replace(/\?.*$/, '')
        if (!files.includes(f)) return next()
        res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
        res.end(fs.readFileSync(join(root, f)))
      })
    }
  }
}

export default defineConfig({
  main: {
    build: {
      // unpdf is ESM-only, so it is bundled into the main process; everything else stays external.
      externalizeDeps: { exclude: ['unpdf'] },
      // mcp.js is Tally's MCP server, run by Claude apps on Tally's own Node runtime.
      rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts'), mcp: resolve(__dirname, 'src/main/mcp/index.ts') } }
    },
    define: {
      __TALLY_VERSION__: JSON.stringify(pkg.version),
      // Tally's Google sign-in client for Drive sync, supplied by the release build. For a desktop
      // app Google treats the "secret" as public; it is not a credential. Builds without it offer
      // folder sync only.
      __GOOGLE_CLIENT_ID__: JSON.stringify(process.env.TALLY_GOOGLE_CLIENT_ID ?? ''),
      __GOOGLE_CLIENT_SECRET__: JSON.stringify(process.env.TALLY_GOOGLE_CLIENT_SECRET ?? '')
    }
  },
  preload: {
    build: {
      externalizeDeps: true,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].js' }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), cspMeta(), pdfjsAssets()],
    build: {
      rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html') } },
      assetsInlineLimit: 0
    }
  }
})
