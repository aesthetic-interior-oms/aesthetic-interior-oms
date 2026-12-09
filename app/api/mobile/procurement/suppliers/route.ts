import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireMobileAuth } from '@/lib/mobile-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const { searchParams } = new URL(request.url)
    const category = searchParams.get('category')?.trim()
    const search = searchParams.get('search')?.trim()

    const suppliers = await prisma.supplier.findMany({
      where: {
        status: 'ACTIVE',
        ...(category && category !== 'ALL'
          ? { supplyCategory: { contains: category, mode: 'insensitive' } }
          : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { companyName: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { supplyCategory: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
    })

    return NextResponse.json({
      ok: true,
      data: suppliers,
    })
  } catch (error) {
    console.error('[GET /api/mobile/procurement/suppliers] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to load suppliers' },
      { status: 500 },
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireMobileAuth(request)
    if (!authResult.ok) return authResult.response

    const body = await request.json()
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    if (!name) {
      return NextResponse.json(
        { ok: false, error: 'Contact person or trade name is required' },
        { status: 400 },
      )
    }

    const trimOrNull = (val: unknown): string | null =>
      typeof val === 'string' && val.trim().length > 0 ? val.trim() : null

    const count = await prisma.supplier.count()
    const randSuffix = Math.random().toString(36).substring(2, 5).toUpperCase()
    const supplierCode = `SUP-${(count + 1).toString().padStart(4, '0')}-${randSuffix}`

    const supplier = await prisma.supplier.create({
      data: {
        supplierCode,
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
        status: 'ACTIVE',
      },
    })

    return NextResponse.json({ ok: true, data: supplier }, { status: 201 })
  } catch (error) {
    console.error('[POST /api/mobile/procurement/suppliers] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to create supplier' },
      { status: 500 },
    )
  }
}
