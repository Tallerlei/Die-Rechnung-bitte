import { sellerProfileSchema, type SellerProfile, type SellerProfileForm } from './schemas'

const KEY = 'handwerker-e-rechnung.seller-profile.v1'

export function loadSellerProfile(storage: Pick<Storage, 'getItem'> = localStorage): SellerProfile | null {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    const parsed = sellerProfileSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function saveSellerProfile(profile: SellerProfile, storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(KEY, JSON.stringify(profile))
}

export function profileToForm(profile: SellerProfile): SellerProfileForm {
  return { ...profile, paymentTermsDays: String(profile.paymentTermsDays) }
}
