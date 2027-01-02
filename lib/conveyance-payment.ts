export const CONVEYANCE_PAYMENT_ACCOUNTS_KEY = 'CONVEYANCE_PAYMENT_ACCOUNTS'
export const CONVEYANCE_PAYMENT_ACCOUNTS_ACTION = 'PAYMENT_ACCOUNTS_CONFIG'

export type MobileBankingProvider = 'bKash' | 'Nagad' | 'Rocket'

export type SavedMobileBankingAccount = {
  id: string
  provider: MobileBankingProvider
  mobileNumber: string
  accountName: string
}

export type SavedBankAccount = {
  id: string
  bankName: string
  accountName: string
  accountNumber: string
}

export type ConveyancePaymentAccountsConfig = {
  mobileBanking: SavedMobileBankingAccount[]
  bankAccounts: SavedBankAccount[]
}

export type ConveyancePaymentMethod = 'CASH' | 'MOBILE_BANKING' | 'BANK'

export type ConveyancePaymentDetails = {
  method: ConveyancePaymentMethod
  ourAccountId?: string
  mobileProvider?: MobileBankingProvider
  ourMobileNumber?: string
  ourAccountName?: string
  receiverMobileNumber?: string
  bkashDirectPayout?: boolean
  bkashTrxId?: string | null
  bkashPaymentId?: string | null
  bkashTransactionStatus?: string | null
  bkashPayoutMode?: 'sandbox' | 'production' | null
  ourBankName?: string
  ourBankAccountName?: string
  ourBankAccountNumber?: string
  receiverBankName?: string
  receiverAccountName?: string
  receiverAccountNumber?: string
}

export const EMPTY_PAYMENT_ACCOUNTS_CONFIG: ConveyancePaymentAccountsConfig = {
  mobileBanking: [],
  bankAccounts: [],
}

const VALID_PROVIDERS = new Set<MobileBankingProvider>(['bKash', 'Nagad', 'Rocket'])

export function parsePaymentAccountsConfig(raw: unknown): ConveyancePaymentAccountsConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  const rawMobile = Array.isArray(obj.mobileBanking) ? obj.mobileBanking : []
  const rawBank = Array.isArray(obj.bankAccounts) ? obj.bankAccounts : []

  const mobileBanking: SavedMobileBankingAccount[] = []
  for (const item of rawMobile) {
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const provider = typeof row.provider === 'string' ? row.provider.trim() as MobileBankingProvider : ('' as MobileBankingProvider)
    const mobileNumber = typeof row.mobileNumber === 'string' ? row.mobileNumber.trim() : ''
    const accountName = typeof row.accountName === 'string' ? row.accountName.trim() : ''
    if (!id || !VALID_PROVIDERS.has(provider) || !mobileNumber || mobileNumber.length > 30 || !accountName || accountName.length > 100) {
      return null
    }
    mobileBanking.push({ id, provider, mobileNumber, accountName })
  }

  const bankAccounts: SavedBankAccount[] = []
  for (const item of rawBank) {
    if (!item || typeof item !== 'object') return null
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const bankName = typeof row.bankName === 'string' ? row.bankName.trim() : ''
    const accountName = typeof row.accountName === 'string' ? row.accountName.trim() : ''
    const accountNumber = typeof row.accountNumber === 'string' ? row.accountNumber.trim() : ''
    if (
      !id ||
      !bankName || bankName.length > 120 ||
      !accountName || accountName.length > 120 ||
      !accountNumber || accountNumber.length > 60
    ) {
      return null
    }
    bankAccounts.push({ id, bankName, accountName, accountNumber })
  }

  return { mobileBanking, bankAccounts }
}

export function coercePaymentAccountsConfig(raw: unknown): ConveyancePaymentAccountsConfig {
  return parsePaymentAccountsConfig(raw) ?? EMPTY_PAYMENT_ACCOUNTS_CONFIG
}

export function parseConveyancePaymentDetails(
  raw: unknown,
  config: ConveyancePaymentAccountsConfig,
): { ok: true; details: ConveyancePaymentDetails } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Please select a payment method.' }
  }
  const obj = raw as Record<string, unknown>
  const method = typeof obj.method === 'string' ? obj.method.trim() : ''

  if (method === 'CASH') {
    return { ok: true, details: { method: 'CASH' } }
  }

  if (method === 'MOBILE_BANKING') {
    const ourAccountId = typeof obj.ourAccountId === 'string' ? obj.ourAccountId.trim() : ''
    const receiverMobileNumber = typeof obj.receiverMobileNumber === 'string' ? obj.receiverMobileNumber.trim() : ''
    const ourAccount = config.mobileBanking.find((a) => a.id === ourAccountId)
    if (!ourAccount) {
      return { ok: false, error: 'Please select one of our saved Mobile Banking accounts (Settings -> Manage Our Accounts).' }
    }
    if (!receiverMobileNumber || receiverMobileNumber.length > 30) {
      return { ok: false, error: `Please enter the receiver's ${ourAccount.provider} mobile number.` }
    }
    return {
      ok: true,
      details: {
        method: 'MOBILE_BANKING',
        ourAccountId: ourAccount.id,
        mobileProvider: ourAccount.provider,
        ourMobileNumber: ourAccount.mobileNumber,
        ourAccountName: ourAccount.accountName,
        receiverMobileNumber,
      },
    }
  }

  if (method === 'BANK') {
    const ourAccountId = typeof obj.ourAccountId === 'string' ? obj.ourAccountId.trim() : ''
    const receiverBankName = typeof obj.receiverBankName === 'string' ? obj.receiverBankName.trim() : ''
    const receiverAccountName = typeof obj.receiverAccountName === 'string' ? obj.receiverAccountName.trim() : ''
    const receiverAccountNumber = typeof obj.receiverAccountNumber === 'string' ? obj.receiverAccountNumber.trim() : ''
    const ourAccount = config.bankAccounts.find((a) => a.id === ourAccountId)
    if (!ourAccount) {
      return { ok: false, error: 'Please select one of our saved Bank accounts (Settings -> Manage Our Accounts).' }
    }
    if (!receiverBankName || receiverBankName.length > 120) {
      return { ok: false, error: 'Please enter the receiver bank name.' }
    }
    if (!receiverAccountName || receiverAccountName.length > 120) {
      return { ok: false, error: 'Please enter the receiver account name.' }
    }
    if (!receiverAccountNumber || receiverAccountNumber.length > 60) {
      return { ok: false, error: 'Please enter the receiver account number.' }
    }
    return {
      ok: true,
      details: {
        method: 'BANK',
        ourAccountId: ourAccount.id,
        ourBankName: ourAccount.bankName,
        ourBankAccountName: ourAccount.accountName,
        ourBankAccountNumber: ourAccount.accountNumber,
        receiverBankName,
        receiverAccountName,
        receiverAccountNumber,
      },
    }
  }

  return { ok: false, error: 'Invalid payment method selected.' }
}

export function extractPaymentDetails(afterData: unknown): ConveyancePaymentDetails | null {
  if (!afterData || typeof afterData !== 'object') return null
  const raw = (afterData as Record<string, unknown>).paymentDetails
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (obj.method !== 'CASH' && obj.method !== 'MOBILE_BANKING' && obj.method !== 'BANK') return null
  return raw as ConveyancePaymentDetails
}

export function formatPaymentMethodLabel(details: ConveyancePaymentDetails | null | undefined): string {
  if (!details) return '—'
  if (details.method === 'CASH') return 'Cash'
  if (details.method === 'MOBILE_BANKING') {
    const trxSuffix = details.bkashTrxId ? ` · TrxID: ${details.bkashTrxId}` : ''
    return `${details.mobileProvider ?? 'Mobile Banking'} (${details.ourMobileNumber ?? ''})${trxSuffix}`
  }
  return `Bank: ${details.ourBankName ?? 'Bank'} (${details.ourBankAccountNumber ?? ''})`
}
