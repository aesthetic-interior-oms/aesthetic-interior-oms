import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { canVerifyConveyance, getConveyanceActor } from '@/lib/conveyance'
import { getEffectiveConveyanceImageUrls } from '@/lib/conveyance-bills'
import { downloadFromGCSUrl } from '@/lib/gcs-storage'
import { buildZipBuffer, type ZipEntryInput } from '@/lib/zip-builder'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
}

function extensionFromUrlOrType(url: string, contentType?: string): string {
  if (contentType) {
    const lower = contentType.toLowerCase()
    if (lower.includes('png')) return 'png'
    if (lower.includes('webp')) return 'webp'
    if (lower.includes('gif')) return 'gif'
    if (lower.includes('pdf')) return 'pdf'
    if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg'
  }
  try {
    const pathname = new URL(url).pathname
    const match = pathname.match(/\.([a-zA-Z0-9]{2,5})$/)
    if (match) return match[1].toLowerCase()
  } catch {
    // ignore URL parse error
  }
  return 'jpg'
}

export async function POST(request: NextRequest) {
  const actor = await getConveyanceActor(request)
  if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  if (!canVerifyConveyance(actor)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => null)
  const rawIds: unknown[] = Array.isArray(body?.ids) ? body.ids : []
  const ids = [...new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))]

  if (ids.length === 0 || ids.length > 200) {
    return NextResponse.json(
      { success: false, error: 'Select between 1 and 200 conveyance requests with images.' },
      { status: 400 },
    )
  }

  const rows = await prisma.conveyanceRequest.findMany({
    where: {
      id: { in: ids },
      OR: [
        { imageUrl: { not: null } },
        { imageUrls: { isEmpty: false } },
      ],
    },
    select: {
      id: true,
      voucherNo: true,
      imageUrl: true,
      imageUrls: true,
      createdAt: true,
      requester: { select: { fullName: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  const imageJobs = rows.flatMap((row) =>
    getEffectiveConveyanceImageUrls(row).map((url) => ({
      row,
      imageUrl: url,
    })),
  )
  if (imageJobs.length === 0) {
    return NextResponse.json(
      { success: false, error: 'None of the selected conveyance requests have an attached image.' },
      { status: 404 },
    )
  }

  const usedNames = new Set<string>()
  const downloaded = await Promise.all(
    imageJobs.map(async ({ row, imageUrl }) => {
      try {
        let buffer: Buffer
        let contentType: string | undefined
        try {
          const gcs = await downloadFromGCSUrl(imageUrl)
          buffer = gcs.buffer
          contentType = gcs.contentType
        } catch {
          if (!/^https?:\/\//i.test(imageUrl)) return null
          const res = await fetch(imageUrl)
          if (!res.ok) return null
          contentType = res.headers.get('content-type') || undefined
          buffer = Buffer.from(await res.arrayBuffer())
        }

        const voucher = sanitizeFilenamePart(row.voucherNo || `CHQ-${row.id.slice(-6).toUpperCase()}`)
        const employee = sanitizeFilenamePart(row.requester.fullName || 'Employee')
        const dateStr = row.createdAt.toISOString().slice(0, 10)
        const ext = extensionFromUrlOrType(imageUrl, contentType)

        let fileName = `${voucher}_${employee}_${dateStr}.${ext}`
        let counter = 2
        while (usedNames.has(fileName)) {
          fileName = `${voucher}_${employee}_${dateStr}_${counter}.${ext}`
          counter += 1
        }
        usedNames.add(fileName)

        return { name: fileName, data: buffer } satisfies ZipEntryInput
      } catch (err) {
        console.error('[POST /api/conveyance/download-images] Failed to fetch image:', row.id, err)
        return null
      }
    }),
  )

  const entries = downloaded.filter((item): item is ZipEntryInput => item !== null)
  if (entries.length === 0) {
    return NextResponse.json(
      { success: false, error: 'Could not download any of the attached images.' },
      { status: 502 },
    )
  }

  const zipBuffer = buildZipBuffer(entries)
  const zipFileName = `conveyance-images-${new Date().toISOString().slice(0, 10)}.zip`

  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipFileName}"`,
      'Content-Length': String(zipBuffer.length),
      'Cache-Control': 'private, no-store',
    },
  })
}
