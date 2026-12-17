import type { InputHTMLAttributes, ReactNode } from 'react'
import { inputClass } from './styles'

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
  hint?: ReactNode
}

export function Field({ label, error, hint, className, ...input }: FieldProps) {
  return (
    <label className={`block text-sm ${className ?? ''}`}>
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <input className={inputClass} aria-invalid={!!error} {...input} />
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : null}
      {hint && !error ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

export function Card({ title, step, actions, children }: { title: string; step?: number; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          {step ? (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
              {step}
            </span>
          ) : null}
          {title}
        </h2>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </header>
      {children}
    </section>
  )
}

export function ErrorList({ title, items, hint }: { title: string; items: string[]; hint?: (item: string) => string | undefined }) {
  if (items.length === 0) return null
  return (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <p className="font-semibold">{title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {items.map((item) => {
          const tip = hint?.(item)
          return (
            <li key={item}>
              <span className="font-mono text-xs">{item}</span>
              {tip ? <span className="block text-red-700">→ {tip}</span> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
