import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

/**
 * `@jasy/e-invoice` (1.0.0-rc.2) is written for Node: `render.js` and `fonts.js` read the bundled
 * fonts and the sRGB ICC profile with `fs.readFileSync`, locate them with `path` + `node:url`, and
 * encode the XML attachment with `Buffer`. `@jasy/pdf` underneath is already isomorphic.
 *
 * This plugin redirects those Node imports - only for modules inside `@jasy/e-invoice` - to small
 * browser shims (see `src/shims/`). The shimmed `fs` serves files the app preloads via
 * `preloadJasyAssets()` before calling `renderZugferd`. The two `Buffer` call sites are rewritten to
 * Web APIs; if a library update changes them, the build fails loudly instead of breaking at runtime.
 */
const shimDir = fileURLToPath(new URL('../src/shims/', import.meta.url))

const SHIMS: Record<string, string> = {
  fs: `${shimDir}fs.ts`,
  'node:fs': `${shimDir}fs.ts`,
  path: `${shimDir}path.ts`,
  'node:path': `${shimDir}path.ts`,
  url: `${shimDir}url.ts`,
  'node:url': `${shimDir}url.ts`,
}

const BUFFER_PATCHES: { file: RegExp; from: string; to: string }[] = [
  {
    file: /@jasy\/e-invoice\/dist\/render\.js$/,
    from: 'Buffer.from(xml, "utf-8")',
    to: 'new TextEncoder().encode(xml)',
  },
  {
    file: /@jasy\/e-invoice\/dist\/read\/values\.js$/,
    from: 'Buffer.from(clean, "base64")',
    to: 'Uint8Array.from(atob(clean), (c) => c.charCodeAt(0))',
  },
]

const isEInvoiceModule = (id: string | undefined) =>
  !!id && id.replaceAll('\\', '/').includes('/@jasy/e-invoice/dist/')

export function jasyBrowser(): Plugin {
  return {
    name: 'jasy-e-invoice-browser',
    enforce: 'pre',
    config: () => ({
      optimizeDeps: {
        // Pre-bundling would bypass resolveId/transform below, so serve the package as plain ESM -
        // but keep pre-bundling its isomorphic deps, whose CommonJS deps (svgpath, ...) need it.
        exclude: ['@jasy/e-invoice'],
        include: ['@jasy/e-invoice > @jasy/pdf', '@jasy/e-invoice > @jasy/decy'],
      },
    }),
    resolveId(source, importer) {
      if (isEInvoiceModule(importer) && source in SHIMS) return SHIMS[source]
      return null
    },
    transform(code, id) {
      const cleanId = id.split('?')[0].replaceAll('\\', '/')
      for (const patch of BUFFER_PATCHES) {
        if (!patch.file.test(cleanId)) continue
        if (!code.includes(patch.from)) {
          this.error(
            `[jasy-browser] expected "${patch.from}" in ${cleanId} - @jasy/e-invoice changed, update the shim.`,
          )
        }
        return { code: code.replace(patch.from, patch.to), map: null }
      }
      return null
    },
  }
}
