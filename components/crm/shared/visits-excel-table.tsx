'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { AlertTriangle, BellRing, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'
import { canInlineEditVisitRecord, hasReachedCadApproved } from '@/lib/visit-edit-policy'

export type ExcelVisitLeadAssignment = {
  id: string
  department: string
  user: {
    id: string
    fullName: string
    email: string
  } | null
}

export type ExcelVisitRecord = {
  id: string
  leadId: string
  scheduledAt: string
  potentialFollowUpAt?: string | null
  location: string
  visitType?: string | null
  visitFee: number | null
  projectSqft: number | null
  projectStatus: string | null
  status: string
  notes: string | null
  lead: {
    id: string
    name: string
    phone: string
    location: string | null
    stage?: string | null
    subStatus?: string | null
    assignments?: ExcelVisitLeadAssignment[]
  }
  assignedTo: {
    id: string
    fullName: string
    email: string
    phone: string
  } | null
}

export type ExcelTeamMember = {
  id: string
  fullName: string
  email: string
}

export type ExcelProjectStatusOption = {
  value: string
  label: string
}

type EditableField =
  | 'clientName'
  | 'clientPhone'
  | 'scheduledAt'
  | 'location'
  | 'projectSqft'
  | 'projectStatus'
  | 'visitFee'
  | 'assignedToId'
  | 'status'
  | 'potentialFollowUpAt'
  | 'notes'

const FIELD_LABELS: Record<EditableField, string> = {
  clientName: 'Client Name',
  clientPhone: 'Phone',
  scheduledAt: 'Scheduled Date & Time',
  location: 'Location',
  projectSqft: 'Sqft',
  projectStatus: 'Project Status',
  visitFee: 'Visit Fee',
  assignedToId: 'Assigned To',
  status: 'Visit Status',
  potentialFollowUpAt: 'Follow-up Date',
  notes: 'Notes',
}

const VISIT_STATUS_OPTIONS = [
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'RESCHEDULED', label: 'Rescheduled' },
  { value: 'POTENTIAL', label: 'Potential' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
]

const STATUS_BADGE_CLASSES: Record<string, string> = {
  SCHEDULED: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
  RESCHEDULED: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  POTENTIAL: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-200',
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  CANCELLED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
}

function toDatetimeLocalValue(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function toDateInputValue(isoString?: string | null): string {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isPotentialFollowUpDue(visit: ExcelVisitRecord): boolean {
  if (visit.status !== 'POTENTIAL' || !visit.potentialFollowUpAt) return false
  const followUpDate = new Date(visit.potentialFollowUpAt)
  if (Number.isNaN(followUpDate.getTime())) return false
  const endOfToday = new Date()
  endOfToday.setHours(23, 59, 59, 999)
  return followUpDate.getTime() <= endOfToday.getTime()
}

function formatVisitStatusLabel(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

type PendingConfirmation = {
  visit: ExcelVisitRecord
  field: EditableField
  oldDisplayValue: string
  newValue: string
  newDisplayValue: string
  rescheduleDate: string
  cancellationReason: string
  potentialFollowUpDate: string
}

type VisitsExcelTableProps = {
  visits: ExcelVisitRecord[]
  loading: boolean
  leadHrefPrefix: string
  isAdmin: boolean
  isJrCrm: boolean
  isVisitDepartment: boolean
  visitMembers: ExcelTeamMember[]
  projectStatusOptions: ExcelProjectStatusOption[]
  highlightVisitId?: string | null
  onVisitUpdated: (visitId: string, updatedFields: Partial<ExcelVisitRecord>) => void
  onOpenEditDialog?: (visit: ExcelVisitRecord) => void
  canOpenEditDialog?: boolean
}

export function VisitsExcelTable({
  visits,
  loading,
  leadHrefPrefix,
  isAdmin,
  isJrCrm,
  isVisitDepartment,
  visitMembers,
  projectStatusOptions,
  highlightVisitId = null,
  onVisitUpdated,
  onOpenEditDialog,
  canOpenEditDialog = false,
}: VisitsExcelTableProps) {
  const [activeCell, setActiveCell] = useState<{ visitId: string; field: EditableField } | null>(null)
  const [draftValue, setDraftValue] = useState<string>('')
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null)
  const [confirmSaving, setConfirmSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const highlightedRowRef = useRef<HTMLTableRowElement | null>(null)

  const canCompleteVisit = isAdmin || isVisitDepartment

  useEffect(() => {
    if (highlightVisitId && highlightedRowRef.current) {
      highlightedRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [highlightVisitId, visits.length])

  useEffect(() => {
    if (activeCell && inputRef.current) {
      inputRef.current.focus()
      if (inputRef.current.type === 'text' || inputRef.current.type === 'number') {
        inputRef.current.select()
      }
    }
  }, [activeCell])

  const projectStatusLabelMap = new Map(projectStatusOptions.map((o) => [o.value, o.label]))
  const memberNameMap = new Map(visitMembers.map((m) => [m.id, m.fullName]))

  const getInitialValue = (visit: ExcelVisitRecord, field: EditableField): string => {
    switch (field) {
      case 'clientName':
        return visit.lead?.name ?? ''
      case 'clientPhone':
        return visit.lead?.phone ?? ''
      case 'scheduledAt':
        return toDatetimeLocalValue(visit.scheduledAt)
      case 'location':
        return visit.location || visit.lead?.location || ''
      case 'projectSqft':
        return visit.projectSqft != null ? String(visit.projectSqft) : ''
      case 'projectStatus':
        return visit.projectStatus ?? 'NONE'
      case 'visitFee':
        return visit.visitFee != null ? String(visit.visitFee) : '0'
      case 'assignedToId':
        return visit.assignedTo?.id ?? 'UNASSIGNED'
      case 'status':
        return visit.status
      case 'potentialFollowUpAt':
        return toDateInputValue(visit.potentialFollowUpAt)
      case 'notes':
        return visit.notes ?? ''
    }
  }

  const formatDisplayValue = (visit: ExcelVisitRecord, field: EditableField, raw: string): string => {
    if (!raw || raw === 'NONE' || raw === 'UNASSIGNED') {
      if (field === 'assignedToId') return 'Unassigned'
      if (field === 'projectStatus') return 'None'
      return '—'
    }
    if (field === 'status') return formatVisitStatusLabel(raw)
    if (field === 'projectStatus') return projectStatusLabelMap.get(raw) ?? raw
    if (field === 'assignedToId') {
      return memberNameMap.get(raw) ?? visit.assignedTo?.fullName ?? raw
    }
    if (field === 'scheduledAt') {
      const d = new Date(raw)
      return Number.isNaN(d.getTime()) ? raw : d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
    }
    if (field === 'potentialFollowUpAt') {
      const d = new Date(`${raw}T09:00:00`)
      return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString('en-US', { dateStyle: 'medium' })
    }
    return raw
  }

  const startEditing = (visit: ExcelVisitRecord, field: EditableField) => {
    const permission = canInlineEditVisitRecord({
      isAdmin,
      isJrCrm,
      isVisitDepartment,
      leadStage: visit.lead?.stage,
      leadSubStatus: visit.lead?.subStatus,
    })

    if (!permission.allowed) {
      toast.error(permission.reason || 'This row is locked.')
      return
    }

    setActiveCell({ visitId: visit.id, field })
    setDraftValue(getInitialValue(visit, field))
  }

  const requestConfirmation = (visit: ExcelVisitRecord, field: EditableField, nextValue: string) => {
    const originalValue = getInitialValue(visit, field)
    setActiveCell(null)

    if (nextValue === originalValue) {
      return
    }

    if (field === 'status' && nextValue === 'COMPLETED' && !canCompleteVisit) {
      toast.error('Jr. CRM cannot mark a visit as Completed. Only Visit Team or Admin can complete visits.')
      return
    }

    setPendingConfirm({
      visit,
      field,
      oldDisplayValue: formatDisplayValue(visit, field, originalValue),
      newValue: nextValue,
      newDisplayValue: formatDisplayValue(visit, field, nextValue),
      rescheduleDate: '',
      cancellationReason: '',
      potentialFollowUpDate: toDateInputValue(visit.potentialFollowUpAt),
    })
  }

  const executeConfirmedSave = async () => {
    if (!pendingConfirm) return
    const { visit, field, newValue, rescheduleDate, cancellationReason, potentialFollowUpDate } = pendingConfirm

    if (field === 'status' && newValue === 'RESCHEDULED') {
      if (!rescheduleDate || Number.isNaN(new Date(rescheduleDate).getTime())) {
        toast.error('Please select a new visit date & time to reschedule.')
        return
      }
    }

    if (field === 'status' && newValue === 'CANCELLED') {
      if (!cancellationReason.trim()) {
        toast.error('Please enter a cancellation reason.')
        return
      }
    }

    if (field === 'status' && newValue === 'POTENTIAL') {
      if (!potentialFollowUpDate || Number.isNaN(new Date(`${potentialFollowUpDate}T09:00:00`).getTime())) {
        toast.error('Please select a follow-up date for Potential status.')
        return
      }
    }

    const payload: Record<string, unknown> = {}
    if (field === 'scheduledAt') {
      const parsed = new Date(newValue)
      if (Number.isNaN(parsed.getTime())) {
        toast.error('Invalid date/time')
        return
      }
      payload.scheduledAt = parsed.toISOString()
    } else if (field === 'projectSqft') {
      payload.projectSqft = newValue.trim() === '' ? null : Number(newValue)
    } else if (field === 'visitFee') {
      payload.visitFee = newValue.trim() === '' ? 0 : Number(newValue)
    } else if (field === 'projectStatus') {
      payload.projectStatus = newValue === 'NONE' ? null : nextValueOrNull(newValue)
    } else if (field === 'assignedToId') {
      payload.assignedToId = newValue === 'UNASSIGNED' ? null : newValue
    } else if (field === 'potentialFollowUpAt') {
      if (newValue.trim() === '') {
        payload.potentialFollowUpAt = null
      } else {
        const parsed = new Date(`${newValue}T09:00:00`)
        if (Number.isNaN(parsed.getTime())) {
          toast.error('Invalid follow-up date')
          return
        }
        payload.potentialFollowUpAt = parsed.toISOString()
      }
    } else if (field === 'status') {
      payload.status = newValue
      if (newValue === 'RESCHEDULED') {
        payload.scheduledAt = new Date(rescheduleDate).toISOString()
      }
      if (newValue === 'CANCELLED') {
        payload.cancellationReason = cancellationReason.trim()
      }
      if (newValue === 'POTENTIAL') {
        payload.potentialFollowUpAt = new Date(`${potentialFollowUpDate}T09:00:00`).toISOString()
      }
    } else {
      payload[field] = newValue
    }

    const cellKey = `${visit.id}:${field}`
    setConfirmSaving(true)
    setSavingCellKey(cellKey)

    try {
      const response = await fetch(`/api/visit-schedule/${visit.id}/inline`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok || !result?.success) {
        throw new Error(result?.error || 'Failed to save change')
      }

      const updated = result.data
      onVisitUpdated(visit.id, {
        scheduledAt: updated.scheduledAt,
        potentialFollowUpAt: updated.potentialFollowUpAt ?? null,
        location: updated.location,
        projectSqft: updated.projectSqft,
        projectStatus: updated.projectStatus,
        visitFee: updated.visitFee,
        status: updated.status,
        notes: updated.notes,
        assignedTo: updated.assignedTo,
        lead: {
          ...visit.lead,
          name: updated.lead?.name ?? visit.lead.name,
          phone: updated.lead?.phone ?? visit.lead.phone,
          location: updated.lead?.location ?? visit.lead.location,
          stage: updated.lead?.stage ?? visit.lead.stage,
          subStatus: updated.lead?.subStatus ?? visit.lead.subStatus,
        },
      })
      toast.success('Updated successfully')
      setPendingConfirm(null)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save change'
      toast.error(message)
    } finally {
      setConfirmSaving(false)
      setSavingCellKey((prev) => (prev === cellKey ? null : prev))
    }
  }

  const handleKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    visit: ExcelVisitRecord,
    field: EditableField,
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setActiveCell(null)
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      requestConfirmation(visit, field, draftValue)
    }
  }

  const visibleStatusOptions = VISIT_STATUS_OPTIONS.filter(
    (opt) => opt.value !== 'COMPLETED' || canCompleteVisit,
  )

  return (
    <>
      <div className="w-full overflow-x-auto touch-pan-x">
        <Table className="w-full min-w-[1520px] border-collapse text-xs">
          <TableHeader>
            <TableRow className="bg-muted/70 hover:bg-muted/70">
              <TableHead className="sticky left-0 z-20 bg-muted/95 backdrop-blur-sm border-r border-border/60 font-semibold w-[170px] min-w-[150px]">
                Client Name
              </TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[130px]">Phone</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[175px]">Scheduled</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[180px]">Location</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[85px]">Sqft</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[150px]">Project Status</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[95px]">Visit Fee</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[165px]">Assigned To</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[135px]">Status</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[155px]">Follow-up Date</TableHead>
              <TableHead className="border-r border-border/60 font-semibold w-[190px]">Notes</TableHead>
              <TableHead className="text-right font-semibold w-[175px]">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <TableRow key={idx}>
                  {Array.from({ length: 12 }).map((__, cellIdx) => (
                    <TableCell key={cellIdx} className="h-10 border-r border-border/40 bg-muted/30 animate-pulse" />
                  ))}
                </TableRow>
              ))
            ) : visits.length > 0 ? (
              visits.map((visit) => {
                const leadHref = `${leadHrefPrefix}/${visit.lead.id}`
                const permission = canInlineEditVisitRecord({
                  isAdmin,
                  isJrCrm,
                  isVisitDepartment,
                  leadStage: visit.lead?.stage,
                  leadSubStatus: visit.lead?.subStatus,
                })
                const rowEditable = permission.allowed
                const cadApproved = hasReachedCadApproved(visit.lead?.stage, visit.lead?.subStatus)

                const isEditing = (field: EditableField) =>
                  activeCell?.visitId === visit.id && activeCell?.field === field
                const isSaving = (field: EditableField) => savingCellKey === `${visit.id}:${field}`

                const cellBaseClass = cn(
                  'border-r border-border/50 p-1.5 align-middle transition-colors',
                  rowEditable ? 'hover:bg-primary/5 cursor-text' : 'bg-muted/20 cursor-not-allowed',
                )

                const memberOptions = [...visitMembers]
                if (visit.assignedTo && !memberOptions.some((m) => m.id === visit.assignedTo?.id)) {
                  memberOptions.unshift({
                    id: visit.assignedTo.id,
                    fullName: visit.assignedTo.fullName,
                    email: visit.assignedTo.email,
                  })
                }

                const isPotential = visit.status === 'POTENTIAL'
                const followUpDue = isPotentialFollowUpDue(visit)
                const isHighlighted = highlightVisitId === visit.id

                return (
                  <TableRow
                    key={visit.id}
                    ref={isHighlighted ? highlightedRowRef : undefined}
                    className={cn(
                      'hover:bg-muted/20',
                      followUpDue &&
                        'bg-amber-50/90 hover:bg-amber-100/70 dark:bg-amber-950/35 dark:hover:bg-amber-950/50 border-l-4 border-l-amber-500',
                      !followUpDue && isPotential && 'bg-violet-50/40 dark:bg-violet-950/15',
                      isHighlighted && 'ring-2 ring-inset ring-primary',
                    )}
                  >
                    {/* Client Name */}
                    <TableCell
                      className={cn(
                        cellBaseClass,
                        'sticky left-0 z-10',
                        followUpDue
                          ? 'bg-amber-50 dark:bg-amber-950/80'
                          : isPotential
                            ? 'bg-violet-50/95 dark:bg-violet-950/60'
                            : 'bg-card',
                      )}
                      title={rowEditable ? 'Click to edit client name' : permission.reason}
                      onClick={() => !isEditing('clientName') && startEditing(visit, 'clientName')}
                    >
                      {isEditing('clientName') ? (
                        <Input
                          ref={inputRef}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'clientName', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'clientName')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="font-medium text-foreground truncate max-w-[140px]">
                            {visit.lead?.name || 'Unknown'}
                          </span>
                          {isSaving('clientName') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Phone */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit phone' : permission.reason}
                      onClick={() => !isEditing('clientPhone') && startEditing(visit, 'clientPhone')}
                    >
                      {isEditing('clientPhone') ? (
                        <Input
                          ref={inputRef}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'clientPhone', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'clientPhone')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="text-muted-foreground truncate max-w-[110px]">
                            {visit.lead?.phone || '—'}
                          </span>
                          {isSaving('clientPhone') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Scheduled */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit date & time' : permission.reason}
                      onClick={() => !isEditing('scheduledAt') && startEditing(visit, 'scheduledAt')}
                    >
                      {isEditing('scheduledAt') ? (
                        <Input
                          ref={inputRef}
                          type="datetime-local"
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'scheduledAt', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'scheduledAt')}
                          className="h-7 px-1.5 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="whitespace-nowrap">
                            {new Date(visit.scheduledAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}{' '}
                            <span className="text-muted-foreground">
                              {new Date(visit.scheduledAt).toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                          {isSaving('scheduledAt') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Location */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit location' : permission.reason}
                      onClick={() => !isEditing('location') && startEditing(visit, 'location')}
                    >
                      {isEditing('location') ? (
                        <Input
                          ref={inputRef}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'location', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'location')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="truncate max-w-[160px]">
                            {visit.location || visit.lead?.location || '—'}
                          </span>
                          {isSaving('location') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Sqft */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit sqft' : permission.reason}
                      onClick={() => !isEditing('projectSqft') && startEditing(visit, 'projectSqft')}
                    >
                      {isEditing('projectSqft') ? (
                        <Input
                          ref={inputRef}
                          type="number"
                          min={0}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'projectSqft', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'projectSqft')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span>{visit.projectSqft != null ? visit.projectSqft : '—'}</span>
                          {isSaving('projectSqft') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Project Status */}
                    <TableCell
                      className={cn(cellBaseClass, rowEditable && 'cursor-pointer')}
                      title={rowEditable ? 'Click to select project status' : permission.reason}
                      onClick={() => !isEditing('projectStatus') && startEditing(visit, 'projectStatus')}
                    >
                      {isEditing('projectStatus') ? (
                        <Select
                          open
                          value={draftValue}
                          onValueChange={(val) => requestConfirmation(visit, 'projectStatus', val)}
                          onOpenChange={(open) => {
                            if (!open) setActiveCell(null)
                          }}
                        >
                          <SelectTrigger className="h-7 text-xs px-2">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NONE">None</SelectItem>
                            {projectStatusOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="truncate max-w-[130px]">
                            {visit.projectStatus
                              ? (projectStatusLabelMap.get(visit.projectStatus) ?? visit.projectStatus)
                              : '—'}
                          </span>
                          {isSaving('projectStatus') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Visit Fee */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit visit fee' : permission.reason}
                      onClick={() => !isEditing('visitFee') && startEditing(visit, 'visitFee')}
                    >
                      {isEditing('visitFee') ? (
                        <Input
                          ref={inputRef}
                          type="number"
                          min={0}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'visitFee', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'visitFee')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span>{visit.visitFee != null ? visit.visitFee : 0}</span>
                          {isSaving('visitFee') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Assigned To */}
                    <TableCell
                      className={cn(cellBaseClass, rowEditable && 'cursor-pointer')}
                      title={rowEditable ? 'Click to assign visit member' : permission.reason}
                      onClick={() => !isEditing('assignedToId') && startEditing(visit, 'assignedToId')}
                    >
                      {isEditing('assignedToId') ? (
                        <Select
                          open
                          value={draftValue}
                          onValueChange={(val) => requestConfirmation(visit, 'assignedToId', val)}
                          onOpenChange={(open) => {
                            if (!open) setActiveCell(null)
                          }}
                        >
                          <SelectTrigger className="h-7 text-xs px-2">
                            <SelectValue placeholder="Unassigned" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="UNASSIGNED">Unassigned</SelectItem>
                            {memberOptions.map((member) => (
                              <SelectItem key={member.id} value={member.id}>
                                {member.fullName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="truncate max-w-[140px]">
                            {visit.assignedTo?.fullName || (
                              <span className="text-muted-foreground">Unassigned</span>
                            )}
                          </span>
                          {isSaving('assignedToId') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Status */}
                    <TableCell
                      className={cn(cellBaseClass, rowEditable && 'cursor-pointer')}
                      title={
                        rowEditable
                          ? 'Click to change status (Rescheduled / Potential / Cancelled)'
                          : permission.reason
                      }
                      onClick={() => !isEditing('status') && startEditing(visit, 'status')}
                    >
                      {isEditing('status') ? (
                        <Select
                          open
                          value={draftValue}
                          onValueChange={(val) => requestConfirmation(visit, 'status', val)}
                          onOpenChange={(open) => {
                            if (!open) setActiveCell(null)
                          }}
                        >
                          <SelectTrigger className="h-7 text-xs px-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {visibleStatusOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                              STATUS_BADGE_CLASSES[visit.status] ?? 'bg-muted text-foreground',
                            )}
                          >
                            {followUpDue ? (
                              <BellRing className="h-3 w-3 animate-pulse text-amber-600 dark:text-amber-300" />
                            ) : null}
                            {formatVisitStatusLabel(visit.status)}
                          </span>
                          {isSaving('status') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Potential Follow-up Date */}
                    <TableCell
                      className={cellBaseClass}
                      title={
                        rowEditable
                          ? 'Click to set follow-up call date'
                          : permission.reason
                      }
                      onClick={() =>
                        !isEditing('potentialFollowUpAt') &&
                        startEditing(visit, 'potentialFollowUpAt')
                      }
                    >
                      {isEditing('potentialFollowUpAt') ? (
                        <Input
                          ref={inputRef}
                          type="date"
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() =>
                            requestConfirmation(visit, 'potentialFollowUpAt', draftValue)
                          }
                          onKeyDown={(e) =>
                            handleKeyDown(e, visit, 'potentialFollowUpAt')
                          }
                          className="h-7 px-1.5 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          {visit.potentialFollowUpAt ? (
                            <span
                              className={cn(
                                'whitespace-nowrap text-xs',
                                followUpDue
                                  ? 'font-semibold text-rose-700 dark:text-rose-300'
                                  : 'text-foreground',
                              )}
                            >
                              {new Date(visit.potentialFollowUpAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                              {followUpDue ? ' • Overdue' : ''}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              {isPotential ? 'Set date…' : '—'}
                            </span>
                          )}
                          {isSaving('potentialFollowUpAt') ? (
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                          ) : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Notes */}
                    <TableCell
                      className={cellBaseClass}
                      title={rowEditable ? 'Click to edit notes' : permission.reason}
                      onClick={() => !isEditing('notes') && startEditing(visit, 'notes')}
                    >
                      {isEditing('notes') ? (
                        <Input
                          ref={inputRef}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => requestConfirmation(visit, 'notes', draftValue)}
                          onKeyDown={(e) => handleKeyDown(e, visit, 'notes')}
                          className="h-7 px-2 text-xs"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1 px-1">
                          <span className="truncate max-w-[170px] text-muted-foreground">
                            {visit.notes || '—'}
                          </span>
                          {isSaving('notes') ? <Loader2 className="h-3 w-3 animate-spin shrink-0" /> : null}
                        </div>
                      )}
                    </TableCell>

                    {/* Action / Lock / Overdue Alert */}
                    <TableCell className="text-right p-1.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {followUpDue && rowEditable ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 px-2 text-[11px] gap-1 animate-pulse"
                            onClick={() => startEditing(visit, 'status')}
                            title="Follow-up date reached! Update visit status now."
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Action
                          </Button>
                        ) : null}
                        {!rowEditable && cadApproved ? (
                          <span
                            className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                            title={permission.reason}
                          >
                            <Lock className="h-2.5 w-2.5" />
                            CAD Approved
                          </span>
                        ) : null}
                        {canOpenEditDialog && onOpenEditDialog ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => onOpenEditDialog(visit)}
                          >
                            Modal
                          </Button>
                        ) : null}
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" asChild>
                          <Link href={leadHref}>View</Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={12} className="p-6 text-center text-sm text-muted-foreground">
                  No visits found for this filter.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* 2nd Confirmation & Status Requirements Dialog */}
      <Dialog open={Boolean(pendingConfirm)} onOpenChange={(open) => !open && !confirmSaving && setPendingConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Visit Update</DialogTitle>
            <DialogDescription>
              {pendingConfirm
                ? `Are you sure you want to update ${FIELD_LABELS[pendingConfirm.field]} for ${pendingConfirm.visit.lead?.name || 'this client'}?`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {pendingConfirm ? (
            <div className="space-y-4 py-1 text-sm">
              <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1">
                <p className="text-xs text-muted-foreground">
                  Field: <span className="font-medium text-foreground">{FIELD_LABELS[pendingConfirm.field]}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  From: <span className="font-medium text-foreground">{pendingConfirm.oldDisplayValue}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  To: <span className="font-semibold text-primary">{pendingConfirm.newDisplayValue}</span>
                </p>
              </div>

              {pendingConfirm.field === 'status' && pendingConfirm.newValue === 'RESCHEDULED' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-reschedule-date">
                    New Visit Date &amp; Time <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="confirm-reschedule-date"
                    type="datetime-local"
                    value={pendingConfirm.rescheduleDate}
                    onChange={(e) =>
                      setPendingConfirm((prev) =>
                        prev ? { ...prev, rescheduleDate: e.target.value } : null,
                      )
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    A confirmed new visit date is required to reschedule.
                  </p>
                </div>
              ) : null}

              {pendingConfirm.field === 'status' && pendingConfirm.newValue === 'CANCELLED' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-cancel-reason">
                    Cancellation Reason <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="confirm-cancel-reason"
                    rows={3}
                    placeholder="Enter the reason for cancelling this visit..."
                    value={pendingConfirm.cancellationReason}
                    onChange={(e) =>
                      setPendingConfirm((prev) =>
                        prev ? { ...prev, cancellationReason: e.target.value } : null,
                      )
                    }
                  />
                </div>
              ) : null}

              {pendingConfirm.field === 'status' && pendingConfirm.newValue === 'POTENTIAL' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-potential-followup">
                    Follow-up Call Date <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="confirm-potential-followup"
                    type="date"
                    value={pendingConfirm.potentialFollowUpDate}
                    onChange={(e) =>
                      setPendingConfirm((prev) =>
                        prev ? { ...prev, potentialFollowUpDate: e.target.value } : null,
                      )
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    You will be alerted on this date to follow up and confirm the visit.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={confirmSaving}
              onClick={() => setPendingConfirm(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                confirmSaving ||
                !pendingConfirm ||
                (pendingConfirm.field === 'status' &&
                  pendingConfirm.newValue === 'RESCHEDULED' &&
                  !pendingConfirm.rescheduleDate) ||
                (pendingConfirm.field === 'status' &&
                  pendingConfirm.newValue === 'CANCELLED' &&
                  !pendingConfirm.cancellationReason.trim()) ||
                (pendingConfirm.field === 'status' &&
                  pendingConfirm.newValue === 'POTENTIAL' &&
                  !pendingConfirm.potentialFollowUpDate)
              }
              onClick={() => void executeConfirmedSave()}
            >
              {confirmSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Yes, Save Change
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function nextValueOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}
