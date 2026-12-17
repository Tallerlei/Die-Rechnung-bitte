import { useState, type FormEvent } from 'react'
import { DEMO_SELLER, EMPTY_SELLER } from '../lib/demo'
import { sellerProfileSchema, type SellerProfile, type SellerProfileForm } from '../lib/schemas'
import { buttonClass } from './styles'
import { Field } from './ui'

interface Props {
  initial: SellerProfileForm | null
  onSave: (profile: SellerProfile) => void
  onClose: () => void
}

type FieldErrors = Partial<Record<keyof SellerProfileForm, string>>

export function SellerProfileDialog({ initial, onSave, onClose }: Props) {
  const [form, setForm] = useState<SellerProfileForm>(initial ?? EMPTY_SELLER)
  const [errors, setErrors] = useState<FieldErrors>({})

  const field = (key: keyof SellerProfileForm, label: string, extra: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field
      label={label}
      value={form[key]}
      error={errors[key]}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      {...extra}
    />
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = sellerProfileSchema.safeParse(form)
    if (!parsed.success) {
      const next: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof SellerProfileForm
        next[key] ??= issue.message
      }
      setErrors(next)
      return
    }
    onSave(parsed.data)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seller-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <form onSubmit={submit} noValidate className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="seller-title" className="text-lg font-semibold text-slate-900">
              Firmenprofil (Rechnungssteller)
            </h2>
            <p className="text-sm text-slate-500">Wird nur lokal in diesem Browser gespeichert (localStorage).</p>
          </div>
          <button
            type="button"
            className={buttonClass.secondary}
            onClick={() => {
              setForm(DEMO_SELLER)
              setErrors({})
            }}
          >
            Demo-Daten laden
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {field('companyName', 'Firmenname', { className: 'sm:col-span-2', autoFocus: true })}
          {field('contactName', 'Ansprechpartner')}
          {field('phone', 'Telefon', { type: 'tel' })}
          {field('email', 'E-Mail (Rechnungsversand)', { type: 'email', className: 'sm:col-span-2' })}
          {field('street', 'Straße & Hausnummer', { className: 'sm:col-span-2' })}
          {field('postalCode', 'PLZ', { inputMode: 'numeric' })}
          {field('city', 'Ort')}
          {field('country', 'Land', { disabled: true, hint: 'Der Prototyp unterstützt deutsche Betriebe.' })}
          {field('paymentTermsDays', 'Zahlungsziel (Tage)', { type: 'number', min: 0, max: 120 })}
          {field('vatId', 'USt-IdNr.', { placeholder: 'DE123456789' })}
          {field('taxNumber', 'Steuernummer', { placeholder: 'optional, falls keine USt-IdNr.' })}
          {field('iban', 'IBAN')}
          {field('bic', 'BIC', { placeholder: 'optional' })}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className={buttonClass.secondary} onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className={buttonClass.primary}>
            Speichern
          </button>
        </div>
      </form>
    </div>
  )
}
