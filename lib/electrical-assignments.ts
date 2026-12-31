import prisma from '@/lib/prisma'
import { sendPushToUser } from '@/lib/fcm-service'
import { NotificationType } from '@/generated/prisma/client'

export function canManageElectricians(
  actorDepartmentsRaw: unknown[],
  actorRoles: string[],
): boolean {
  const actorDepartments = new Set(
    (actorDepartmentsRaw ?? []).map((d) =>
      typeof d === 'string' ? d.trim().toUpperCase().replace(/\s+/g, '_') : '',
    ),
  )
  const isAdmin =
    actorDepartments.has('ADMIN') ||
    actorRoles.some((r) => r.toUpperCase() === 'ADMIN')
  const isPc =
    actorDepartments.has('PROJECT_COORDINATOR') ||
    actorDepartments.has('PROJECT_CORDINATOR') ||
    actorRoles.some((r) => r.toUpperCase().includes('PROJECT_COORDINATOR'))
  const isElectricEngineer =
    actorDepartments.has('ELECTRIC_ENGINEER') ||
    actorDepartments.has('ELECTRICAL_ENGINEER') ||
    actorRoles.some((r) => r.toUpperCase().includes('ELECTRIC_ENGINEER'))

  return isAdmin || isPc || isElectricEngineer
}

export async function notifyElectricianAssignment(params: {
  userId: string
  leadId: string
  projectName: string
  role: 'LEAD' | 'SUPPORT'
  presentAt?: Date
  assignedByName?: string | null
}) {
  const { userId, leadId, projectName, role, presentAt, assignedByName } = params
  const roleLabel = role === 'LEAD' ? 'Lead Electrician' : 'Support Electrician'
  const title =
    role === 'LEAD'
      ? 'Assigned as Lead Electrician'
      : 'Assigned as Support Electrician'

  const dateText = presentAt
    ? ` for ${presentAt.toLocaleString('en-BD', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })}`
    : ''
  const byText = assignedByName ? ` by ${assignedByName}` : ''
  const message = `You have been assigned as ${roleLabel} for "${projectName}"${dateText}${byText}. Please open the app to accept.`

  try {
    await prisma.notification.create({
      data: {
        userId,
        leadId,
        type: NotificationType.ELECTRICAL_ASSIGNMENT,
        title,
        message,
      },
    })
  } catch (err) {
    console.error('[notifyElectricianAssignment][notification]', err)
  }

  await sendPushToUser(userId, title, message, {
    type: 'ELECTRICAL_ASSIGNMENT',
    leadId,
    role,
  })
}
