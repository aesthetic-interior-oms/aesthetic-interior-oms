export type PaymentMethodType = 'CHEQUE' | 'BANK_TRANSFER' | 'MOBILE_BANKING' | 'CASH'

export const PAYMENT_METHOD_OPTIONS: { value: PaymentMethodType; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'MOBILE_BANKING', label: 'Mobile Banking' },
  { value: 'CHEQUE', label: 'Cheque' },
]

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  MOBILE_BANKING: 'Mobile Banking',
  CHEQUE: 'Cheque',
}

export interface PaymentDetailsInput {
  paymentMethod?: string | null
  bankName?: string | null
  chequeNo?: string | null
  chequeDate?: string | Date | null
  referenceNo?: string | null
}

/**
 * Normalizes and validates payment details for a given payment method.
 * Returns either an error message or sanitized fields ready for persistence.
 */
export function validateAndNormalizePaymentDetails(
  input: PaymentDetailsInput
): { error: string } | {
  paymentMethod: PaymentMethodType | null
  bankName: string | null
  chequeNo: string | null
  chequeDate: Date | null
  referenceNo: string | null
} {
  const rawMethod = input.paymentMethod?.trim().toUpperCase()
  if (!rawMethod) {
    return {
      paymentMethod: null,
      bankName: input.bankName?.trim() || null,
      chequeNo: input.chequeNo?.trim() || null,
      chequeDate: input.chequeDate ? new Date(input.chequeDate) : null,
      referenceNo: input.referenceNo?.trim() || null,
    }
  }

  if (!['CHEQUE', 'BANK_TRANSFER', 'MOBILE_BANKING', 'CASH'].includes(rawMethod)) {
    return { error: `Invalid payment method: ${input.paymentMethod}` }
  }

  const method = rawMethod as PaymentMethodType
  const bankName = input.bankName?.trim() || null
  const chequeNo = input.chequeNo?.trim() || null
  const referenceNo = input.referenceNo?.trim() || null
  const parsedChequeDate = input.chequeDate ? new Date(input.chequeDate) : null

  if (parsedChequeDate && Number.isNaN(parsedChequeDate.getTime())) {
    return { error: 'Invalid cheque date' }
  }

  if (method === 'CHEQUE') {
    if (!chequeNo) return { error: 'Cheque No. is required for Cheque payments' }
    if (!bankName) return { error: 'Bank Name is required for Cheque payments' }
    if (!parsedChequeDate) return { error: 'Cheque Date is required for Cheque payments' }
    return {
      paymentMethod: method,
      bankName,
      chequeNo,
      chequeDate: parsedChequeDate,
      referenceNo: referenceNo || chequeNo,
    }
  }

  if (method === 'BANK_TRANSFER') {
    if (!bankName) return { error: 'Bank Name is required for Bank Transfer payments' }
    if (!referenceNo) return { error: 'Ref / Tx ID is required for Bank Transfer payments' }
    return {
      paymentMethod: method,
      bankName,
      chequeNo: null,
      chequeDate: null,
      referenceNo,
    }
  }

  if (method === 'MOBILE_BANKING') {
    if (!referenceNo) return { error: 'Ref / Tx ID is required for Mobile Banking payments' }
    return {
      paymentMethod: method,
      bankName,
      chequeNo: null,
      chequeDate: null,
      referenceNo,
    }
  }

  // CASH
  return {
    paymentMethod: 'CASH',
    bankName: null,
    chequeNo: null,
    chequeDate: null,
    referenceNo,
  }
}

export function formatPaymentMethodLabel(method?: string | null): string {
  if (!method) return '—'
  const upper = method.toUpperCase()
  return PAYMENT_METHOD_LABELS[upper] || method.replace(/_/g, ' ')
}
