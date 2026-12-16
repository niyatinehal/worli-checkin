import type { Nationality, Side } from '../guest/session'

export const idTypes: Record<Nationality, [string, string][]> = {
  indian: [['masked_aadhaar', 'Masked Aadhaar'], ['passport', 'Passport'], ['driving_licence', 'Driving licence'], ['voter_id', 'Voter ID']],
  foreign: [['passport_visa', 'Passport and visa'], ['oci_passport', 'OCI card and passport']],
}

export function sideLabel(side: Side, docType: string): string {
  if (side === 'visa_page') return docType === 'oci_passport' ? 'OCI card' : 'Visa page'
  return { front: 'Front', back: 'Back', passport_page: 'Passport page' }[side]
}

export const docTypeLabel = (docType: string | null) =>
  [...idTypes.indian, ...idTypes.foreign].find(([value]) => value === docType)?.[1] ?? 'ID type not chosen'
