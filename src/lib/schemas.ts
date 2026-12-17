import { z } from 'zod'

/** UN/ECE Rec 20 unit codes offered in the UI, with the German label shown to the user. */
export const UNITS = {
  HUR: 'Stunde',
  H87: 'Stück',
  MTR: 'Meter',
  MTK: 'Quadratmeter',
  MTQ: 'Kubikmeter',
  KGM: 'Kilogramm',
  LTR: 'Liter',
  KMT: 'Kilometer',
  DAY: 'Tag',
  LS: 'Pauschale',
} as const

export type UnitCode = keyof typeof UNITS
export const UNIT_CODES = Object.keys(UNITS) as [UnitCode, ...UnitCode[]]

const UNIT_ALIASES: Record<string, UnitCode> = {
  h: 'HUR', std: 'HUR', stunde: 'HUR', stunden: 'HUR', hour: 'HUR', hours: 'HUR',
  stk: 'H87', stück: 'H87', stueck: 'H87', st: 'H87', piece: 'H87', c62: 'H87',
  m: 'MTR', meter: 'MTR', lfm: 'MTR',
  m2: 'MTK', 'm²': 'MTK', qm: 'MTK', quadratmeter: 'MTK',
  m3: 'MTQ', 'm³': 'MTQ', cbm: 'MTQ', kubikmeter: 'MTQ',
  kg: 'KGM', kilogramm: 'KGM',
  l: 'LTR', liter: 'LTR',
  km: 'KMT', kilometer: 'KMT',
  tag: 'DAY', tage: 'DAY', day: 'DAY',
  pauschal: 'LS', pauschale: 'LS', psch: 'LS', 'pausch.': 'LS', lump: 'LS',
}

/** Accepts a Rec 20 code or a common German abbreviation ("Std", "m²", "pauschal"). */
export function normalizeUnit(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (trimmed.toUpperCase() in UNITS) return trimmed.toUpperCase()
  return UNIT_ALIASES[trimmed.toLowerCase()] ?? trimmed
}

/** "1.234,5" / "3,5" (German) or "3.5" → number; numbers pass through. */
export function parseGermanNumber(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const s = value.trim().replace(/\s|€/g, '')
  if (s === '') return undefined
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const n = Number(normalized)
  return Number.isFinite(n) ? n : value
}

const number = () => z.preprocess(parseGermanNumber, z.number({ error: 'Zahl erwartet' }))
const required = (label: string) => z.string().trim().min(1, `${label} fehlt`)
const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v ?? '')
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT erwartet')

export const VAT_RATES = [19, 7, 0] as const
export type VatRate = (typeof VAT_RATES)[number]

// ---------------------------------------------------------------------------------------------
// LLM extraction boundary: the model returns ONLY these facts. No totals, no tax amounts - those
// are derived by @jasy/e-invoice. Unknown keys (e.g. a "total" the model invents) are stripped.
// ---------------------------------------------------------------------------------------------

export const buyerSchema = z.object({
  name: required('Kundenname'),
  street: optionalText,
  postalCode: optionalText,
  city: optionalText,
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Ländercode mit 2 Buchstaben erwartet (z. B. DE)')
    .nullish()
    .transform((v) => v ?? 'DE'),
  email: z
    .union([z.email('Ungültige E-Mail-Adresse'), z.literal('')])
    .nullish()
    .transform((v) => v ?? ''),
})

export const lineItemSchema = z.object({
  description: required('Positionsbeschreibung'),
  quantity: number().refine((n) => n > 0, 'Menge muss größer als 0 sein'),
  unit: z.preprocess(normalizeUnit, z.enum(UNIT_CODES, { error: 'Unbekannte Einheit' })),
  unitPriceNet: number().refine((n) => n >= 0, 'Nettopreis darf nicht negativ sein'),
  vatRate: z.preprocess(
    parseGermanNumber,
    z.union([z.literal(19), z.literal(7), z.literal(0)], { error: 'USt-Satz muss 19, 7 oder 0 sein' }),
  ),
})

export const extractedJobSchema = z.object({
  buyer: buyerSchema,
  lineItems: z.array(lineItemSchema).min(1, 'Mindestens eine Position erforderlich'),
  serviceDate: isoDate.nullish().transform((v) => v ?? undefined),
})

export type Buyer = z.output<typeof buyerSchema>
export type LineItem = z.output<typeof lineItemSchema>
export type ExtractedJob = z.output<typeof extractedJobSchema>

// ---------------------------------------------------------------------------------------------
// Seller profile (persisted in localStorage)
// ---------------------------------------------------------------------------------------------

/** ISO 13616 mod-97 check. */
export function isValidIban(iban: string): boolean {
  const s = iban.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false
  const rearranged = s.slice(4) + s.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const digits = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55)
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97
  }
  return remainder === 1
}

export const sellerProfileSchema = z
  .object({
    companyName: required('Firmenname'),
    contactName: required('Ansprechpartner'),
    street: required('Straße'),
    postalCode: z.string().trim().regex(/^\d{5}$/, 'PLZ mit 5 Ziffern erwartet'),
    city: required('Ort'),
    country: z.literal('DE'),
    email: z.email('Ungültige E-Mail-Adresse'),
    phone: required('Telefon'),
    vatId: z
      .string()
      .trim()
      .toUpperCase()
      .transform((v) => v.replace(/\s/g, ''))
      .refine((v) => v === '' || /^DE\d{9}$/.test(v), 'USt-IdNr. im Format DE123456789 erwartet'),
    taxNumber: z.string().trim(),
    iban: z
      .string()
      .transform((v) => v.replace(/\s/g, '').toUpperCase())
      .refine(isValidIban, 'IBAN ist ungültig (Prüfziffer)'),
    bic: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === '' || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v), 'BIC ist ungültig'),
    paymentTermsDays: z.coerce
      .number({ error: 'Zahl erwartet' })
      .int('Ganze Tage erwartet')
      .min(0, 'Mindestens 0 Tage')
      .max(120, 'Höchstens 120 Tage'),
  })
  .refine((s) => s.vatId !== '' || s.taxNumber !== '', {
    path: ['vatId'],
    message: 'USt-IdNr. oder Steuernummer angeben (eines von beiden ist Pflicht)',
  })

export type SellerProfile = z.output<typeof sellerProfileSchema>
/** The editable form state: every field as the user typed it. */
export type SellerProfileForm = { [K in keyof SellerProfile]: string }

// ---------------------------------------------------------------------------------------------
// Invoice draft (form → validated domain object)
// ---------------------------------------------------------------------------------------------

export const INVOICE_FORMATS = ['zugferd', 'xrechnung'] as const
export type InvoiceFormat = (typeof INVOICE_FORMATS)[number]

export const invoiceDraftSchema = z.object({
  format: z.enum(INVOICE_FORMATS),
  number: required('Rechnungsnummer'),
  issueDate: isoDate,
  serviceDate: isoDate,
  // Deliberately optional here: XRechnung's Leitweg-ID requirement is enforced by @jasy/e-invoice.
  leitwegId: z.string().trim(),
  buyer: buyerSchema,
  lineItems: z.array(lineItemSchema).min(1, 'Mindestens eine Position erforderlich'),
})

export type InvoiceDraft = z.output<typeof invoiceDraftSchema>

/** Zod issues as "path: message" lines in German UI wording. */
export function formatIssues(error: z.ZodError, labels: Record<string, string> = {}): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.')
    const label = labels[path] ?? path.replace(/lineItems\.(\d+)/, (_, i) => `Position ${Number(i) + 1}`)
    return label ? `${label}: ${issue.message}` : issue.message
  })
}
