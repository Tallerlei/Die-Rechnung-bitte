// Minimal POSIX `path` for @jasy/e-invoice in the browser (only dirname/resolve/join are used).
function normalize(p: string): string {
  const absolute = p.startsWith('/')
  const out: string[] = []
  for (const part of p.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return (absolute ? '/' : '') + out.join('/')
}

export function join(...parts: string[]): string {
  return normalize(parts.filter(Boolean).join('/'))
}

export function resolve(...parts: string[]): string {
  let joined = ''
  for (const part of parts) joined = part.startsWith('/') ? part : `${joined}/${part}`
  return normalize(joined.startsWith('/') ? joined : `/${joined}`)
}

export function dirname(p: string): string {
  const n = normalize(p)
  const i = n.lastIndexOf('/')
  return i <= 0 ? '/' : n.slice(0, i)
}

export function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1)
}

export const sep = '/'

export default { join, resolve, dirname, basename, sep }
