// Browser stand-in for the `fs` calls inside @jasy/e-invoice (see vite-plugins/jasy-browser.ts).
// Files are looked up by basename; they must be registered via preloadJasyAssets() first.
const files = new Map<string, Uint8Array>()

const basename = (p: string) => p.slice(p.replaceAll('\\', '/').lastIndexOf('/') + 1)

export function registerFile(name: string, bytes: Uint8Array): void {
  files.set(basename(name), bytes)
}

export function readFileSync(path: string): Uint8Array {
  const bytes = files.get(basename(path))
  if (!bytes) {
    throw new Error(`[jasy-browser] ${basename(path)} is not loaded - call preloadJasyAssets() first.`)
  }
  return bytes
}

export default { readFileSync }
