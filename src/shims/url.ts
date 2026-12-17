// In the bundle `import.meta.url` is an http(s) URL; only its path is needed to build lookup paths.
export function fileURLToPath(url: string | URL): string {
  return decodeURIComponent(new URL(String(url)).pathname)
}

export default { fileURLToPath }
