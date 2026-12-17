import type { SellerProfileForm } from './schemas'

export const DEMO_SELLER: SellerProfileForm = {
  companyName: 'Meisterbetrieb Holzmann Sanitär & Heizung GmbH',
  contactName: 'Thomas Holzmann',
  street: 'Werkstattweg 12',
  postalCode: '79098',
  city: 'Freiburg im Breisgau',
  country: 'DE',
  email: 'rechnung@holzmann-shk.de',
  phone: '+49 761 1234567',
  vatId: 'DE123456789',
  taxNumber: '',
  iban: 'DE02120300000000202051',
  bic: 'BYLADEM1001',
  paymentTermsDays: '14',
}

export const EMPTY_SELLER: SellerProfileForm = {
  companyName: '',
  contactName: '',
  street: '',
  postalCode: '',
  city: '',
  country: 'DE',
  email: '',
  phone: '',
  vatId: '',
  taxNumber: '',
  iban: '',
  bic: '',
  paymentTermsDays: '14',
}

export const SAMPLE_NOTE = `Baustelle Fam. Schneider, Kirchstr. 5, 79100 Freiburg – schneider.familie@example.de
Mo 14.12.: Bad, Waschtisch getauscht + Eckventile neu.
2 Mann je 3,5 Std (Gesellenstunde 58 €)
Material: 1x Waschtisch Keramik 60cm 189,90; 2 Eckventile à 14,50; Silikon 1 Kartusche 8,90
Anfahrt pauschal 35 €
Entsorgung Altwaschtisch pauschal 25`
