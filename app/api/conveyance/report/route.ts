import { createElement as h } from 'react'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { Prisma } from '@/generated/prisma/client'
import { canVerifyConveyance, getConveyanceActor, parseConveyanceRange } from '@/lib/conveyance'
import { CONVEYANCE_MODES, takaAmountInWords } from '@/lib/conveyance-bills'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

let registeredFontFamily: 'Noto Sans Bengali' | 'Helvetica' | null = null

/**
 * Renames the OpenType GPOS table to `gpos` in memory so fontkit keeps GSUB
 * (Bengali conjuncts/ligatures) intact without hitting its null-anchor
 * `xCoordinate` crash on consecutive Bengali combining marks.
 */
function stripBrokenGposTable(buf: Buffer): Buffer {
  if (buf.length < 12) return buf
  const copy = Buffer.from(buf)
  const numTables = copy.readUInt16BE(4)
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16
    if (off + 4 > copy.length) break
    if (copy.toString('ascii', off, off + 4) === 'GPOS') {
      copy.write('gpos', off, 4, 'ascii')
    }
  }
  return copy
}

async function loadFontDataUri(fileName: string, origin: string): Promise<string | null> {
  const localPath = path.join(process.cwd(), 'public', 'fonts', fileName)
  try {
    const buf = stripBrokenGposTable(await fs.readFile(localPath))
    return `data:font/ttf;base64,${buf.toString('base64')}`
  } catch {
    // Fallback to HTTP fetch from app origin (Vercel excludes ./public/** from serverless bundle)
  }

  try {
    const res = await fetch(`${origin}/fonts/${fileName}`, { cache: 'force-cache' })
    if (!res.ok) return null
    const buf = stripBrokenGposTable(Buffer.from(await res.arrayBuffer()))
    return `data:font/ttf;base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}

async function ensurePdfFont(origin: string): Promise<'Noto Sans Bengali' | 'Helvetica'> {
  if (registeredFontFamily) return registeredFontFamily

  const [regularUri, boldUri] = await Promise.all([
    loadFontDataUri('NotoSansBengali-Regular.ttf', origin),
    loadFontDataUri('NotoSansBengali-Bold.ttf', origin),
  ])

  if (regularUri) {
    Font.register({
      family: 'Noto Sans Bengali',
      fonts: [
        { src: regularUri },
        { src: boldUri ?? regularUri, fontWeight: 'bold' },
      ],
    })
    Font.registerHyphenationCallback((word) => [word])
    registeredFontFamily = 'Noto Sans Bengali'
    return registeredFontFamily
  }

  registeredFontFamily = 'Helvetica'
  return registeredFontFamily
}

const createStyles = (fontFamily: string) =>
  StyleSheet.create({
    page: {
      paddingTop: 22,
      paddingBottom: 28,
      paddingHorizontal: 20,
      fontSize: 7.5,
      lineHeight: 1.35,
      fontFamily,
      color: '#111827',
    },
    headerBlock: {
      marginBottom: 12,
      borderBottomWidth: 1.5,
      borderBottomColor: '#1f2937',
      paddingBottom: 8,
    },
    title: {
      fontSize: 16,
      fontWeight: 'bold',
      color: '#111827',
      marginBottom: 3,
    },
    sub: {
      fontSize: 8,
      color: '#4b5563',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      borderBottomWidth: 0.75,
      borderBottomColor: '#e5e7eb',
      paddingVertical: 5,
    },
    rowAlt: {
      backgroundColor: '#f9fafb',
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#f3f4f6',
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: '#9ca3af',
      paddingVertical: 6,
      fontWeight: 'bold',
      color: '#111827',
    },
    cell: {
      paddingHorizontal: 4,
      flexShrink: 0,
    },
    cellText: {
      flexWrap: 'wrap',
    },
    subLine: {
      fontSize: 6.8,
      color: '#4b5563',
      marginTop: 1.5,
    },
    date: { width: '7%' },
    submitted: { width: '7%' },
    user: { width: '9.5%' },
    client: { width: '10.5%' },
    location: { width: '9.5%' },
    route: { width: '14%' },
    mode: { width: '7%' },
    purpose: { width: '17%' },
    status: { width: '5.5%' },
    voucher: { width: '6.5%' },
    amount: { width: '6.5%', textAlign: 'right' },
    totalBox: {
      marginTop: 12,
      paddingTop: 8,
      borderTopWidth: 1.5,
      borderTopColor: '#1f2937',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    totalLabel: {
      fontSize: 9.5,
      fontWeight: 'bold',
      color: '#111827',
    },
    footer: {
      position: 'absolute',
      bottom: 12,
      left: 20,
      right: 20,
      flexDirection: 'row',
      justifyContent: 'space-between',
      fontSize: 7,
      color: '#6b7280',
    },
  })

const modeLabels = new Map<string, string>(CONVEYANCE_MODES.map((row) => [row.value, row.label]))
const money = (amount: number) => `BDT ${amount.toFixed(2)}`

export async function GET(request: NextRequest) {
  try {
    const actor = await getConveyanceActor(request)
    if (!actor) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    if (!canVerifyConveyance(actor)) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })

    const params = request.nextUrl.searchParams
    const date = parseConveyanceRange(params.get('startDate'), params.get('endDate'))
    if (!date) return NextResponse.json({ success: false, error: 'Invalid date range' }, { status: 400 })

    const rawDateBy = params.get('dateBy')
    const dateBy =
      rawDateBy === 'submitted' || rawDateBy === 'approved' || rawDateBy === 'paid'
        ? rawDateBy
        : 'transportation'

    const billWhere: Prisma.ConveyanceBillWhereInput =
      dateBy === 'transportation' ? { date } : {}
    const where: Prisma.ConveyanceRequestWhereInput =
      dateBy === 'submitted'
        ? { createdAt: date }
        : dateBy === 'transportation'
          ? { bills: { some: billWhere } }
          : {}

    if (params.get('receivedBy')) where.requesterId = params.get('receivedBy')!
    const voucher = params.get('voucher')?.trim()
    if (voucher) where.voucherNo = { contains: voucher, mode: 'insensitive' }

    const status = params.get('status')
    if (status && status !== 'ALL') {
      where.status = status
    } else if (dateBy === 'approved') {
      where.status = { in: ['APPROVED', 'PAID'] }
    } else if (dateBy === 'paid') {
      where.status = 'PAID'
    }

    const rawRequests = await prisma.conveyanceRequest.findMany({
      where,
      include: {
        requester: { select: { fullName: true } },
        bills: { where: billWhere, orderBy: { date: 'asc' } },
        companions: { select: { name: true }, orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    })

    let filteredRequests = rawRequests
    if (dateBy === 'approved' || dateBy === 'paid') {
      const ids = rawRequests.map((r) => r.id)
      const logs = ids.length
        ? await prisma.conveyanceAuditLog.findMany({
            where: { requestId: { in: ids }, action: 'STATUS_CHANGED' },
            select: { requestId: true, createdAt: true, afterData: true },
            orderBy: { createdAt: 'asc' },
          })
        : []

      const targetStatus = dateBy === 'approved' ? 'APPROVED' : 'PAID'
      const dateMap = new Map<string, Date>()
      for (const log of logs) {
        const afterStatus =
          log.afterData && typeof log.afterData === 'object' && 'status' in log.afterData
            ? (log.afterData as { status?: unknown }).status
            : null
        if (afterStatus === targetStatus) {
          dateMap.set(log.requestId, log.createdAt)
        }
      }
      filteredRequests = rawRequests.filter((r) => {
        const d = dateMap.get(r.id) ?? r.reviewedAt
        return Boolean(d && d >= date.gte && d < date.lt)
      })
    }

    const bills = filteredRequests.flatMap((r) =>
      r.bills.map((b) => ({
        ...b,
        requester: r.requester.fullName,
        clientName: r.clientName,
        clientLocation: r.clientLocation,
        note: r.note,
        companionsText: r.companions.map((c) => c.name).join(', '),
        submittedAt: r.createdAt.toISOString().slice(0, 10),
        status: r.status,
        voucherNo: r.voucherNo,
      })),
    )

    const fontFamily = await ensurePdfFont(request.nextUrl.origin)

    const total = bills.reduce((acc, row) => acc + row.amount, 0)
    const rangeText = `${params.get('startDate')} to ${params.get('endDate')}`

    const buildReportDoc = (activeFontFamily: string) => {
      const styles = createStyles(activeFontFamily)
      return h(
        Document,
        null,
        h(
          Page,
          { size: 'A4', orientation: 'landscape', style: styles.page },
          h(
            View,
            { style: styles.headerBlock },
            h(Text, { style: styles.title }, 'Conveyance Bill Report'),
            h(
              Text,
              { style: styles.sub },
              `Generated on ${new Date().toISOString().slice(0, 10)} · Range: ${rangeText} (${dateBy}) · Total ${bills.length} bills · ${money(total)} (${takaAmountInWords(total)})`,
            ),
          ),
          h(
            View,
            { style: styles.headerRow, fixed: true },
            h(Text, { style: [styles.cell, styles.date] }, 'Trip Date'),
            h(Text, { style: [styles.cell, styles.submitted] }, 'Submitted'),
            h(Text, { style: [styles.cell, styles.user] }, 'Employee'),
            h(Text, { style: [styles.cell, styles.client] }, 'Project Name'),
            h(Text, { style: [styles.cell, styles.location] }, 'Client / Location'),
            h(Text, { style: [styles.cell, styles.route] }, 'Route'),
            h(Text, { style: [styles.cell, styles.mode] }, 'Mode'),
            h(Text, { style: [styles.cell, styles.purpose] }, 'Purpose / Notes'),
            h(Text, { style: [styles.cell, styles.status] }, 'Status'),
            h(Text, { style: [styles.cell, styles.voucher] }, 'Voucher'),
            h(Text, { style: [styles.cell, styles.amount] }, 'Amount'),
          ),
          bills.map((row, idx) =>
            h(
              View,
              {
                key: row.id,
                style: idx % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row,
                wrap: false,
              },
              h(Text, { style: [styles.cell, styles.date, styles.cellText] }, row.date.toISOString().slice(0, 10)),
              h(Text, { style: [styles.cell, styles.submitted, styles.cellText] }, row.submittedAt),
              h(Text, { style: [styles.cell, styles.user, styles.cellText] }, row.requester),
              h(Text, { style: [styles.cell, styles.client, styles.cellText] }, row.clientName),
              h(Text, { style: [styles.cell, styles.location, styles.cellText] }, row.clientLocation),
              h(Text, { style: [styles.cell, styles.route, styles.cellText] }, `${row.from} -> ${row.to}`),
              h(Text, { style: [styles.cell, styles.mode, styles.cellText] }, modeLabels.get(row.mode) ?? row.mode),
              h(
                View,
                { style: [styles.cell, styles.purpose] },
                h(Text, { style: styles.cellText }, row.purpose || '-'),
                row.companionsText
                  ? h(Text, { style: [styles.cellText, styles.subLine] }, `With: ${row.companionsText}`)
                  : null,
                row.note
                  ? h(Text, { style: [styles.cellText, styles.subLine] }, `Note: ${row.note}`)
                  : null,
              ),
              h(Text, { style: [styles.cell, styles.status, styles.cellText] }, row.status),
              h(Text, { style: [styles.cell, styles.voucher, styles.cellText] }, row.voucherNo ?? '-'),
              h(Text, { style: [styles.cell, styles.amount, styles.cellText] }, money(row.amount)),
            ),
          ),
          h(
            View,
            { style: styles.totalBox, wrap: false },
            h(Text, { style: styles.totalLabel }, `Total (${bills.length} bills): ${takaAmountInWords(total)}`),
            h(Text, { style: styles.totalLabel }, money(total)),
          ),
          h(
            View,
            { style: styles.footer, fixed: true },
            h(Text, null, 'Aesthetic Interior — Conveyance Bill Report'),
            h(Text, {
              render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
                `Page ${pageNumber} of ${totalPages}`,
            }),
          ),
        ),
      )
    }

    let buffer: Buffer
    try {
      buffer = await renderToBuffer(buildReportDoc(fontFamily))
    } catch (renderErr) {
      if (fontFamily === 'Helvetica') throw renderErr
      console.error('[GET /api/conveyance/report] Font render failed, retrying with Helvetica:', renderErr)
      buffer = await renderToBuffer(buildReportDoc('Helvetica'))
    }
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="conveyance-report.pdf"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('[GET /api/conveyance/report]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Could not generate PDF report' },
      { status: 500 },
    )
  }
}
