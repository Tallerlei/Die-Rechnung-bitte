import { extractedJobSchema, formatIssues, UNITS, type ExtractedJob } from './schemas'

export type LlmProvider = 'gemini' | 'openai'

export interface LlmSettings {
  provider: LlmProvider
  apiKey: string
  model: string
  /** OpenAI-compatible endpoints only, e.g. https://api.openai.com/v1 */
  baseUrl: string
}

export const LLM_DEFAULTS: Record<LlmProvider, Omit<LlmSettings, 'apiKey'>> = {
  gemini: { provider: 'gemini', model: 'gemini-2.5-flash', baseUrl: '' },
  openai: { provider: 'openai', model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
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
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`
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
    headers: { 'content-type': 'application/json', authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0,
      response_format: { type: 'json_object' },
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
