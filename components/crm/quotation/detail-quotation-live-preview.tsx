'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from '@/components/ui/sonner'
import { DetailQuotationPreview } from '@/components/crm/quotation/detail-quotation-preview'
import { DetailQuotationDocument } from '@/components/crm/quotation/pdf/DetailQuotationDocument'
import { downloadPdfFromDocument } from '@/components/crm/quotation/pdf/pdf-download'
import {
  buildDetailPreviewUrl,
  readDetailPreview,
  subscribeDetailPreview,
  type DetailPreviewContext,
  type DetailPreviewPayload,
} from '@/lib/detail-quotation-preview-sync'
import { withDetailQuotationDefaults } from '@/lib/detail-quotation-format'
import { calculateQuotationTotals } from '@/lib/quotation-calculations'
import { buildDefaultFloorDetailContent } from '@/lib/floor-detail-quotation'
import { loadPlaygroundDetailDraft } from '@/lib/quotation-playground-storage'

function generateDetailQuotationCode(quotationType: string) {
  const now = new Date()
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('')
  const timePart = [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('')
  const randomPart = Math.random().toString(36).slice(2, 7).toUpperCase()
  const typeStr = quotationType ? quotationType.slice(0, 3).toUpperCase() : 'DEF'
  return `DQ-${typeStr}-${datePart}-${timePart}-${randomPart}`
}

type DetailQuotationLivePreviewProps = {
  context: DetailPreviewContext
  contextId: string
  slotIndex?: number
  draftKey?: string
  autoDownload?: boolean
  isBlank?: boolean
  checklist?: boolean
  layout?: 'standard' | 'compact'
}

function sanitizePreviewPayload(item: DetailPreviewPayload): DetailPreviewPayload {
  const rawContent = withDetailQuotationDefaults(item.content)
  const content = { ...rawContent, discountAmount: 0, discountPercent: 0 }
  const totals = calculateQuotationTotals(content)
  return {
    ...item,
    content,
    totals,
  }
}

export function DetailQuotationLivePreview({
  context,
  contextId,
  slotIndex = 1,
  draftKey,
  autoDownload = false,
  isBlank = false,
  checklist = false,
  layout = 'standard',
}: DetailQuotationLivePreviewProps) {
  const [payload, setPayload] = useState<DetailPreviewPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const downloadedRef = useRef(false)

  const loadPayload = useCallback(async () => {
    const cached = readDetailPreview(context, contextId, slotIndex, draftKey)
    if (cached) {
      setPayload(sanitizePreviewPayload(cached))
      setLoading(false)
      return
    }

    if (context === 'lead') {
      try {
        const url = draftKey
          ? `/api/lead/${contextId}/quotation-versions?draftKey=${encodeURIComponent(draftKey)}`
          : `/api/lead/${contextId}/quotation-draft?documentType=detail&slot=${slotIndex}`
        const response = await fetch(url, { cache: 'no-store' })
        const result = await response.json()
        if (response.ok && result?.success && result?.data) {
          const source = result.data.draft ?? result.data.defaultDetailDraft
          if (source?.content) {
            const rawContent = withDetailQuotationDefaults(source.content)
            // Strip any agreement discount so the Detail Quotation PDF always
            // shows the original quoted amounts — not the discounted total.
            const content = { ...rawContent, discountAmount: 0, discountPercent: 0 }
            const totals = calculateQuotationTotals(content)
            const qType = source.quotationType
            const validQType = (qType === 'BASIC' || qType === 'STANDARD' || qType === 'PREMIUM' || qType === 'MIXED') ? qType : 'STANDARD'
            setPayload({
              updatedAt: new Date().toISOString(),
              context,
              contextId,
              slotIndex,
              draftKey,
              clientName: content.clientName || result.data.lead?.name || 'Client',
              clientAddress: content.clientAddress || result.data.lead?.location || null,
              quotationType: validQType,
              projectSqft: source.projectSqft ?? null,
              content,
              totals,
            })
          }
        }
      } catch {
        // fall through to empty state
      }
    } else if (context === 'playground') {
      const stored = loadPlaygroundDetailDraft(slotIndex)
      if (stored) {
        const normalized = withDetailQuotationDefaults(stored.content)
        setPayload({
          updatedAt: stored.savedAt,
          context,
          contextId,
          slotIndex,
          clientName: normalized.clientName || 'Sample Client',
          clientAddress: 'Sample address for testing',
          quotationType: stored.quotationType,
          projectSqft: stored.projectSqft,
          content: normalized,
          totals: calculateQuotationTotals(normalized),
        })
      } else {
        const empty = buildDefaultFloorDetailContent()
        setPayload({
          updatedAt: new Date().toISOString(),
          context,
          contextId,
          slotIndex,
          clientName: 'Sample Client',
          clientAddress: 'Sample address for testing',
          quotationType: 'STANDARD',
          projectSqft: null,
          content: empty,
          totals: calculateQuotationTotals(empty),
        })
      }
    }

    setLoading(false)
  }, [context, contextId, slotIndex, draftKey])

  const handleDownloadPdf = useCallback(async () => {
    if (!payload) return
    setDownloading(true)
    try {
      const downloadedAt = new Date().toISOString()
      const quotationCode = generateDetailQuotationCode(payload.quotationType)
      
      const contentForDownload = {
        ...payload.content,
        discountAmount: 0,
        discountPercent: 0,
        quotationCode,
        downloadedAt,
      }
      const downloadTotals = calculateQuotationTotals(contentForDownload)
      
      const safeClientName = (payload.clientName || 'Client').replace(/[^a-z0-9]/gi, '_').toLowerCase()
      const prefix = checklist ? 'Checklist_PDF' : isBlank ? 'Blank_Detail_Quotation' : 'Detail_Quotation'
      await downloadPdfFromDocument(
        <DetailQuotationDocument
          clientName={payload.clientName}
          clientAddress={payload.clientAddress}
          content={contentForDownload}
          totals={downloadTotals}
          isBlank={isBlank}
          variant={checklist ? 'checklist' : 'quotation'}
          layout={layout}
        />,
        `${prefix}_${safeClientName}_${quotationCode}.pdf`,
      )
      
      // Update local preview immediately to show the code
      const nextPayload = {
        ...payload,
        content: contentForDownload,
        totals: downloadTotals,
      }
      setPayload(nextPayload)
      
      toast.success(`${checklist ? 'Checklist PDF' : 'PDF'} downloaded with quotation code ${quotationCode}`)
    } catch (error) {
      console.error('Failed to generate PDF:', error)
      toast.error('Failed to generate PDF')
    } finally {
      setDownloading(false)
    }
  }, [checklist, isBlank, layout, payload])

  useEffect(() => {
    void loadPayload()
    return subscribeDetailPreview(context, contextId, () => {
      const next = readDetailPreview(context, contextId, slotIndex, draftKey)
      if (next) setPayload(sanitizePreviewPayload(next))
    }, slotIndex, draftKey)
  }, [context, contextId, loadPayload, slotIndex, draftKey])

  useEffect(() => {
    if (autoDownload && payload && !downloadedRef.current && !downloading) {
      downloadedRef.current = true
      void handleDownloadPdf()
    }
  }, [autoDownload, payload, downloading, handleDownloadPdf])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading live preview...
        </div>
      </div>
    )
  }

  if (!payload) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted/30 p-6 text-center">
        <p className="text-sm text-muted-foreground">
          No preview data yet. Open the detail quotation editor and click{' '}
          <strong>Live Preview</strong>.
        </p>
        <p className="text-xs text-muted-foreground">
          Editor URL: {buildDetailPreviewUrl({ context, contextId })}
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[794px] flex-wrap items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3 shadow-sm print:hidden">
        <div className="text-sm">
          <p className="font-semibold">Detail quotation live preview</p>
          <p className="text-muted-foreground">
            Updates automatically when you edit in the other tab. Last update:{' '}
            {new Date(payload.updatedAt).toLocaleTimeString()}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-md border bg-white px-4 py-2 text-sm font-medium hover:bg-muted"
            onClick={() => window.print()}
          >
            Print
          </button>
          <button
            type="button"
            disabled={downloading}
            className="flex items-center gap-1.5 rounded-md border bg-white px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
            onClick={() => void handleDownloadPdf()}
          >
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating PDF...
              </>
            ) : (
              checklist ? 'Download Checklist PDF' : 'Download PDF'
            )}
          </button>
        </div>
      </div>
      <DetailQuotationPreview
        content={payload.content}
        clientName={payload.clientName}
        clientAddress={payload.clientAddress}
        totals={payload.totals}
      />
    </div>
  )
}
