import { useEffect, useState } from 'react'
import { InvoiceEditor } from './components/InvoiceEditor'
import { NotePanel } from './components/NotePanel'
import { ResultPanel } from './components/ResultPanel'
import { SellerProfileDialog } from './components/SellerProfileDialog'
import { buttonClass } from './components/styles'
import { applyJob, initialForm, type InvoiceForm } from './lib/invoiceForm'
import { preloadJasyAssets } from './lib/jasyAssets'
import type { SellerProfile } from './lib/schemas'
import { loadSellerProfile, profileToForm, saveSellerProfile } from './lib/sellerStorage'

export default function App() {
  const [seller, setSeller] = useState<SellerProfile | null>(() => loadSellerProfile())
  const [profileOpen, setProfileOpen] = useState(false)
  const [note, setNote] = useState('')
  const [form, setForm] = useState<InvoiceForm>(() => initialForm())

  useEffect(() => {
    // Warm the font cache in the background so the first "erzeugen" is quick; errors surface on use.
    const id = setTimeout(() => preloadJasyAssets().catch(() => undefined), 1500)
    return () => clearTimeout(id)
  }, [])

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              <span className="text-amber-600">⚒</span> Handwerker E-Rechnung
            </h1>
            <p className="text-sm text-slate-500">Von der Baustellen-Notiz zur ZUGFeRD- oder XRechnung – komplett im Browser.</p>
          </div>
          <button type="button" className={buttonClass.secondary} onClick={() => setProfileOpen(true)}>
            {seller ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> {seller.companyName}
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden /> Firmenprofil anlegen
              </>
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        {!seller ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <span>Noch kein Firmenprofil gespeichert. Für einen schnellen Test einfach die Demo-Daten laden.</span>
            <button type="button" className={buttonClass.primary} onClick={() => setProfileOpen(true)}>
              Firmenprofil öffnen
            </button>
          </div>
        ) : null}

        <NotePanel note={note} onNoteChange={setNote} onExtracted={(job) => setForm((f) => applyJob(f, job))} />
        <InvoiceEditor form={form} onChange={setForm} />
        <ResultPanel seller={seller} form={form} onEditProfile={() => setProfileOpen(true)} />
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-slate-400">
        Prototyp · E-Rechnungen erzeugt mit @jasy/e-invoice (EN 16931 / XRechnung 3.0) · keine Steuerberatung.
      </footer>

      {profileOpen ? (
        <SellerProfileDialog
          initial={seller ? profileToForm(seller) : null}
          onClose={() => setProfileOpen(false)}
          onSave={(profile) => {
            saveSellerProfile(profile)
            setSeller(profile)
            setProfileOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}
