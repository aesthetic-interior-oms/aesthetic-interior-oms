'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import { CrmPageHeader } from '@/components/crm/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { QuotationWorkspace } from '@/components/crm/quotation/quotation-workspace'
import { buildDetailPreviewUrl } from '@/lib/detail-quotation-preview-sync'
import { buildShortPreviewUrl } from '@/lib/short-quotation-preview-sync'
import { SummaryPdfButton } from '@/components/crm/quotation/pdf/summary-pdf-button'

type LeadDetail = {
  id: string
  name: string
  stage: string
  subStatus: string | null
  location: string | null
  phone: string | null
  meetingEvents?: Array<{
    id: string
    title: string
    type: string
    notes: string | null
    startsAt: string
  }>
  attachments?: Array<{
    id: string
    url: string
    fileName: string
    fileType: string
    category: string
    createdAt: string
  }>
}

export default function QuotationLeadWorkspacePage() {
  const params = useParams<{ id: string }>()
  const leadId = params?.id
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lead, setLead] = useState<LeadDetail | null>(null)
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false)
  const [submitNote, setSubmitNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadLead = useCallback(async () => {
    if (!leadId) return
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/lead/${leadId}`, { cache: 'no-store' })
      const payload = await response.json()
      if (!response.ok || !payload?.success || !payload?.data) {
        throw new Error(payload?.error ?? 'Failed to load lead')
      }
      setLead(payload.data as LeadDetail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load lead')
      setLead(null)
    } finally {
      setLoading(false)
    }
  }, [leadId])

  useEffect(() => {
    void loadLead()
  }, [loadLead])

  const handleConfirmSubmitWork = async () => {
    if (!lead) return
    setSubmitting(true)
    try {
      const response = await fetch(`/api/lead/${lead.id}/quotation-work/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note: submitNote.trim() || null,
          files: [],
        }),
      })
      const payload = await response.json()
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'Failed to submit quotation work')
      }
      toast.success('Quotation work marked as finished and submitted.')
      setSubmitDialogOpen(false)
      setSubmitNote('')
      await loadLead()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit quotation work')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <CrmPageHeader
        title={lead ? `${lead.name} - Quotation Workspace` : 'Quotation Workspace'}
        subtitle="Create separate short, detail, furniture, electrical, and customized quotation drafts for this lead."
      />

      <main className="mx-auto max-w-[1440px] px-6 py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/quotation-team/my-work">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to My Work
            </Link>
          </Button>

          {lead ? (
            <div className="flex items-center gap-2.5">
              {lead.subStatus ? (
                <Badge variant={lead.subStatus === 'QUOTATION_COMPLETED' ? 'default' : 'secondary'}>
                  {lead.subStatus.replace(/_/g, ' ')}
                </Badge>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => {
                  setSubmitNote('')
                  setSubmitDialogOpen(true)
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                Submit Work
              </Button>
            </div>
          ) : null}
        </div>

        {loading ? (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">Loading lead...</CardContent>
          </Card>
        ) : error ? (
          <Card>
            <CardContent className="py-8 text-sm text-destructive">{error}</CardContent>
          </Card>
        ) : lead ? (
          <>
            <Card>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">Detail quotation PDF</p>
                  <p className="text-xs text-muted-foreground">Open the PDF preview, then click Download PDF to save this lead&apos;s detail quotation.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={buildDetailPreviewUrl({ context: 'lead', contextId: lead.id, download: true })}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-fit items-center justify-center rounded-md border bg-white px-4 py-2 text-sm font-medium hover:bg-muted"
                  >
                    Download detail PDF
                  </Link>
                  <Link
                    href={buildDetailPreviewUrl({ context: 'lead', contextId: lead.id, download: true, checklist: true })}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-fit items-center justify-center rounded-md border bg-white px-4 py-2 text-sm font-medium hover:bg-muted"
                  >
                    Checklist PDF
                  </Link>
                  <Link
                    href={buildShortPreviewUrl({ context: 'lead', contextId: lead.id, download: true, checklist: true })}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-fit items-center justify-center rounded-md border bg-white px-4 py-2 text-sm font-medium hover:bg-muted"
                  >
                    Short Checklist PDF
                  </Link>
                  <SummaryPdfButton leadId={lead.id} leadName={lead.name} />
                </div>
              </CardContent>
            </Card>

            <QuotationWorkspace
              leadId={lead.id}
              leadName={lead.name}
              leadLocation={lead.location}
              leadSubStatus={lead.subStatus}
            />

            <details className="rounded-lg border bg-card">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                Lead context (meetings & files)
              </summary>
              <div className="space-y-4 border-t px-4 py-4">
                <Card className="shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Lead Info</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm">
                    <p><span className="font-medium">Name:</span> {lead.name}</p>
                    <p><span className="font-medium">Phone:</span> {lead.phone ?? 'N/A'}</p>
                    <p><span className="font-medium">Location:</span> {lead.location ?? 'N/A'}</p>
                    <p><span className="font-medium">Stage:</span> {lead.stage}</p>
                    <p><span className="font-medium">Sub-status:</span> {lead.subStatus ?? 'N/A'}</p>
                  </CardContent>
                </Card>

                <Card className="shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Meeting History</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(lead.meetingEvents ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No meeting events found for this lead.</p>
                    ) : (
                      (lead.meetingEvents ?? []).map((meeting) => (
                        <div key={meeting.id} className="rounded-md border p-3 text-sm">
                          <p className="font-medium">{meeting.title}</p>
                          <p className="text-muted-foreground">
                            {meeting.type.replace(/_/g, ' ')} • {new Date(meeting.startsAt).toLocaleString()}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap">{meeting.notes ?? 'No notes'}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card className="shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Uploaded Files</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(lead.attachments ?? []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">No files uploaded yet for this lead.</p>
                    ) : (
                      (lead.attachments ?? []).map((attachment) => (
                        <div
                          key={attachment.id}
                          className="flex flex-col gap-2 rounded-md border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{attachment.fileName}</p>
                            <p className="text-xs text-muted-foreground">
                              {attachment.category} • {attachment.fileType} •{' '}
                              {new Date(attachment.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <a
                            href={attachment.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex w-fit items-center rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                          >
                            View File
                          </a>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </details>
          </>
        ) : null}
      </main>

      <Dialog open={submitDialogOpen} onOpenChange={setSubmitDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Quotation Work Finished</DialogTitle>
            <DialogDescription>
              Confirm that the quotation work for <strong>{lead?.name ?? 'this lead'}</strong> is finished. No file upload is required because the quotation is already saved in the software.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <label htmlFor="quotation-lead-submit-note" className="text-xs font-medium text-foreground">
              Note (optional)
            </label>
            <Textarea
              id="quotation-lead-submit-note"
              placeholder="Optional note for Senior CRM review..."
              value={submitNote}
              onChange={(e) => setSubmitNote(e.target.value)}
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => setSubmitDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submitting}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => void handleConfirmSubmitWork()}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm Work Finished
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
