import { useMemo } from 'react'
import { computeTotals, FORMAT_INFO } from '../lib/einvoice'
import { emptyLine, formatEuro, type BuyerForm, type InvoiceForm, type LineItemForm } from '../lib/invoiceForm'
import { INVOICE_FORMATS, lineItemSchema, UNIT_CODES, UNITS, VAT_RATES, type LineItem } from '../lib/schemas'
import { buttonClass, inputClass } from './styles'
import { Card, Field } from './ui'

interface Props {
  form: InvoiceForm
  onChange: (update: (form: InvoiceForm) => InvoiceForm) => void
}

export function InvoiceEditor({ form, onChange }: Props) {
  const set = <K extends keyof InvoiceForm>(key: K, value: InvoiceForm[K]) => onChange((f) => ({ ...f, [key]: value }))
  const setBuyer = (key: keyof BuyerForm, value: string) => onChange((f) => ({ ...f, buyer: { ...f.buyer, [key]: value } }))
  const setLine = (key: string, patch: Partial<LineItemForm>) =>
    onChange((f) => ({ ...f, lineItems: f.lineItems.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))

  const parsedLines = useMemo(
    () => form.lineItems.map((line) => lineItemSchema.safeParse(line)),
    [form.lineItems],
  )
  const totals = useMemo(() => {
    const valid = parsedLines.filter((p) => p.success).map((p) => p.data as LineItem)
    return valid.length ? computeTotals(valid) : null
  }, [parsedLines])
  const invalidCount = parsedLines.filter((p) => !p.success).length

  const isXRechnung = form.format === 'xrechnung'

  return (
    <Card step={2} title="Rechnung prüfen & bearbeiten">
      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-medium text-slate-700">Format</legend>
        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1" role="radiogroup">
          {INVOICE_FORMATS.map((format) => (
            <label
              key={format}
              className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium transition ${
                form.format === format ? 'bg-white text-amber-800 shadow' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <input
                type="radio"
                name="format"
                className="sr-only"
                checked={form.format === format}
                onChange={() => set('format', format)}
              />
              {FORMAT_INFO[format].label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {isXRechnung
            ? 'XRechnung 3.0 (CII) für öffentliche Auftraggeber – Leitweg-ID ist Pflicht.'
            : 'ZUGFeRD / Factur-X, Profil EN 16931: PDF/A-3 mit eingebetteter XML – Standard für Geschäftskunden.'}
        </p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Rechnungsnummer" value={form.number} onChange={(e) => set('number', e.target.value)} />
        <Field label="Rechnungsdatum" type="date" value={form.issueDate} onChange={(e) => set('issueDate', e.target.value)} />
        <Field label="Leistungsdatum" type="date" value={form.serviceDate} onChange={(e) => set('serviceDate', e.target.value)} />
        {isXRechnung ? (
          <Field
            className="sm:col-span-3"
            label="Leitweg-ID (BT-10)"
            placeholder="z. B. 04011000-12345-67"
            value={form.leitwegId}
            onChange={(e) => set('leitwegId', e.target.value)}
            hint="Vom öffentlichen Auftraggeber mitgeteilt."
          />
        ) : null}
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-800">Kunde (Rechnungsempfänger)</h3>
      <div className="grid gap-3 sm:grid-cols-6">
        <Field className="sm:col-span-6" label="Name" value={form.buyer.name} onChange={(e) => setBuyer('name', e.target.value)} />
        <Field className="sm:col-span-6" label="Straße" value={form.buyer.street} onChange={(e) => setBuyer('street', e.target.value)} />
        <Field className="sm:col-span-2" label="PLZ" value={form.buyer.postalCode} onChange={(e) => setBuyer('postalCode', e.target.value)} />
        <Field className="sm:col-span-3" label="Ort" value={form.buyer.city} onChange={(e) => setBuyer('city', e.target.value)} />
        <Field className="sm:col-span-1" label="Land" maxLength={2} value={form.buyer.country} onChange={(e) => setBuyer('country', e.target.value)} />
        <Field
          className="sm:col-span-6"
          label="E-Mail"
          type="email"
          value={form.buyer.email}
          onChange={(e) => setBuyer('email', e.target.value)}
          hint={isXRechnung ? 'Ohne E-Mail wird die Leitweg-ID als elektronische Adresse (BT-49) verwendet.' : undefined}
        />
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-800">Positionen</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="pb-1 font-medium">Beschreibung</th>
              <th className="w-20 pb-1 font-medium">Menge</th>
              <th className="w-32 pb-1 font-medium">Einheit</th>
              <th className="w-28 pb-1 font-medium">Netto/Einheit €</th>
              <th className="w-20 pb-1 font-medium">USt</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {form.lineItems.map((line, i) => {
              const parsed = parsedLines[i]
              const pristine = !line.description.trim() && !line.unitPriceNet.trim()
              const issues = parsed.success || pristine ? [] : parsed.error.issues
              const bad = (field: string) => issues.some((issue) => issue.path[0] === field)
              return (
                <tr key={line.key} className="align-top">
                  <td className="py-1 pr-2">
                    <input
                      className={inputClass}
                      aria-label={`Beschreibung Position ${i + 1}`}
                      aria-invalid={bad('description')}
                      value={line.description}
                      onChange={(e) => setLine(line.key, { description: e.target.value })}
                    />
                    {issues.length ? (
                      <span className="mt-0.5 block text-xs text-red-600">{issues.map((x) => x.message).join(' · ')}</span>
                    ) : null}
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      className={`${inputClass} text-right`}
                      inputMode="decimal"
                      aria-label={`Menge Position ${i + 1}`}
                      aria-invalid={bad('quantity')}
                      value={line.quantity}
                      onChange={(e) => setLine(line.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <select
                      className={inputClass}
                      aria-label={`Einheit Position ${i + 1}`}
                      value={line.unit}
                      onChange={(e) => setLine(line.key, { unit: e.target.value as LineItemForm['unit'] })}
                    >
                      {UNIT_CODES.map((code) => (
                        <option key={code} value={code}>
                          {UNITS[code]} ({code})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      className={`${inputClass} text-right`}
                      inputMode="decimal"
                      aria-label={`Nettopreis Position ${i + 1}`}
                      aria-invalid={bad('unitPriceNet')}
                      value={line.unitPriceNet}
                      onChange={(e) => setLine(line.key, { unitPriceNet: e.target.value })}
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <select
                      className={inputClass}
                      aria-label={`USt-Satz Position ${i + 1}`}
                      value={line.vatRate}
                      onChange={(e) => setLine(line.key, { vatRate: e.target.value })}
                    >
                      {VAT_RATES.map((rate) => (
                        <option key={rate} value={String(rate)}>
                          {rate} %
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1">
                    <button
                      type="button"
                      className={buttonClass.ghost}
                      aria-label={`Position ${i + 1} entfernen`}
                      disabled={form.lineItems.length === 1}
                      onClick={() => onChange((f) => ({ ...f, lineItems: f.lineItems.filter((l) => l.key !== line.key) }))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className={`${buttonClass.secondary} mt-2`}
        onClick={() => onChange((f) => ({ ...f, lineItems: [...f.lineItems, emptyLine()] }))}
      >
        + Position
      </button>

      <div className="mt-5 flex justify-end">
        <dl className="w-full max-w-xs space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          {totals ? (
            <>
              <div className="flex justify-between">
                <dt className="text-slate-600">Netto</dt>
                <dd className="tabular-nums">{formatEuro(totals.net)}</dd>
              </div>
              {totals.vat.map((v) => (
                <div key={v.rate} className="flex justify-between">
                  <dt className="text-slate-600">
                    USt {v.rate} % auf {formatEuro(v.base)}
                  </dt>
                  <dd className="tabular-nums">{formatEuro(v.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold">
                <dt>Brutto</dt>
                <dd className="tabular-nums">{formatEuro(totals.gross)}</dd>
              </div>
            </>
          ) : (
            <p className="text-slate-500">Noch keine gültigen Positionen.</p>
          )}
          {invalidCount > 0 && totals ? (
            <p className="text-xs text-amber-700">{invalidCount} unvollständige Position(en) nicht enthalten.</p>
          ) : null}
          <p className="pt-1 text-xs text-slate-400">berechnet mit computeInvoice() aus @jasy/e-invoice</p>
        </dl>
      </div>
    </Card>
  )
}
