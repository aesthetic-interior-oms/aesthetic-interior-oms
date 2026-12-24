import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { hasVisitTeamLeadershipRole } from '@/lib/visit-team-roles'
import { normalizeDepartmentName } from '@/lib/department-normalization'
import { ConveyanceVerificationModule } from '@/components/conveyance/conveyance-verification-module'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export default async function VisitTeamConveyanceAuditPage() {
  const { userId } = await auth()
  if (!userId) {
    redirect('/')
  }

  const user = await prisma.user.findUnique({
    where: { clerkUserId: userId },
    select: {
      id: true,
      userDepartments: {
        select: {
          department: {
            select: { name: true },
          },
        },
      },
      userRoles: {
        select: {
          role: {
            select: { name: true },
          },
        },
      },
    },
  })

  if (!user) {
    redirect('/onboarding')
  }

  const departmentNames = new Set(
    user.userDepartments
      .map((row) => normalizeDepartmentName(row.department.name))
      .filter((name): name is string => Boolean(name)),
  )

  const roleNames = user.userRoles.map((row) => row.role.name)
  const isAdmin =
    departmentNames.has('ADMIN') ||
    roleNames.some((r) => r.trim().toLowerCase() === 'admin')
  const isLeader = hasVisitTeamLeadershipRole(roleNames)

  if (!isAdmin && !isLeader) {
    redirect('/visit-team/visit-dashboard')
  }

  return (
    <div className="flex flex-col min-h-screen">
      <ConveyanceVerificationModule
        roleTitle="Visit Team Leader"
        roleSubtitle="Review, verify, and approve or reject conveyance requests submitted by Visit Team members."
        departmentBadgeText="Visit Team Leader"
        fullWidth
      />
    </div>
  )
}
