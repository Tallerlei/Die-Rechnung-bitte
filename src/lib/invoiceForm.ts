import { todayIso } from './einvoice'
import type { ExtractedJob, InvoiceFormat, UnitCode } from './schemas'

export interface LineItemForm {
  key: string
  description: string
  quantity: string
  unit: UnitCode
  unitPriceNet: string
  vatRate: string
}

export interface BuyerForm {
  name: string
  street: string
  postalCode: string
  city: string
  country: string
  email: string
}

export interface InvoiceForm {
  format: InvoiceFormat
  number: string
  issueDate: string
  serviceDate: string
  leitwegId: string
  buyer: BuyerForm
  lineItems: LineItemForm[]
}

let keyCounter = 0
const nextKey = () => `line-${++keyCounter}`

const formatNumber = (n: number, minFractionDigits = 0) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: minFractionDigits, maximumFractionDigits: 10, useGrouping: false })

export function emptyLine(): LineItemForm {
  return { key: nextKey(), description: '', quantity: '1', unit: 'HUR', unitPriceNet: '', vatRate: '19' }
}

export function initialForm(now = new Date()): InvoiceForm {
  const today = todayIso(now)
  return {
    format: 'zugferd',
    number: `RE-${today.replaceAll('-', '')}-01`,
    issueDate: today,
    serviceDate: today,
    leitwegId: '',
    buyer: { name: '', street: '', postalCode: '', city: '', country: 'DE', email: '' },
    lineItems: [emptyLine()],
  }
}

/** Puts a validated extraction into the editable form, keeping invoice meta data the user already set. */
export function applyJob(form: InvoiceForm, job: ExtractedJob): InvoiceForm {
  return {
    ...form,
    serviceDate: job.serviceDate ?? form.serviceDate,
    buyer: { ...job.buyer },
    lineItems: job.lineItems.map((item) => ({
      key: nextKey(),
      description: item.description,
      quantity: formatNumber(item.quantity),
      unit: item.unit,
      unitPriceNet: formatNumber(item.unitPriceNet, 2),
      vatRate: String(item.vatRate),
    })),
  }
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
export const formatEuro = (n: number) => euro.format(n)
