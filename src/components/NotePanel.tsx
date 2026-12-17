import { useEffect, useState } from 'react'
import { SAMPLE_NOTE } from '../lib/demo'
import { todayIso } from '../lib/einvoice'
import { extractJob, LLM_DEFAULTS, type LlmProvider, type LlmSettings } from '../lib/llm'
import type { ExtractedJob } from '../lib/schemas'
import { buttonClass, inputClass } from './styles'
import { Card, ErrorList, Field } from './ui'

const SETTINGS_KEY = 'handwerker-e-rechnung.llm-settings.v1'
const API_KEY_KEY = 'handwerker-e-rechnung.llm-key'

function loadSettings(): LlmSettings {
  let stored: Partial<LlmSettings> = {}
  try {
    stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<LlmSettings>
  } catch {
    // ignore corrupted settings
  }
  const provider: LlmProvider = stored.provider === 'openai' ? 'openai' : 'gemini'
  return {
    ...LLM_DEFAULTS[provider],
    ...(stored.model ? { model: stored.model } : {}),
    ...(stored.baseUrl ? { baseUrl: stored.baseUrl } : {}),
    provider,
    // The key only lives for this browser session and is sent to nobody but the chosen provider.
    apiKey: sessionStorage.getItem(API_KEY_KEY) ?? '',
  }
}

interface Props {
  note: string
  onNoteChange: (note: string) => void
  onExtracted: (job: ExtractedJob) => void
}

export function NotePanel({ note, onNoteChange, onExtracted }: Props) {
  const [settings, setSettings] = useState(loadSettings)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [info, setInfo] = useState('')

  useEffect(() => {
    const { provider, model, baseUrl, apiKey } = settings
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ provider, model, baseUrl }))
    if (apiKey) sessionStorage.setItem(API_KEY_KEY, apiKey)
    else sessionStorage.removeItem(API_KEY_KEY)
  }, [settings])

  const hasKey = settings.apiKey.trim() !== ''

  const extract = async () => {
    setBusy(true)
    setErrors([])
    setInfo('')
    const result = await extractJob(settings, note, todayIso())
    setBusy(false)
    if (result.ok) {
      onExtracted(result.job)
      setInfo(`${result.job.lineItems.length} Position(en) übernommen – bitte unten prüfen.`)
    } else {
      setErrors(result.errors)
    }
  }

  return (
    <Card
      step={1}
      title="Baustellen-Notiz"
      actions={
        <button type="button" className={buttonClass.secondary} onClick={() => onNoteChange(SAMPLE_NOTE)}>
          Beispiel-Notiz einfügen
        </button>
      }
    >
      <textarea
        className={`${inputClass} min-h-40 font-mono`}
        value={note}
        onChange={(e) => onNoteChange(e.target.value)}
        placeholder="z. B. Kunde, Adresse, Stunden, Material, Preise …"
        aria-label="Baustellen-Notiz"
      />

      <details className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm" open={!hasKey}>
        <summary className="cursor-pointer font-medium text-slate-700">
          KI-Anbieter (optional, eigener API-Schlüssel) {hasKey ? '✓' : ''}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Anbieter</span>
            <select
              className={inputClass}
              value={settings.provider}
              onChange={(e) => {
                const provider = e.target.value as LlmProvider
                setSettings((s) => ({ ...LLM_DEFAULTS[provider], apiKey: s.apiKey }))
              }}
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI-kompatibel</option>
            </select>
          </label>
          <Field label="Modell" value={settings.model} onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))} />
          {settings.provider === 'openai' ? (
            <Field
              className="sm:col-span-2"
              label="Base-URL"
              value={settings.baseUrl}
              onChange={(e) => setSettings((s) => ({ ...s, baseUrl: e.target.value }))}
              hint="z. B. https://api.openai.com/v1 oder ein anderer kompatibler Endpunkt"
            />
          ) : null}
          <Field
            className="sm:col-span-2"
            label="API-Schlüssel"
            type="password"
            autoComplete="off"
            value={settings.apiKey}
            onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value }))}
            hint="Bleibt nur in dieser Browser-Sitzung (sessionStorage) und geht direkt an den gewählten Anbieter."
          />
        </div>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass.primary} disabled={!hasKey || !note.trim() || busy} onClick={extract}>
          {busy ? 'Extrahiere …' : 'Positionen extrahieren'}
        </button>
        <span className="text-xs text-slate-500">
          {hasKey
            ? 'Die KI liefert nur Kunde & Positionen. Summen und Steuern berechnet @jasy/e-invoice.'
            : 'Ohne API-Schlüssel einfach unten alles von Hand ausfüllen.'}
        </span>
      </div>
      {info ? <p className="mt-3 text-sm text-emerald-700">{info}</p> : null}
      <div className="mt-3">
        <ErrorList title="Die KI-Antwort wurde abgelehnt:" items={errors} />
      </div>
    </Card>
  )
}
