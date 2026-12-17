import { useEffect, useState } from 'react'
import { FORMAT_INFO, generateEInvoice, hintFor, type GeneratedInvoice } from '../lib/einvoice'
import type { InvoiceForm } from '../lib/invoiceForm'
import { preloadJasyAssets } from '../lib/jasyAssets'
import { formatIssues, invoiceDraftSchema, type SellerProfile } from '../lib/schemas'
import { buttonClass } from './styles'
import { Card, ErrorList } from './ui'

const FIELD_LABELS: Record<string, string> = {
  number: 'Rechnungsnummer',
  issueDate: 'Rechnungsdatum',
  serviceDate: 'Leistungsdatum',
  'buyer.name': 'Kundenname',
  'buyer.email': 'Kunden-E-Mail',
  'buyer.country': 'Kundenland',
  lineItems: 'Positionen',
}

/** Revokes the object URL when it is replaced or the component unmounts. */
function useRevokeOnChange(url: string | undefined) {
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])
}

function download(data: BlobPart, type: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.hidden = true
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface Props {
  seller: SellerProfile | null
  form: InvoiceForm
  onEditProfile: () => void
}

export function ResultPanel({ seller, form, onEditProfile }: Props) {
  const [status, setStatus] = useState<'idle' | 'loading-assets' | 'rendering'>('idle')
  const [inputErrors, setInputErrors] = useState<string[]>([])
  const [problems, setProblems] = useState<string[]>([])
  const [result, setResult] = useState<{ value: GeneratedInvoice; snapshot: string; pdfUrl: string } | null>(null)
  const pdfUrl = result?.pdfUrl
  useRevokeOnChange(pdfUrl)

  const snapshot = JSON.stringify({ seller, form })
  const stale = result !== null && result.snapshot !== snapshot

  const generate = async () => {
    setInputErrors([])
    setProblems([])
    if (!seller) {
      setInputErrors(['Firmenprofil fehlt: bitte zuerst eigene Firmendaten speichern.'])
      return
    }
    const draft = invoiceDraftSchema.safeParse(form)
    if (!draft.success) {
      setInputErrors(formatIssues(draft.error, FIELD_LABELS))
      return
    }
    try {
      setStatus('loading-assets')
      await preloadJasyAssets()
      setStatus('rendering')
      const outcome = await generateEInvoice(seller, draft.data)
      if (outcome.ok) {
        const blob = new Blob([outcome.value.pdf.slice()], { type: 'application/pdf' })
        setResult({ value: outcome.value, snapshot, pdfUrl: URL.createObjectURL(blob) })
      } else {
        setResult(null)
        setProblems(outcome.problems)
      }
    } catch (error) {
      setResult(null)
      setProblems([error instanceof Error ? error.message : String(error)])
    } finally {
      setStatus('idle')
    }
  }

  const busy = status !== 'idle'
  const value = result?.value

  return (
    <Card step={3} title="E-Rechnung erzeugen">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass.primary} onClick={generate} disabled={busy}>
          {status === 'loading-assets'
            ? 'Lade Schriften …'
            : status === 'rendering'
              ? 'Erzeuge PDF/A-3 …'
              : `${FORMAT_INFO[form.format].label} erzeugen`}
        </button>
        {!seller ? (
          <button type="button" className={buttonClass.secondary} onClick={onEditProfile}>
            Firmenprofil anlegen
          </button>
        ) : null}
        <span className="text-xs text-slate-500">Alles passiert lokal im Browser – es wird nichts hochgeladen.</span>
      </div>

      <div className="mt-4 space-y-3">
        <ErrorList title="Bitte Eingaben korrigieren:" items={inputErrors} />
        <ErrorList title="@jasy/e-invoice meldet Probleme – die Rechnung wurde nicht erzeugt:" items={problems} hint={hintFor} />
      </div>

      {value ? (
        <div className="mt-4 space-y-3">
          {stale ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
              Eingaben wurden seit der Erzeugung geändert – bitte neu erzeugen.
            </p>
          ) : null}
          {value.droppedCharacters.length ? (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
              Nicht darstellbare Zeichen wurden aus dem PDF entfernt: {value.droppedCharacters.join(' ')}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={buttonClass.primary}
              onClick={() => download(value.pdf.slice(), 'application/pdf', value.pdfFileName)}
            >
              ⬇ {value.format === 'xrechnung' ? 'PDF (mit XRechnung-XML)' : 'ZUGFeRD-PDF'} ({value.pdfFileName})
            </button>
            <button
              type="button"
              className={buttonClass.secondary}
              onClick={() => download(value.xml, 'application/xml', value.xmlFileName)}
            >
              ⬇ XML ({value.xmlFileName})
            </button>
          </div>
          {value.format === 'xrechnung' ? (
            <p className="text-xs text-slate-500">
              Für öffentliche Auftraggeber ist die XML-Datei die eigentliche Rechnung (Upload z. B. über ZRE/OZG-RE).
            </p>
          ) : null}
          {pdfUrl ? (
            <iframe title="PDF-Vorschau" src={pdfUrl} className="h-[80vh] w-full rounded-lg border border-slate-200" />
          ) : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-slate-700">XML anzeigen</summary>
            <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">{value.xml}</pre>
          </details>
        </div>
      ) : null}
    </Card>
  )
}
