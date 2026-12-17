import {
  computeInvoice,
  en16931Problems,
  NotInProfileError,
  renderZugferd,
  toDecimalString,
  xrechnungProblems,
  type Invoice,
  type InvoiceLine,
  type LineVat,
} from '@jasy/e-invoice'
import type { InvoiceDraft, InvoiceFormat, LineItem, SellerProfile, VatRate } from './schemas'

export const FORMAT_INFO: Record<InvoiceFormat, { label: string; profile: 'en16931' | 'xrechnung'; xmlName: string }> = {
  zugferd: { label: 'ZUGFeRD (B2B)', profile: 'en16931', xmlName: 'factur-x.xml' },
  xrechnung: { label: 'XRechnung (B2G)', profile: 'xrechnung', xmlName: 'xrechnung.xml' },
}

/** Adds whole days to an ISO date, in UTC so no timezone can shift it. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function todayIso(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function lineVat(rate: VatRate): LineVat {
  // 0 % in Germany (e.g. PV systems, § 12 Abs. 3 UStG) is zero-rated: category Z, no rate stated.
  return rate === 0 ? { category: 'Z' } : { category: 'S', ratePercent: rate }
}

function toLine(item: LineItem): InvoiceLine {
  return {
    name: item.description,
    quantity: item.quantity,
    unit: item.unit,
    netUnitPrice: item.unitPriceNet,
    vat: lineVat(item.vatRate),
  }
}

/** Maps the validated seller profile + invoice draft onto @jasy/e-invoice's `Invoice` (rc.2 model). */
export function buildInvoice(seller: SellerProfile, draft: InvoiceDraft): Invoice {
  const { buyer } = draft
  const isXRechnung = draft.format === 'xrechnung'
  const leitwegId = draft.leitwegId.trim()
  const dueDate = addDays(draft.issueDate, seller.paymentTermsDays)

  const buyerElectronicAddress = buyer.email
    ? { id: buyer.email, scheme: 'EM' }
    : isXRechnung && leitwegId
      ? { id: leitwegId, scheme: '0204' } // the Leitweg-ID doubles as the buyer's Peppol address
      : undefined

  return {
    number: draft.number,
    issueDate: draft.issueDate,
    type: 380,
    currency: 'EUR',
    ...(isXRechnung && leitwegId ? { buyerReference: leitwegId } : {}),
    seller: {
      name: seller.companyName,
      ...(seller.vatId ? { vatId: seller.vatId } : {}),
      ...(seller.taxNumber ? { taxNumber: seller.taxNumber } : {}),
      address: {
        line1: seller.street,
        postCode: seller.postalCode,
        city: seller.city,
        country: seller.country,
      },
      electronicAddress: { id: seller.email, scheme: 'EM' },
      contacts: [{ name: seller.contactName, phone: seller.phone, email: seller.email }],
    },
    buyer: {
      name: buyer.name,
      address: {
        ...(buyer.street ? { line1: buyer.street } : {}),
        ...(buyer.postalCode ? { postCode: buyer.postalCode } : {}),
        ...(buyer.city ? { city: buyer.city } : {}),
        country: buyer.country,
      },
      ...(buyerElectronicAddress ? { electronicAddress: buyerElectronicAddress } : {}),
      ...(buyer.email ? { contacts: [{ email: buyer.email }] } : {}),
    },
    delivery: { date: draft.serviceDate },
    lines: draft.lineItems.map(toLine),
    payment: {
      means: [
        {
          code: '58', // SEPA credit transfer
          account: { iban: seller.iban, name: seller.companyName, ...(seller.bic ? { bic: seller.bic } : {}) },
        },
      ],
      terms: [
        {
          dueDate,
          description:
            seller.paymentTermsDays === 0
              ? 'Zahlbar sofort ohne Abzug.'
              : `Zahlbar innerhalb von ${seller.paymentTermsDays} Tagen ohne Abzug.`,
        },
      ],
      reference: draft.number,
    },
  }
}

/** @jasy/e-invoice's own pre-flight for the chosen profile. Empty = ready to render. */
export function preflight(invoice: Invoice, format: InvoiceFormat): string[] {
  return format === 'xrechnung' ? xrechnungProblems(invoice) : en16931Problems(invoice)
}

export interface GeneratedInvoice {
  format: InvoiceFormat
  pdf: Uint8Array
  xml: string
  xmlFileName: string
  pdfFileName: string
  droppedCharacters: string[]
}

export type GenerateOutcome = { ok: true; value: GeneratedInvoice } | { ok: false; problems: string[] }

/** Splits renderZugferd's "Invoice is not X-ready:\n  - a\n  - b" into its individual problems. */
export function problemsFromError(error: unknown): string[] {
  if (error instanceof NotInProfileError) return error.problems.map((p) => p.message)
  const message = error instanceof Error ? error.message : String(error)
  const items = message
    .split('\n')
    .filter((line) => line.trim().startsWith('- '))
    .map((line) => line.trim().slice(2))
  return items.length > 0 ? items : [message]
}

const safeFileName = (s: string) => s.replace(/[^\w.-]+/g, '_')

export async function generateEInvoice(seller: SellerProfile, draft: InvoiceDraft): Promise<GenerateOutcome> {
  const invoice = buildInvoice(seller, draft)
  const problems = preflight(invoice, draft.format)
  if (problems.length > 0) return { ok: false, problems }

  const info = FORMAT_INFO[draft.format]
  try {
    const { bytes, xml, droppedCharacters } = await renderZugferd(invoice, { profile: info.profile, locale: 'de' })
    const base = safeFileName(draft.number)
    return {
      ok: true,
      value: {
        format: draft.format,
        pdf: bytes,
        xml,
        pdfFileName: `${base}.pdf`,
        xmlFileName: `${base}_${info.xmlName}`,
        droppedCharacters,
      },
    }
  } catch (error) {
    return { ok: false, problems: problemsFromError(error) }
  }
}

export interface Totals {
  net: number
  vat: { rate: number; base: number; amount: number }[]
  gross: number
}

/** Live totals for the editor, derived by @jasy/e-invoice's `computeInvoice` (never by the LLM). */
export function computeTotals(items: LineItem[]): Totals | null {
  if (items.length === 0) return null
  const address = { country: 'DE' }
  const computed = computeInvoice({
    number: 'preview',
    issueDate: '2000-01-01',
    currency: 'EUR',
    seller: { name: 'preview', address },
    buyer: { name: 'preview', address },
    lines: items.map(toLine),
  })
  const num = (d: Parameters<typeof toDecimalString>[0]) => Number(toDecimalString(d))
  return {
    net: num(computed.taxBasisTotal),
    vat: computed.vatBreakdown.map((v) => ({
      rate: v.ratePercent,
      base: num(v.taxableAmount),
      amount: num(v.taxAmount),
    })),
    gross: num(computed.grandTotal),
  }
}

const HINTS: [RegExp, string][] = [
  [/BT-10\b/, 'Leitweg-ID im Rechnungsformular eintragen (bei XRechnung Pflicht).'],
  [/BT-49\b/, 'E-Mail des Kunden oder Leitweg-ID eintragen.'],
  [/BT-3[4-9]\b|BT-4[1-3]\b/, 'Firmenprofil vervollständigen (Adresse, Ansprechpartner, Telefon, E-Mail).'],
  [/BT-3[12]\b/, 'USt-IdNr. oder Steuernummer im Firmenprofil eintragen.'],
  [/BT-84\b|BG-16\b/, 'IBAN im Firmenprofil eintragen.'],
  [/BT-72\b|BG-14\b/, 'Leistungsdatum eintragen.'],
]

/** A German "what to do" for a problem reported by @jasy/e-invoice, if one is known. */
export function hintFor(problem: string): string | undefined {
  return HINTS.find(([pattern]) => pattern.test(problem))?.[1]
}
