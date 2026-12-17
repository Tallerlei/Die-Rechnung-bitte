import { readInvoice, renderZugferd } from '@jasy/e-invoice'
import { describe, expect, it } from 'vitest'
import { DEMO_SELLER } from './demo'
import { buildInvoice, computeTotals, generateEInvoice, hintFor } from './einvoice'
import { parseExtraction } from './llm'
import { invoiceDraftSchema, sellerProfileSchema, type InvoiceDraft } from './schemas'

const seller = sellerProfileSchema.parse(DEMO_SELLER)

const draft = (overrides: Partial<InvoiceDraft> = {}): InvoiceDraft =>
  invoiceDraftSchema.parse({
    format: 'zugferd',
    number: 'RE-2026-0042',
    issueDate: '2026-12-17',
    serviceDate: '2026-12-14',
    leitwegId: '',
    buyer: {
      name: 'Familie Schneider',
      street: 'Kirchstr. 5',
      postalCode: '79100',
      city: 'Freiburg',
      country: 'DE',
      email: 'schneider.familie@example.de',
    },
    lineItems: [
      { description: 'Gesellenstunden', quantity: '7', unit: 'HUR', unitPriceNet: '58', vatRate: '19' },
      { description: 'Waschtisch Keramik 60 cm', quantity: 1, unit: 'H87', unitPriceNet: '189,90', vatRate: 19 },
      { description: 'Anfahrt', quantity: 1, unit: 'LS', unitPriceNet: 35, vatRate: 19 },
    ],
    ...overrides,
  })

describe('extracted job note schema (LLM boundary)', () => {
  it('accepts a valid model answer, normalizes German units/numbers and drops invented totals', () => {
    const result = parseExtraction(`\`\`\`json
      {
        "buyer": { "name": "Familie Schneider", "street": null, "postalCode": "79100", "city": "Freiburg", "country": null, "email": null },
        "lineItems": [
          { "description": "Gesellenstunden", "quantity": "3,5", "unit": "Std", "unitPriceNet": 58, "vatRate": 19 },
          { "description": "Silikon", "quantity": 1, "unit": "Stk", "unitPriceNet": "8,90", "vatRate": "19" }
        ],
        "serviceDate": null,
        "total": 999.99
      }
    \`\`\``)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.job.buyer).toMatchObject({ name: 'Familie Schneider', street: '', country: 'DE', email: '' })
    expect(result.job.lineItems).toEqual([
      { description: 'Gesellenstunden', quantity: 3.5, unit: 'HUR', unitPriceNet: 58, vatRate: 19 },
      { description: 'Silikon', quantity: 1, unit: 'H87', unitPriceNet: 8.9, vatRate: 19 },
    ])
    expect(result.job).not.toHaveProperty('total')
    expect(result.job.serviceDate).toBeUndefined()
  })

  it('rejects answers without line items, with bad quantities, units or VAT rates', () => {
    expect(parseExtraction('not json')).toEqual({ ok: false, errors: ['Die KI hat kein gültiges JSON geliefert.'] })

    const empty = parseExtraction(JSON.stringify({ buyer: { name: 'X' }, lineItems: [] }))
    expect(empty.ok).toBe(false)

    const bad = parseExtraction(
      JSON.stringify({
        buyer: { name: '' },
        lineItems: [{ description: 'Fliesen', quantity: -2, unit: 'Eimer', unitPriceNet: 10, vatRate: 16 }],
      }),
    )
    expect(bad.ok).toBe(false)
    if (bad.ok) return
    expect(bad.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^buyer\.name: Kundenname fehlt/),
        expect.stringMatching(/^Position 1\.quantity: Menge muss größer als 0/),
        expect.stringMatching(/^Position 1\.unit: Unbekannte Einheit/),
        expect.stringMatching(/^Position 1\.vatRate: USt-Satz muss 19, 7 oder 0/),
      ]),
    )
  })
})

describe('seller profile schema', () => {
  it('requires a valid IBAN and either a VAT ID or a tax number', () => {
    expect(seller.iban).toBe('DE02120300000000202051')
    const result = sellerProfileSchema.safeParse({ ...DEMO_SELLER, iban: 'DE02120300000000202052', vatId: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual(['iban', 'vatId'])
  })
})

describe('mapping to @jasy/e-invoice', () => {
  it('maps profile + draft to an Invoice and renders ZUGFeRD PDF/A-3 bytes with EN 16931 XML', async () => {
    const invoice = buildInvoice(seller, draft())
    expect(invoice.seller).toMatchObject({
      vatId: 'DE123456789',
      electronicAddress: { id: 'rechnung@holzmann-shk.de', scheme: 'EM' },
      contacts: [{ name: 'Thomas Holzmann', phone: '+49 761 1234567' }],
    })
    expect(invoice.lines[0]).toEqual({
      name: 'Gesellenstunden',
      quantity: 7,
      unit: 'HUR',
      netUnitPrice: 58,
      vat: { category: 'S', ratePercent: 19 },
    })
    expect(invoice.payment?.terms?.[0]?.dueDate).toBe('2026-12-31')
    expect(invoice.buyerReference).toBeUndefined()

    const outcome = await generateEInvoice(seller, draft())
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    const { pdf, xml, pdfFileName, xmlFileName } = outcome.value

    expect(new TextDecoder().decode(pdf.subarray(0, 8))).toBe('%PDF-1.7')
    expect(pdfFileName).toBe('RE-2026-0042.pdf')
    expect(xmlFileName).toBe('RE-2026-0042_factur-x.xml')
    expect(xml).toContain('<rsm:CrossIndustryInvoice')
    expect(xml).toContain('urn:cen.eu:en16931:2017')
    // 7 × 58 + 189.90 + 35 = 630.90 net, 119.87 VAT, 750.77 gross - derived by the library
    expect(xml).toContain('<ram:TaxBasisTotalAmount>630.90</ram:TaxBasisTotalAmount>')
    expect(xml).toContain('<ram:GrandTotalAmount>750.77</ram:GrandTotalAmount>')

    // The XML embedded in the PDF reads back as the same invoice.
    const read = await readInvoice(pdf)
    expect(read.profile).toBe('en16931')
    expect(read.invoice.number).toBe('RE-2026-0042')
    expect(read.invoice.lines).toHaveLength(3)
  })

  it('derives live totals via computeInvoice, including mixed VAT rates', () => {
    const totals = computeTotals([
      { description: 'Arbeit', quantity: 2, unit: 'HUR', unitPriceNet: 50, vatRate: 19 },
      { description: 'Fachbuch', quantity: 1, unit: 'H87', unitPriceNet: 10, vatRate: 7 },
    ])
    expect(totals).toEqual({
      net: 110,
      vat: [
        { rate: 19, base: 100, amount: 19 },
        { rate: 7, base: 10, amount: 0.7 },
      ],
      gross: 129.7,
    })
  })
})

describe('XRechnung', () => {
  it('reports the missing Leitweg-ID (buyerReference) from @jasy/e-invoice', async () => {
    const xDraft = draft({ format: 'xrechnung', leitwegId: '' })
    await expect(renderZugferd(buildInvoice(seller, xDraft), { profile: 'xrechnung' })).rejects.toThrow(
      /Leitweg-ID - set invoice\.buyerReference \(BT-10\)/,
    )

    const outcome = await generateEInvoice(seller, xDraft)
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.problems).toEqual([expect.stringMatching(/Leitweg-ID.*BT-10/)])
    expect(hintFor(outcome.problems[0])).toMatch(/Leitweg-ID/)
  })

  it('renders once the Leitweg-ID is set', async () => {
    const outcome = await generateEInvoice(seller, draft({ format: 'xrechnung', leitwegId: '04011000-12345-67' }))
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.value.xmlFileName).toBe('RE-2026-0042_xrechnung.xml')
    expect(outcome.value.xml).toContain('urn:xeinkauf.de:kosit:xrechnung_3.0')
    expect(outcome.value.xml).toContain('<ram:BuyerReference>04011000-12345-67</ram:BuyerReference>')
  })
})
