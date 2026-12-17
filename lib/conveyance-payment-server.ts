import prisma from '@/lib/prisma'
import {
  CONVEYANCE_PAYMENT_ACCOUNTS_ACTION,
  CONVEYANCE_PAYMENT_ACCOUNTS_KEY,
  coercePaymentAccountsConfig,
} from '@/lib/conveyance-payment'

export async function getSavedPaymentAccountsConfig() {
  const latest = await prisma.conveyanceAuditLog.findFirst({
    where: {
      requestId: CONVEYANCE_PAYMENT_ACCOUNTS_KEY,
      action: CONVEYANCE_PAYMENT_ACCOUNTS_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { afterData: true },
  })
  return coercePaymentAccountsConfig(latest?.afterData)
}
