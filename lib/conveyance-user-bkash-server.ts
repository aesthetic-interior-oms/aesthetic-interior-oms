import prisma from '@/lib/prisma'

export const CONVEYANCE_USER_BKASH_ACTION = 'USER_BKASH_CONFIG'
export const userBkashKey = (userId: string) => `CONVEYANCE_USER_BKASH:${userId}`

export async function getUserSavedBkashNumber(userId: string): Promise<string | null> {
  const latest = await prisma.conveyanceAuditLog.findFirst({
    where: {
      requestId: userBkashKey(userId),
      action: CONVEYANCE_USER_BKASH_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { afterData: true },
  })
  const num =
    latest?.afterData &&
    typeof latest.afterData === 'object' &&
    'bkashNumber' in latest.afterData &&
    typeof (latest.afterData as { bkashNumber?: unknown }).bkashNumber === 'string'
      ? (latest.afterData as { bkashNumber: string }).bkashNumber.trim()
      : ''
  return num || null
}

export async function getSavedBkashNumbersForUsers(
  userIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  const uniqueIds = [...new Set(userIds.filter(Boolean))]
  if (uniqueIds.length === 0) return map

  const keys = uniqueIds.map(userBkashKey)
  const logs = await prisma.conveyanceAuditLog.findMany({
    where: {
      requestId: { in: keys },
      action: CONVEYANCE_USER_BKASH_ACTION,
    },
    orderBy: { createdAt: 'desc' },
    select: { requestId: true, afterData: true },
  })

  for (const log of logs) {
    const userId = log.requestId.replace(/^CONVEYANCE_USER_BKASH:/, '')
    if (map.has(userId)) continue
    const num =
      log.afterData &&
      typeof log.afterData === 'object' &&
      'bkashNumber' in log.afterData &&
      typeof (log.afterData as { bkashNumber?: unknown }).bkashNumber === 'string'
        ? (log.afterData as { bkashNumber: string }).bkashNumber.trim()
        : ''
    if (num) map.set(userId, num)
  }

  return map
}
