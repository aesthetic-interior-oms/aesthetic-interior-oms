import { NextResponse } from 'next/server'
import { requireDatabaseRoles } from '@/lib/authz'
import {
  parseRequisitionDocxBuffer,
  parseRequisitionExcelBuffer,
  parseRequisitionPdfBuffer,
  type RequisitionImportFileType,
} from '@/lib/requisition-file-importer'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const formData = await request.formData()
    const file = formData.get('file')
    const fileTypeHint = (formData.get('fileTypeHint') as RequisitionImportFileType) || 'AUTO'

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'Please upload a PDF (.pdf), Excel (.xlsx/.xls/.csv), or Word (.docx) file.' },
        { status: 400 },
      )
    }

    const fileName = file.name.toLowerCase()
    const buffer = Buffer.from(await file.arrayBuffer())

    let parsed
    if (fileName.endsWith('.docx')) {
      parsed = await parseRequisitionDocxBuffer(buffer, fileTypeHint)
    } else if (fileName.endsWith('.pdf')) {
      parsed = await parseRequisitionPdfBuffer(buffer, fileTypeHint)
    } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls') || fileName.endsWith('.csv')) {
      parsed = parseRequisitionExcelBuffer(buffer, fileTypeHint)
    } else {
      return NextResponse.json(
        { success: false, error: 'Unsupported file format. Please upload .pdf, .xlsx, .xls, .csv, or .docx.' },
        { status: 400 },
      )
    }

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No requisition items were found in this file.' },
        { status: 422 },
      )
    }

    return NextResponse.json({ success: true, data: parsed })
  } catch (error) {
    console.error('[boq/import-requisition-parse][POST] Error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to parse requisition file.',
      },
      { status: 500 },
    )
  }
}
