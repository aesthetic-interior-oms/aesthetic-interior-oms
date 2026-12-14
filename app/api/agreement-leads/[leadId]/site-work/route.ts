import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireDatabaseRoles } from '@/lib/authz'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/agreement-leads/[leadId]/site-work
 * Enable or disable site work visibility for a lead.
 * Authorized for Project Coordinator & Admin.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const actorDepartments = new Set(
      (authResult.actor.userDepartments ?? []).map((d: unknown) =>
        typeof d === 'string' ? d.trim().toUpperCase().replace(/\s+/g, '_') : '',
      ),
    )
    const actorRoles = authResult.actorRoles ?? []
    const isAdmin =
      actorDepartments.has('ADMIN') ||
      actorRoles.some((r) => r.trim().toUpperCase() === 'ADMIN')
    const isPc =
      actorDepartments.has('PROJECT_COORDINATOR') ||
      actorDepartments.has('PROJECT_CORDINATOR') ||
      actorRoles.some((r) => r.toUpperCase().includes('PROJECT_COORDINATOR'))

    if (!isAdmin && !isPc) {
      return NextResponse.json(
        { success: false, error: 'Only Project Coordinator or Admin can disable or enable site work' },
        { status: 403 },
      )
    }

    const { leadId } = await params
    if (!leadId) {
      return NextResponse.json(
        { success: false, error: 'Lead ID is required' },
        { status: 400 },
      )
    }

    const body = await request.json()
    if (typeof body?.disabled !== 'boolean') {
      return NextResponse.json(
        { success: false, error: 'Boolean field "disabled" is required' },
        { status: 400 },
      )
    }

    const existing = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, name: true, isSiteWorkDisabled: true },
    })

    if (!existing) {
      return NextResponse.json(
        { success: false, error: 'Lead not found' },
        { status: 404 },
      )
    }

    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: { isSiteWorkDisabled: body.disabled },
      select: {
        id: true,
        isSiteWorkActive: true,
        isSiteWorkDisabled: true,
      },
    })

    await prisma.activityLog
      .create({
        data: {
          leadId,
          userId: authResult.actorUserId,
          type: 'STATUS_CHANGE',
          description: body.disabled
            ? 'Site work disabled from Agreement Leads'
            : 'Site work re-enabled from Agreement Leads',
        },
      })
      .catch(() => null)

    return NextResponse.json({
      success: true,
      data: updated,
      message: body.disabled
        ? 'Site work has been disabled for this project.'
        : 'Site work has been re-enabled for this project.',
    })
  } catch (error) {
    console.error('[agreement-leads][site-work][PATCH]', error)
    return NextResponse.json(
      { success: false, error: 'Failed to update site work status' },
      { status: 500 },
    )
  }
}
