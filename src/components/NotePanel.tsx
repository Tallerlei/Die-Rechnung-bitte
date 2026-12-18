import { useEffect, useRef, useState } from 'react'
import { SAMPLE_NOTE } from '../lib/demo'
import { todayIso } from '../lib/einvoice'
import { extractJob, listModels, LLM_DEFAULTS, resolveModel, type LlmProvider, type LlmSettings } from '../lib/llm'
import type { ExtractedJob } from '../lib/schemas'
import { buttonClass, inputClass } from './styles'
import { Card, ErrorList, Field } from './ui'

const SETTINGS_KEY = 'handwerker-e-rechnung.llm-settings.v1'
const API_KEY_KEY = 'handwerker-e-rechnung.llm-key'
const providerKey = (provider: LlmProvider) => `${API_KEY_KEY}.${provider}`

function loadProviderKey(provider: LlmProvider, allowLegacy = false): string {
  return sessionStorage.getItem(providerKey(provider)) ?? (allowLegacy ? sessionStorage.getItem(API_KEY_KEY) : null) ?? ''
}

function loadSettings(): LlmSettings {
  let stored: Partial<LlmSettings> = {}
  try {
    stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<LlmSettings>
  } catch {
    // ignore corrupted settings
  }
  const provider: LlmProvider =
    stored.provider === 'openai' || stored.provider === 'openrouter' ? stored.provider : 'gemini'
  return {
    ...LLM_DEFAULTS[provider],
    ...(stored.model ? { model: stored.model } : {}),
    ...(stored.baseUrl ? { baseUrl: stored.baseUrl } : {}),
    provider,
    // The key only lives for this browser session and is sent to nobody but the chosen provider.
    apiKey: loadProviderKey(provider, true),
  }
}

interface Props {
  note: string
  onNoteChange: (note: string) => void
  onExtracted: (job: ExtractedJob) => void
}

interface ModelList {
  /** provider|baseUrl|apiKey the list was loaded for - a list for other settings is ignored. */
  key: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  models: string[]
  message: string
}

export function NotePanel({ note, onNoteChange, onExtracted }: Props) {
  const [settings, setSettings] = useState(loadSettings)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [info, setInfo] = useState('')
  const [modelList, setModelList] = useState<ModelList>({ key: '', status: 'idle', models: [], message: '' })
  const [reloadToken, setReloadToken] = useState(0)
  const modelRef = useRef(settings.model)
  // Open on first visit (no key yet); afterwards the user toggles it - typing a key must not collapse it.
  const [startOpen] = useState(() => !settings.apiKey)

  useEffect(() => {
    const { provider, model, baseUrl, apiKey } = settings
    modelRef.current = model
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ provider, model, baseUrl }))
    if (apiKey) sessionStorage.setItem(providerKey(provider), apiKey)
    else sessionStorage.removeItem(providerKey(provider))
    // Migrate the old shared key once for its provider, so it cannot later be sent to another one.
    sessionStorage.removeItem(API_KEY_KEY)
  }, [settings])

  const { provider, apiKey, baseUrl } = settings
  const listKey = `${provider}|${baseUrl}|${apiKey}`

  // Load the provider's live model list whenever the key/endpoint changes, so the chosen model is valid.
  useEffect(() => {
    if (!apiKey.trim()) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setModelList({ key: listKey, status: 'loading', models: [], message: '' })
      try {
        const models = await listModels({ provider, apiKey, baseUrl, model: '' }, controller.signal)
        const previous = modelRef.current
        const model = resolveModel(previous, models, provider)
        if (model !== previous) setSettings((s) => ({ ...s, model }))
        setModelList({
          key: listKey,
          status: 'ready',
          models,
          message:
            model !== previous
              ? `„${previous}“ ist nicht (mehr) verfügbar – „${model}“ gewählt.`
              : provider === 'openrouter'
                ? `${models.length} Modelle verfügbar – kostenlose zuerst.`
                : `${models.length} Modelle verfügbar.`,
        })
      } catch (error) {
        if (controller.signal.aborted) return
        setModelList({
          key: listKey,
          status: 'error',
          models: [],
          message: `Modellliste nicht abrufbar (${error instanceof Error ? error.message : String(error)}). Modell bitte von Hand eintragen.`,
        })
      }
    }, 500)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [provider, apiKey, baseUrl, listKey, reloadToken])

  const hasKey = apiKey.trim() !== ''
  const list = hasKey && modelList.key === listKey ? modelList : null
  const models = list?.status === 'ready' ? list.models : []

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
      // An unknown/retired model answers 404: refresh the list so a valid one gets selected.
      if (result.errors.some((e) => e.includes('HTTP 404'))) setReloadToken((n) => n + 1)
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

      <details className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm" open={startOpen}>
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
                setSettings(() => ({ ...LLM_DEFAULTS[provider], apiKey: loadProviderKey(provider) }))
              }}
            >
              <option value="gemini">Google Gemini</option>
              <option value="openrouter">OpenRouter (viele Gratis-Modelle)</option>
              <option value="openai">OpenAI-kompatibel</option>
            </select>
          </label>
          <div className="block text-sm">
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="llm-model" className="font-medium text-slate-700">
                Modell
              </label>
              <button
                type="button"
                className={buttonClass.ghost}
                disabled={!hasKey || list?.status === 'loading'}
                onClick={() => setReloadToken((n) => n + 1)}
                title="Aktuelle Modellliste beim Anbieter abrufen"
              >
                {list?.status === 'loading' ? 'lädt …' : '↻ Liste aktualisieren'}
              </button>
            </div>
            {models.length > 0 ? (
              <select
                id="llm-model"
                className={inputClass}
                value={settings.model}
                onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
              >
                {models.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="llm-model"
                className={inputClass}
                value={settings.model}
                onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
              />
            )}
            {list?.message ? (
              <span className={`mt-1 block text-xs ${list.status === 'error' ? 'text-red-600' : 'text-slate-500'}`}>
                {list.message}
              </span>
            ) : (
              <span className="mt-1 block text-xs text-slate-500">
                {hasKey ? 'Lade verfügbare Modelle …' : 'Mit API-Schlüssel wird die aktuelle Modellliste geladen.'}
              </span>
            )}
          </div>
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
            hint="Bleibt nur in dieser Browser-Sitzung (sessionStorage), getrennt pro Anbieter, und geht nur dorthin."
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
