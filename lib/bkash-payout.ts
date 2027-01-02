export type BkashPayoutMode = 'sandbox' | 'production'

export type BkashPayoutConfigStatus = {
  configured: boolean
  mode: BkashPayoutMode
}

export type BkashPayoutResult =
  | {
      ok: true
      trxID: string
      paymentID: string | null
      transactionStatus: string
      completedTime: string | null
      mode: BkashPayoutMode
    }
  | {
      ok: false
      error: string
      statusCode?: string
    }

function getBkashConfig() {
  const mode: BkashPayoutMode =
    process.env.BKASH_PAYOUT_MODE?.trim().toLowerCase() === 'production'
      ? 'production'
      : 'sandbox'

  const baseUrl = (
    process.env.BKASH_PAYOUT_BASE_URL?.trim() ||
    (mode === 'production'
      ? 'https://tokenized.pay.bka.sh/v1.2.0-beta'
      : 'https://tokenized.sandbox.bka.sh/v1.2.0-beta')
  ).replace(/\/+$/, '')

  const payoutPath = (
    process.env.BKASH_PAYOUT_PATH?.trim() || '/payout/b2c'
  ).replace(/^\/?/, '/')

  const appKey = process.env.BKASH_PAYOUT_APP_KEY?.trim() || ''
  const appSecret = process.env.BKASH_PAYOUT_APP_SECRET?.trim() || ''
  const username = process.env.BKASH_PAYOUT_USERNAME?.trim() || ''
  const password = process.env.BKASH_PAYOUT_PASSWORD?.trim() || ''

  return {
    mode,
    baseUrl,
    payoutPath,
    appKey,
    appSecret,
    username,
    password,
    configured: Boolean(appKey && appSecret && username && password),
  }
}

export function getBkashPayoutStatus(): BkashPayoutConfigStatus {
  const cfg = getBkashConfig()
  return {
    configured: cfg.configured,
    mode: cfg.mode,
  }
}

export function normalizeBangladeshMobile(raw: string): string | null {
  const digits = raw.replace(/\D+/g, '')
  if (/^8801[3-9]\d{8}$/.test(digits)) {
    return digits.slice(2)
  }
  if (/^01[3-9]\d{8}$/.test(digits)) {
    return digits
  }
  return null
}

async function grantBkashToken(): Promise<
  { ok: true; idToken: string } | { ok: false; error: string }
> {
  const cfg = getBkashConfig()
  if (!cfg.configured) {
    return {
      ok: false,
      error:
        'bKash B2C Payout credentials are not configured. Set BKASH_PAYOUT_APP_KEY, BKASH_PAYOUT_APP_SECRET, BKASH_PAYOUT_USERNAME, and BKASH_PAYOUT_PASSWORD in environment variables.',
    }
  }

  try {
    const res = await fetch(`${cfg.baseUrl}/tokenized/checkout/token/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username: cfg.username,
        password: cfg.password,
      },
      body: JSON.stringify({
        app_key: cfg.appKey,
        app_secret: cfg.appSecret,
      }),
      cache: 'no-store',
    })

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
    const idToken = typeof data?.id_token === 'string' ? data.id_token : ''
    if (!res.ok || !idToken) {
      const msg =
        (typeof data?.statusMessage === 'string' && data.statusMessage) ||
        (typeof data?.msg === 'string' && data.msg) ||
        `bKash token grant failed (HTTP ${res.status}).`
      return { ok: false, error: msg }
    }

    return { ok: true, idToken }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Could not connect to bKash token endpoint: ${error.message}`
          : 'Could not connect to bKash token endpoint.',
    }
  }
}

export async function executeBkashB2CPayout(input: {
  amount: number
  receiverMobileNumber: string
  merchantInvoiceNumber: string
}): Promise<BkashPayoutResult> {
  const cfg = getBkashConfig()
  if (!cfg.configured) {
    return {
      ok: false,
      error:
        'bKash B2C Payout credentials are not configured on the server yet. Add BKASH_PAYOUT_* environment variables or use Record Manual Payment.',
    }
  }

  const msisdn = normalizeBangladeshMobile(input.receiverMobileNumber)
  if (!msisdn) {
    return {
      ok: false,
      error: `Invalid bKash receiver number "${input.receiverMobileNumber}". Expected 11-digit Bangladeshi mobile number (e.g., 017XXXXXXXX).`,
    }
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Payout amount must be greater than 0.' }
  }

  const tokenRes = await grantBkashToken()
  if (!tokenRes.ok) {
    return { ok: false, error: tokenRes.error }
  }

  try {
    const res = await fetch(`${cfg.baseUrl}${cfg.payoutPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: tokenRes.idToken,
        'X-APP-Key': cfg.appKey,
      },
      body: JSON.stringify({
        amount: input.amount.toFixed(2),
        currency: 'BDT',
        merchantInvoiceNumber: input.merchantInvoiceNumber,
        receiverMSISDN: msisdn,
      }),
      cache: 'no-store',
    })

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
    const statusCode = typeof data?.statusCode === 'string' ? data.statusCode : undefined
    const statusMessage =
      (typeof data?.statusMessage === 'string' && data.statusMessage) ||
      (typeof data?.errorMessage === 'string' && data.errorMessage) ||
      ''
    const trxID = typeof data?.trxID === 'string' ? data.trxID : ''
    const paymentID = typeof data?.paymentID === 'string' ? data.paymentID : null
    const transactionStatus =
      typeof data?.transactionStatus === 'string' ? data.transactionStatus : 'Completed'
    const completedTime =
      typeof data?.completedTime === 'string' ? data.completedTime : null

    if (!res.ok || (statusCode && statusCode !== '0000') || !trxID) {
      return {
        ok: false,
        statusCode,
        error:
          statusMessage ||
          `bKash B2C payout failed${statusCode ? ` (code ${statusCode})` : ` (HTTP ${res.status})`}.`,
      }
    }

    return {
      ok: true,
      trxID,
      paymentID,
      transactionStatus,
      completedTime,
      mode: cfg.mode,
    }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `bKash B2C payout request failed: ${error.message}`
          : 'bKash B2C payout request failed.',
    }
  }
}
