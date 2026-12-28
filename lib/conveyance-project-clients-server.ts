import prisma from '@/lib/prisma'
import {
  CONVEYANCE_PROJECT_CLIENTS_ACTION,
  CONVEYANCE_PROJECT_CLIENTS_KEY,
  coerceProjectClientsList,
} from '@/lib/conveyance-project-clients'

export async function getSavedProjectClientsList() {
  const latest = await prisma.conveyanceAuditLog.findFirst({
    where: {
      requestId: CONVEYANCE_PROJECT_CLIENTS_KEY,
      action: CONVEYANCE_PROJECT_CLIENTS_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { afterData: true },
  })
  return coerceProjectClientsList(latest?.afterData)
}
