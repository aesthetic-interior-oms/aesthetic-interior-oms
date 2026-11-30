import prisma from '@/lib/prisma'
import { NotificationType } from '@/generated/prisma/client'
import { sendPushToUser } from '@/lib/fcm-service'

/**
 * Create in-app DB notifications AND send FCM push notifications in parallel.
 * Never throws so callers' main workflow cannot fail due to notification delivery.
 */
export async function notifyUsersWithPush(params: {
  userIds: string[]
  title: string
  message: string
  leadId?: string | null
  type?: NotificationType
  pushData?: Record<string, string>
}) {
  try {
    const recipientIds = Array.from(new Set(params.userIds.filter(Boolean)))
    if (recipientIds.length === 0) return

    const notifType = params.type ?? NotificationType.LEAD_ASSIGNED_TO_YOU

    await prisma.notification.createMany({
      data: recipientIds.map((userId) => ({
        userId,
        ...(params.leadId ? { leadId: params.leadId } : {}),
        type: notifType,
        title: params.title,
        message: params.message,
        scheduledFor: new Date(),
      })),
    })

    await Promise.allSettled(
      recipientIds.map((userId) =>
        sendPushToUser(userId, params.title, params.message, {
          type: String(notifType),
          ...(params.leadId ? { leadId: params.leadId } : {}),
          ...(params.pushData ?? {}),
        }),
      ),
    )
  } catch (err) {
    console.error('[notifyUsersWithPush] Failed:', err)
  }
}

export async function notifyPOLeadVerifiers(params: {
  leadId: string
  poNo: string
  totalAmount: number
  createdById: string
}) {
  try {
    const [lead, creator, verifiers] = await Promise.all([
      prisma.lead.findUnique({
        where: { id: params.leadId },
        select: { name: true },
      }),
      prisma.user.findUnique({
        where: { id: params.createdById },
        select: { fullName: true },
      }),
      prisma.user.findMany({
        where: {
          isActive: true,
          OR: [
            {
              userRoles: {
                some: {
                  role: {
                    name: {
                      in: [
                        'PROCUREMENT_TEAM_LEADER',
                        'PROCUREMENT_LEADER',
                        'Procurement Team Leader',
                        'PROJECT_COORDINATOR',
                        'PROJECT_CORDINATOR',
                        'ADMIN',
                      ],
                    },
                  },
                },
              },
            },
            {
              userDepartments: {
                some: {
                  department: {
                    name: {
                      in: ['PROJECT_COORDINATOR', 'PROJECT_CORDINATOR', 'ADMIN'],
                    },
                  },
                },
              },
            },
          ],
        },
        select: { id: true },
      }),
    ])

    const recipientIds = Array.from(new Set(verifiers.map((v) => v.id))).filter(
      (id) => id !== params.createdById,
    )
    if (recipientIds.length === 0) return

    await notifyUsersWithPush({
      userIds: recipientIds,
      leadId: params.leadId,
      title: 'Purchase Order Verification Required',
      message: `${creator?.fullName || 'Procurement'} created ${params.poNo} for ${lead?.name || 'project'} (৳${params.totalAmount.toLocaleString('en-BD')}). Please verify before forwarding to Accounts.`,
      pushData: { poNo: params.poNo },
    })
  } catch (err) {
    console.error('[notifyPOLeadVerifiers] Failed:', err)
  }
}
