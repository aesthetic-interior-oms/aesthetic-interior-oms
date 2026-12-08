import { NextRequest, NextResponse } from 'next/server'
import { requireDatabaseRoles } from '@/lib/authz'
import { uploadToGCS, generateGCSSignedUploadUrl } from '@/lib/gcs-storage'
import { CONVEYANCE_IMAGE_UPLOAD_MAX_BYTES } from '@/lib/upload-limits'
import {
  ALLOWED_CAD_UPLOAD_EXTENSIONS,
  ALLOWED_CAD_UPLOAD_MIME_TYPES,
  CAD_EXTENSION_CONTENT_TYPE_MAP,
  getCadFileExtension,
  sanitizeCadFileName,
  MAX_CAD_SUBMISSION_FILE_SIZE_BYTES,
} from '@/lib/cad-work'

const conveyanceImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const conveyanceImageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp'])

function isAllowedConveyanceImage(fileName: string, fileType: string, sizeBytes: number) {
  const extension = fileName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? ''
  return sizeBytes > 0 && sizeBytes <= CONVEYANCE_IMAGE_UPLOAD_MAX_BYTES && conveyanceImageTypes.has(fileType.toLowerCase()) && conveyanceImageExtensions.has(extension)
}

/**
 * POST /api/gcs/upload
 *
 * Supports two modes:
 * 1. application/json (Signed URL request):
 *    Body: { fileName, fileType, sizeBytes, context, ownerId }
 *    Generates a GCS V4 Signed Upload URL for direct browser-to-GCS upload.
 *    This completely bypasses Vercel's 4.5MB Serverless Function payload limit.
 *
 * 2. multipart/form-data (Direct Proxy upload fallback):
 *    Form fields: file, context, ownerId
 *    Directly buffers and uploads small files to Google Cloud Storage.
 */
export async function POST(request: NextRequest) {
  try {
    const authResult = await requireDatabaseRoles([])
    if (!authResult.ok) return authResult.response

    const contentType = request.headers.get('content-type') ?? ''

    // Mode 1: JSON request to generate a direct-to-GCS Signed Upload URL
    if (contentType.includes('application/json')) {
      const body = await request.json()
      const {
        fileName,
        fileType,
        sizeBytes,
        context = 'attachments',
        ownerId = 'unknown',
      } = body as {
        fileName?: string
        fileType?: string
        sizeBytes?: number
        context?: string
        ownerId?: string
      }

      if (!fileName?.trim()) {
        return NextResponse.json({ success: false, error: 'File name is required' }, { status: 400 })
      }

      // Validate size and type for CAD uploads
      if (context === 'cad-work') {
        if (sizeBytes && sizeBytes > MAX_CAD_SUBMISSION_FILE_SIZE_BYTES) {
          return NextResponse.json(
            {
              success: false,
              error: `File "${fileName}" exceeds the ${Math.floor(MAX_CAD_SUBMISSION_FILE_SIZE_BYTES / (1024 * 1024))}MB limit`,
            },
            { status: 400 },
          )
        }

        const fType = (fileType || '').trim().toLowerCase()
        const extension = getCadFileExtension(fileName || '')
        const isAllowed =
          (fType && ALLOWED_CAD_UPLOAD_MIME_TYPES.has(fType)) ||
          ALLOWED_CAD_UPLOAD_EXTENSIONS.has(extension)

        if (!isAllowed) {
          return NextResponse.json(
            {
              success: false,
              error: `File "${fileName}" type "${fileType || 'unknown'}" is not allowed for CAD uploads`,
            },
            { status: 400 },
          )
        }
      }

      if (context === 'conveyance-request' && !isAllowedConveyanceImage(fileName, fileType || '', sizeBytes ?? 0)) {
        return NextResponse.json({ success: false, error: 'Conveyance attachments must be JPG, PNG, or WebP images up to 10 MB.' }, { status: 400 })
      }

      const folder = resolveGCSFolder(context, ownerId)
      const resolvedFileType =
        fileType ||
        CAD_EXTENSION_CONTENT_TYPE_MAP[getCadFileExtension(fileName || '')] ||
        'application/octet-stream'

      const safeName =
        context === 'cad-work'
          ? sanitizeCadFileName(fileName || 'cad-file')
          : fileName.replace(/[^a-zA-Z0-9._-]/g, '_')

      const signedData = await generateGCSSignedUploadUrl({
        fileName: safeName,
        fileType: resolvedFileType,
        folder,
      })

      return NextResponse.json({ success: true, data: signedData }, { status: 200 })
    }

    // Mode 2: Multipart Form Data upload (fallback for small files <= 4.5MB)
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, error: 'Expected application/json or multipart/form-data' },
        { status: 400 },
      )
    }

    const formData = await request.formData()
    const file = formData.get('file')
    const context = (formData.get('context') as string | null)?.trim() ?? 'attachments'
    const ownerId = (formData.get('ownerId') as string | null)?.trim() ?? 'unknown'

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 })
    }

    // Validate size and type for CAD uploads
    if (context === 'cad-work') {
      if (file.size > MAX_CAD_SUBMISSION_FILE_SIZE_BYTES) {
        return NextResponse.json(
          {
            success: false,
            error: `File "${file.name}" exceeds the ${Math.floor(MAX_CAD_SUBMISSION_FILE_SIZE_BYTES / (1024 * 1024))}MB limit`,
          },
          { status: 400 },
        )
      }

      const fileType = (file.type || '').trim().toLowerCase()
      const extension = getCadFileExtension(file.name || '')
      const isAllowed =
        (fileType && ALLOWED_CAD_UPLOAD_MIME_TYPES.has(fileType)) ||
        ALLOWED_CAD_UPLOAD_EXTENSIONS.has(extension)

      if (!isAllowed) {
        return NextResponse.json(
          {
            success: false,
            error: `File "${file.name}" type "${file.type || 'unknown'}" is not allowed for CAD uploads`,
          },
          { status: 400 },
        )
      }
    }

    if (context === 'conveyance-request' && !isAllowedConveyanceImage(file.name, file.type || '', file.size)) {
      return NextResponse.json({ success: false, error: 'Conveyance attachments must be JPG, PNG, or WebP images up to 10 MB.' }, { status: 400 })
    }

    // Resolve the GCS folder path from context + ownerId
    const folder = resolveGCSFolder(context, ownerId)

    // Resolve content type (especially for CAD files with no MIME)
    const resolvedFileType =
      file.type ||
      CAD_EXTENSION_CONTENT_TYPE_MAP[getCadFileExtension(file.name || '')] ||
      'application/octet-stream'

    // Sanitize filename based on context
    const safeName =
      context === 'cad-work'
        ? sanitizeCadFileName(file.name || 'cad-file')
        : file.name.replace(/[^a-zA-Z0-9._-]/g, '_')

    const fileWithType = new File([await file.arrayBuffer()], safeName, {
      type: resolvedFileType,
    })

    const result = await uploadToGCS(fileWithType, folder)

    return NextResponse.json({ success: true, data: result }, { status: 200 })
  } catch (error) {
    if (error instanceof Error && error.message.includes('credentials not configured')) {
      return NextResponse.json(
        { success: false, error: 'Google Cloud Storage is not configured on this server' },
        { status: 503 },
      )
    }
    console.error('[api/gcs/upload][POST] Error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'File upload to Google Cloud Storage failed',
      },
      { status: 500 },
    )
  }
}

export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Method GET not allowed. Use POST to upload files or request a signed upload URL.' },
    { status: 405 },
  )
}

function resolveGCSFolder(context: string, ownerId: string): string {
  switch (context) {
    case 'cad-work':
      return `cad-work-submissions/${ownerId}`
    case 'quotation-work':
      return `quotation-work-submissions/${ownerId}`
    case 'visualizer-work':
      return `visualizer-work-submissions/${ownerId}`
    case 'visit-result':
      return `visit-results/${ownerId}`
    case 'visit-support-result':
      return `visit-support-results/${ownerId}`
    case 'lead-attachment':
      return `lead-attachments/${ownerId}`
    case 'transaction-receipt':
      return `transaction-receipts/${ownerId}`
    case 'website-project':
      return `website-projects/${ownerId}`
    case 'website-team':
      return `website-team/${ownerId}`
    case 'website-testimonial':
      return `website-testimonials/${ownerId}`
    case 'boq-item':
      return `boq-catalog/${ownerId}`
    case 'conveyance-request':
      return `conveyance-requests/${ownerId}`
    default:
      return `attachments/${ownerId}`
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { Allow: 'POST, OPTIONS, GET' },
  })
}

