import { NextResponse } from 'next/server'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  parseDetailDocxBuffer,
  parseDetailExcelBuffer,
  parseDetailPdfBuffer,
} from '@/lib/detail-quotation-importer'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const formData = await request.formData()
    const file = formData.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'Please upload a Word (.docx), PDF (.pdf), or Excel (.xlsx/.xls/.csv) file.' },
        { status: 400 },
      )
    }

    const fileName = file.name.toLowerCase()
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    let parsed
    if (fileName.endsWith('.docx')) {
      parsed = await parseDetailDocxBuffer(buffer)
    } else if (fileName.endsWith('.pdf')) {
      parsed = await parseDetailPdfBuffer(buffer)
    } else if (
      fileName.endsWith('.xlsx') ||
      fileName.endsWith('.xls') ||
      fileName.endsWith('.csv')
    ) {
      parsed = parseDetailExcelBuffer(buffer)
    } else {
      return NextResponse.json(
        { success: false, error: 'Unsupported file format. Please upload .docx, .pdf, .xlsx, .xls, or .csv.' },
        { status: 400 },
      )
    }

    if (parsed.stats.itemCount === 0) {
      return NextResponse.json(
        { success: false, error: 'No quotation items were found in this file.' },
        { status: 422 },
      )
    }

    return NextResponse.json({ success: true, data: parsed })
  } catch (error) {
    console.error('[quotation/import-detail-parse][POST] Error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to parse detail quotation file.',
      },
      { status: 500 },
    )
  }
}
