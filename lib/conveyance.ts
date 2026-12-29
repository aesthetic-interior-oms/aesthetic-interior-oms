import { auth } from '@clerk/nextjs/server'
import { headers } from 'next/headers'
import prisma from '@/lib/prisma'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { hasBoqLeaderRole } from '@/lib/boq-roles'
import { hasProcurementLeaderRole } from '@/lib/procurement-roles'
import { hasVisitTeamLeadershipRole } from '@/lib/visit-team-roles'
import { verifyMobileToken } from '@/lib/mobile-auth'
import { type ConveyanceCompanionInput } from '@/lib/conveyance-bills'

export async function getConveyanceActor(request?: Request) {
  // 1. Check for Mobile App JWT Bearer Token
  let token: string | null = null
  if (request) {
    const authHeader = request.headers.get('authorization') || request.headers.get('Authorization')
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      token = authHeader.trim().split(' ')[1]
    }
  } else {
    try {
      const headerList = await headers()
      const authHeader = headerList.get('authorization') || headerList.get('Authorization')
      if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
        token = authHeader.trim().split(' ')[1]
      }
    } catch {}
  }

  if (token) {
    const payload = verifyMobileToken(token)
    if (payload?.userId) {
      return prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          id: true,
          fullName: true,
          userDepartments: { select: { department: { select: { name: true } } } },
          userRoles: { select: { role: { select: { name: true } } } },
        },
      })
    }
  }

  // 2. Fallback to Clerk Web session cookie
  try {
    const { userId: clerkUserId } = await auth()
    if (!clerkUserId) return null
    return prisma.user.findUnique({
      where: { clerkUserId },
      select: {
        id: true,
        fullName: true,
        userDepartments: { select: { department: { select: { name: true } } } },
        userRoles: { select: { role: { select: { name: true } } } },
      },
    })
  } catch {
    return null
  }
}

export function isConveyanceAccounts(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const departments = actor.userDepartments
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  const roles = (actor.userRoles ?? []).map((row) => row.role.name.trim().toUpperCase().replace(/\s+/g, '_'))
  return (
    departments.includes('ACCOUNTS') ||
    departments.includes('ADMIN') ||
    departments.includes('FINANCE') ||
    roles.includes('ADMIN')
  )
}

export function isProjectCoordinator(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const departments = actor.userDepartments
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  const roles = (actor.userRoles ?? []).map((row) => row.role.name.trim().toUpperCase().replace(/\s+/g, '_'))
  return (
    departments.includes('PROJECT_CORDINATOR') ||
    departments.includes('PROJECT_COORDINATOR') ||
    roles.includes('PROJECT_COORDINATOR') ||
    roles.includes('PROJECT_CORDINATOR')
  )
}

export function isBoqTeamLeader(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const roles = (actor.userRoles ?? []).map((row) => row.role.name)
  const departments = (actor.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  return hasBoqLeaderRole(roles, departments)
}

export function isRequisitionLeader(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const roles = (actor.userRoles ?? []).map((row) => row.role.name)
  const departments = (actor.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  return hasProcurementLeaderRole(roles, departments)
}

export function isVisitTeamLeader(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const roles = (actor.userRoles ?? []).map((row) => row.role.name)
  return hasVisitTeamLeadershipRole(roles)
}

export function canVerifyConveyance(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  return (
    isConveyanceAccounts(actor) ||
    isProjectCoordinator(actor) ||
    isBoqTeamLeader(actor) ||
    isRequisitionLeader(actor) ||
    isVisitTeamLeader(actor)
  )
}

export function isProjectCoordinatorRequester(requester: {
  userDepartments?: Array<{ department: { name: string } }>
  userRoles?: Array<{ role: { name: string } }>
} | null | undefined): boolean {
  if (!requester) return false
  const departments = (requester.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  const normRoles = (requester.userRoles ?? [])
    .map((row) => row.role.name.trim().toUpperCase().replace(/[\s-]+/g, '_'))

  return (
    departments.includes('PROJECT_CORDINATOR') ||
    departments.includes('PROJECT_COORDINATOR') ||
    normRoles.some((r) => r.includes('PROJECT_COORDINATOR') || r.includes('PROJECT_CORDINATOR'))
  )
}

export function isProtectedConveyanceRequester(requester: {
  userDepartments?: Array<{ department: { name: string } }>
  userRoles?: Array<{ role: { name: string } }>
} | null | undefined): boolean {
  if (!requester) return false
  const departments = (requester.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  const roles = (requester.userRoles ?? []).map((row) => row.role.name)
  const normRoles = roles.map((r) => r.trim().toUpperCase().replace(/[\s-]+/g, '_'))

  const isPc = isProjectCoordinatorRequester(requester)

  const isVisitLeader =
    hasVisitTeamLeadershipRole(roles) ||
    (departments.includes('VISIT_TEAM') &&
      (normRoles.includes('LEADER') || normRoles.includes('TEAM_LEADER')))

  return (
    isPc ||
    hasBoqLeaderRole(roles, departments) ||
    hasProcurementLeaderRole(roles, departments) ||
    isVisitLeader
  )
}

export function isVisitTeamMemberRequester(requester: {
  userDepartments?: Array<{ department: { name: string } }>
  userRoles?: Array<{ role: { name: string } }>
} | null | undefined): boolean {
  if (!requester || isProtectedConveyanceRequester(requester)) return false
  const departments = (requester.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  return departments.includes('VISIT_TEAM')
}

export function isProcurementMemberRequester(requester: {
  userDepartments?: Array<{ department: { name: string } }>
  userRoles?: Array<{ role: { name: string } }>
} | null | undefined): boolean {
  if (!requester || isProtectedConveyanceRequester(requester)) return false
  const departments = (requester.userDepartments ?? [])
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  const roles = (requester.userRoles ?? []).map((row) =>
    row.role.name.trim().toUpperCase().replace(/[\s-]+/g, '_'),
  )
  return (
    departments.includes('PROCUREMENT') ||
    roles.some((r) => r.includes('PROCUREMENT'))
  )
}

export function canManageConveyanceHistory(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  const departments = actor.userDepartments
    .map((row) => normalizeDepartmentName(row.department.name))
    .filter((name): name is string => Boolean(name))
  return departments.includes('ADMIN') || departments.includes('ACCOUNTS') || departments.includes('FINANCE') || isProjectCoordinator(actor)
}

export function canRequestConveyance(actor: NonNullable<Awaited<ReturnType<typeof getConveyanceActor>>>) {
  return !actor.userDepartments.some((row) => normalizeDepartmentName(row.department.name) === 'ACCOUNTS')
}

export function parseConveyanceRange(startValue: string | null, endValue: string | null) {
  const now = new Date()
  const end = endValue ? new Date(`${endValue}T00:00:00.000Z`) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  const start = startValue ? new Date(`${startValue}T00:00:00.000Z`) : new Date(end.getTime() - 7 * 86400000)
  // End date filters are inclusive in the UI; database bounds are exclusive.
  if (endValue) end.setUTCDate(end.getUTCDate() + 1)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) return null
  return { gte: start, lt: end }
}

export async function resolveConveyanceCompanions(
  companions: ConveyanceCompanionInput[],
  excludeUserId?: string,
): Promise<ConveyanceCompanionInput[] | null> {
  const userIds = companions
    .map((item) => item.userId)
    .filter((id): id is string => Boolean(id && id !== excludeUserId))

  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds }, isActive: true },
        select: { id: true, fullName: true },
      })
    : []

  const userMap = new Map(users.map((user) => [user.id, user.fullName]))
  const resolved: ConveyanceCompanionInput[] = []

  for (const item of companions) {
    if (item.userId) {
      if (item.userId === excludeUserId) continue
      const fullName = userMap.get(item.userId)
      if (!fullName) return null
      resolved.push({ userId: item.userId, name: fullName })
    } else {
      resolved.push({ userId: null, name: item.name })
    }
  }

  return resolved
}
