import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireMobileAuth } from '@/lib/mobile-auth'

export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

const trimOrNull = (val: unknown): string | null =>
  typeof val === 'string' && val.trim().length > 0 ? val.trim() : null

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const { id } = await context.params
    const existing = await prisma.supplier.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'Supplier not found' },
        { status: 404 },
      )
    }

    const body = await request.json()
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    if (!name) {
      return NextResponse.json(
        { ok: false, error: 'Contact person or trade name is required' },
        { status: 400 },
      )
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: {
        name,
        companyName: trimOrNull(body?.companyName),
        phone: trimOrNull(body?.phone),
        email: trimOrNull(body?.email),
        address: trimOrNull(body?.address),
        supplyCategory: trimOrNull(body?.supplyCategory),
        bankName: trimOrNull(body?.bankName),
        bankAccountNumber: trimOrNull(body?.bankAccountNumber),
        routingNumber: trimOrNull(body?.routingNumber),
        notes: trimOrNull(body?.notes),
      },
    })

    return NextResponse.json({ ok: true, data: updated })
  } catch (error) {
    console.error('[PATCH /api/mobile/procurement/suppliers/[id]] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to update supplier' },
      { status: 500 },
    )
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const { id } = await context.params
    const existing = await prisma.supplier.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'Supplier not found' },
        { status: 404 },
      )
    }

    await prisma.supplier.delete({ where: { id } })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[DELETE /api/mobile/procurement/suppliers/[id]] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to delete supplier' },
      { status: 500 },
    )
  }
}
