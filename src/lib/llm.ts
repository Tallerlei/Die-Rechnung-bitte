import { extractedJobSchema, formatIssues, UNITS, type ExtractedJob } from './schemas'

export type LlmProvider = 'gemini' | 'openrouter' | 'openai'

export interface LlmSettings {
  provider: LlmProvider
  apiKey: string
  model: string
  /** OpenAI-compatible endpoints only, e.g. https://api.openai.com/v1 */
  baseUrl: string
}

/** Offline fallbacks only - the live model list (listModels) replaces them as soon as a key is entered. */
export const LLM_DEFAULTS: Record<LlmProvider, Omit<LlmSettings, 'apiKey'>> = {
  gemini: { provider: 'gemini', model: 'gemini-3.5-flash-lite', baseUrl: '' },
  openrouter: { provider: 'openrouter', model: 'openrouter/free', baseUrl: 'https://openrouter.ai/api/v1' },
  openai: { provider: 'openai', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
}

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta'

// Models that cannot answer a text prompt with JSON (embeddings, speech, images, realtime ...).
const NON_TEXT_MODEL = /embed|tts|whisper|transcribe|audio|realtime|live|image|imagen|veo|dall-e|moderation|aqa/i

interface GeminiModelList {
  models?: { name: string; supportedGenerationMethods?: string[] }[]
  nextPageToken?: string
}

async function listGeminiModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const ids: string[] = []
  let pageToken = ''
  do {
    const url = `${GEMINI_API}/models?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`
    const response = await fetch(url, { headers: { 'x-goog-api-key': apiKey }, signal })
    if (!response.ok) throw new Error(await readError(response))
    const page = (await response.json()) as GeminiModelList
    for (const model of page.models ?? []) {
      if (model.supportedGenerationMethods?.includes('generateContent')) ids.push(model.name.replace(/^models\//, ''))
    }
    pageToken = page.nextPageToken ?? ''
  } while (pageToken)
  return ids
}

async function listOpenAiModels(baseUrl: string, apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal,
  })
  if (!response.ok) throw new Error(await readError(response))
  const data = (await response.json()) as { data?: { id: string }[] }
  return (data.data ?? []).map((m) => m.id)
}

interface OpenRouterModel {
  id: string
  architecture?: { output_modalities?: string[] }
  endpoints?: string[]
}

async function listOpenRouterModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
  // /models/user reflects the key's workspace restrictions. It returns the same OpenAI-style { data }.
  const response = await fetch(`${LLM_DEFAULTS.openrouter.baseUrl}/models/user`, {
    headers: providerHeaders('openrouter', apiKey),
    signal,
  })
  if (!response.ok) throw new Error(await readError(response))
  const data = (await response.json()) as { data?: OpenRouterModel[] }
  return (data.data ?? [])
    .filter(
      (model) =>
        (!model.architecture?.output_modalities || model.architecture.output_modalities.includes('text')) &&
        (!model.endpoints || model.endpoints.includes('/api/v1/chat/completions')),
    )
    .map((model) => model.id)
}

/** The provider's current text models, fetched live with the user's key, sorted for display. */
export async function listModels(settings: LlmSettings, signal?: AbortSignal): Promise<string[]> {
  const ids =
    settings.provider === 'gemini'
      ? await listGeminiModels(settings.apiKey, signal)
      : settings.provider === 'openrouter'
        ? await listOpenRouterModels(settings.apiKey, signal)
        : await listOpenAiModels(settings.baseUrl, settings.apiKey, signal)
  return [...new Set(ids)].filter((id) => !NON_TEXT_MODEL.test(id)).sort((a, b) => {
    // OpenRouter uses ":free" for zero-cost variants and "openrouter/free" for the free router.
    if (settings.provider === 'openrouter') {
      const aFree = a === 'openrouter/free' || a.endsWith(':free')
      const bFree = b === 'openrouter/free' || b.endsWith(':free')
      if (aFree !== bFree) return aFree ? -1 : 1
      if (a === 'openrouter/free' || b === 'openrouter/free') return a === 'openrouter/free' ? -1 : 1
    }
    return a.localeCompare(b)
  })
}

const isUnstable = (id: string) => /preview|exp|latest|\d{4}-\d{2}-\d{2}|-\d{3,}$/i.test(id)
const versionOf = (id: string) => Number(/(?:gemini|gpt)-(\d+(?:\.\d+)?)/i.exec(id)?.[1] ?? 0)

/**
 * A sensible default from a live list: the newest stable cheap/fast tier (Gemini "flash-lite", then
 * "flash"; OpenAI "mini"). Falls back to the first model for other OpenAI-compatible endpoints.
 */
export function pickDefaultModel(models: string[], provider: LlmProvider): string | undefined {
  if (provider === 'openrouter') {
    return models.find((id) => id === 'openrouter/free') ?? models.find((id) => id.endsWith(':free')) ?? models[0]
  }
  const tiers =
    provider === 'gemini'
      ? [/^gemini-[\d.]+-flash-lite$/, /^gemini-[\d.]+-flash$/, /^gemini-/]
      : [/^gpt-[\d.]+o?-mini$/, /^gpt-/]
  for (const tier of tiers) {
    const candidates = models.filter((id) => tier.test(id) && !isUnstable(id))
    if (candidates.length) return candidates.sort((a, b) => versionOf(b) - versionOf(a))[0]
  }
  return models[0]
}

/** Keeps the user's model while the provider still offers it; otherwise picks a valid default. */
export function resolveModel(current: string, models: string[], provider: LlmProvider): string {
  if (models.length === 0 || models.includes(current)) return current
  return pickDefaultModel(models, provider) ?? current
}

const unitList = Object.entries(UNITS)
  .map(([code, label]) => `${code} = ${label}`)
  .join(', ')

export const SYSTEM_PROMPT = `Du extrahierst Rechnungspositionen aus formlosen Notizen deutscher Handwerker.
Antworte AUSSCHLIESSLICH mit einem JSON-Objekt in genau dieser Form:
{
  "buyer": { "name": string, "street": string|null, "postalCode": string|null, "city": string|null, "country": "DE", "email": string|null },
  "lineItems": [ { "description": string, "quantity": number, "unit": string, "unitPriceNet": number, "vatRate": 19|7|0 } ],
  "serviceDate": "JJJJ-MM-TT"|null
}
Regeln:
- Erfinde nichts. Unbekannte Felder sind null.
- "unit" ist einer dieser UN/ECE-Codes: ${unitList}.
- Arbeitszeit mehrerer Personen: quantity = Personen × Stunden (z. B. 2 Mann je 3,5 Std → 7 HUR).
- "unitPriceNet" ist der Netto-Einzelpreis in Euro, genau wie in der Notiz genannt. Ist ein Preis ausdrücklich brutto ("inkl. MwSt."), rechne NICHT um, sondern übernimm die Zahl und hänge " (Bruttopreis lt. Notiz – bitte prüfen)" an die description an.
- Standard-USt-Satz ist 19. Nur bei ausdrücklichem Hinweis 7 oder 0.
- Berechne KEINE Summen, Gesamtbeträge oder Steuerbeträge. Diese Felder gibt es nicht.
- serviceDate nur, wenn ein Datum eindeutig ist (Jahr ggf. aus dem heutigen Datum ableiten).`

export type ExtractionResult = { ok: true; job: ExtractedJob } | { ok: false; errors: string[] }

/** Parses and validates the model's raw text answer. Tolerates ```json fences around the object. */
export function parseExtraction(raw: string): ExtractionResult {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['Die KI hat kein gültiges JSON geliefert.'] }
  }
  const parsed = extractedJobSchema.safeParse(json)
  return parsed.success ? { ok: true, job: parsed.data } : { ok: false, errors: formatIssues(parsed.error) }
}

async function readError(response: Response): Promise<string> {
  const body = await response.text().catch(() => '')
  return `HTTP ${response.status}: ${body.slice(0, 300)}`
}

async function callGemini(settings: LlmSettings, note: string, today: string): Promise<string> {
  const url = `${GEMINI_API}/models/${encodeURIComponent(settings.model)}:generateContent`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': settings.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: `Heute ist ${today}.\n\nNotiz:\n${note}` }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  })
  if (!response.ok) throw new Error(await readError(response))
  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
}

async function callOpenAiCompatible(settings: LlmSettings, note: string, today: string): Promise<string> {
  const base = settings.baseUrl.replace(/\/+$/, '')
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...providerHeaders(settings.provider, settings.apiKey) },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0,
      // OpenRouter's catalog includes providers that support JSON via instruction only. The prompt
      // requests JSON explicitly and our Zod parser still rejects non-JSON output.
      ...(settings.provider === 'openai' ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Heute ist ${today}.\n\nNotiz:\n${note}` },
      ],
    }),
  })
  if (!response.ok) throw new Error(await readError(response))
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  return data.choices?.[0]?.message?.content ?? ''
}

function providerHeaders(provider: LlmProvider, apiKey: string): Record<string, string> {
  const headers = { authorization: `Bearer ${apiKey}` }
  if (provider !== 'openrouter') return headers
  if (typeof window !== 'undefined') {
    return { ...headers, 'HTTP-Referer': window.location.origin, 'X-Title': 'Handwerker E-Rechnung' }
  }
  return headers
}

/** Sends the note straight from the browser to the user's own provider (BYOK) and validates the answer. */
export async function extractJob(settings: LlmSettings, note: string, today: string): Promise<ExtractionResult> {
  if (!settings.apiKey.trim()) return { ok: false, errors: ['Kein API-Schlüssel hinterlegt.'] }
  try {
    const raw =
      settings.provider === 'gemini'
        ? await callGemini(settings, note, today)
        : await callOpenAiCompatible(settings, note, today)
    return parseExtraction(raw)
  } catch (error) {
    return { ok: false, errors: [`KI-Anfrage fehlgeschlagen – ${error instanceof Error ? error.message : String(error)}`] }
  }
}
