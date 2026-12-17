import { registerFile } from '../shims/fs'

// The fonts (~4 MB) and the sRGB ICC profile renderZugferd embeds. Emitted as static files by Vite and
// only fetched when the first invoice is generated.
const assetUrls = import.meta.glob<string>(
  '/node_modules/@jasy/e-invoice/assets/{fonts/*.ttf,icc/*.icc}',
  { query: '?url', import: 'default', eager: true },
)

let loading: Promise<void> | undefined

export function preloadJasyAssets(): Promise<void> {
  loading ??= Promise.all(
    Object.entries(assetUrls).map(async ([path, url]) => {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`Konnte ${path} nicht laden (HTTP ${response.status}).`)
      registerFile(path, new Uint8Array(await response.arrayBuffer()))
    }),
  ).then(
    () => undefined,
    (error: unknown) => {
      loading = undefined
      throw error
    },
  )
  return loading
}

export const jasyAssetCount = Object.keys(assetUrls).length
