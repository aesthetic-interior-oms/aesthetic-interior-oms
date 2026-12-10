'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { BellRing, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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

const EDITABLE_FIELDS_ORDER: EditableField[] = [
  'clientName',
  'clientPhone',
  'scheduledAt',
  'location',
  'projectSqft',
  'projectStatus',
  'visitFee',
  'assignedToId',
  'status',
  'potentialFollowUpAt',
  'notes',
]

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
  const inputRef = useRef<HTMLInputElement | null>(null)
  const highlightedRowRef = useRef<HTMLTableRowElement | null>(null)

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

  const commitCell = async (
    visit: ExcelVisitRecord,
    field: EditableField,
    nextValue: string,
    moveDirection?: 'next' | 'prev' | 'down',
  ) => {
    const originalValue = getInitialValue(visit, field)
    setActiveCell(null)

    if (nextValue === originalValue) {
      if (moveDirection) moveFocus(visit.id, field, moveDirection)
      return
    }

    const cellKey = `${visit.id}:${field}`
    setSavingCellKey(cellKey)

    const payload: Record<string, unknown> = {}
    if (field === 'scheduledAt') {
      const parsed = new Date(nextValue)
      if (Number.isNaN(parsed.getTime())) {
        toast.error('Invalid date/time')
        setSavingCellKey(null)
        return
      }
      payload.scheduledAt = parsed.toISOString()
    } else if (field === 'projectSqft') {
      payload.projectSqft = nextValue.trim() === '' ? null : Number(nextValue)
    } else if (field === 'visitFee') {
      payload.visitFee = nextValue.trim() === '' ? 0 : Number(nextValue)
    } else if (field === 'projectStatus') {
      payload.projectStatus = nextValue === 'NONE' ? null : nextValue
    } else if (field === 'assignedToId') {
      payload.assignedToId = nextValue === 'UNASSIGNED' ? null : nextValue
    } else if (field === 'potentialFollowUpAt') {
      if (nextValue.trim() === '') {
        payload.potentialFollowUpAt = null
      } else {
        const parsed = new Date(`${nextValue}T09:00:00`)
        if (Number.isNaN(parsed.getTime())) {
          toast.error('Invalid follow-up date')
          setSavingCellKey(null)
          return
        }
        payload.potentialFollowUpAt = parsed.toISOString()
      }
    } else {
      payload[field] = nextValue
    }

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
      const updatedVisit: ExcelVisitRecord = {
        ...visit,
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
      }
      onVisitUpdated(visit.id, updatedVisit)

      if (field === 'status' && nextValue === 'RESCHEDULED') {
        toast.success('Marked Rescheduled — pick the new date & time')
        setActiveCell({ visitId: visit.id, field: 'scheduledAt' })
        setDraftValue(toDatetimeLocalValue(updatedVisit.scheduledAt))
      } else if (field === 'status' && nextValue === 'POTENTIAL') {
        toast.success('Marked Potential — set a follow-up call date')
        setActiveCell({ visitId: visit.id, field: 'potentialFollowUpAt' })
        setDraftValue(toDateInputValue(updatedVisit.potentialFollowUpAt))
      } else {
        toast.success('Saved')
        if (moveDirection) moveFocus(visit.id, field, moveDirection)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save change'
      toast.error(message)
    } finally {
      setSavingCellKey((prev) => (prev === cellKey ? null : prev))
    }
  }

  const moveFocus = (
    currentVisitId: string,
    currentField: EditableField,
    direction: 'next' | 'prev' | 'down',
  ) => {
    const rowIdx = visits.findIndex((v) => v.id === currentVisitId)
    if (rowIdx === -1) return

    if (direction === 'down') {
      const nextVisit = visits[rowIdx + 1]
      if (nextVisit) startEditing(nextVisit, currentField)
      return
    }

    const fieldIdx = EDITABLE_FIELDS_ORDER.indexOf(currentField)
    if (direction === 'next') {
      if (fieldIdx < EDITABLE_FIELDS_ORDER.length - 1) {
        startEditing(visits[rowIdx], EDITABLE_FIELDS_ORDER[fieldIdx + 1])
      } else if (visits[rowIdx + 1]) {
        startEditing(visits[rowIdx + 1], EDITABLE_FIELDS_ORDER[0])
      }
    } else if (direction === 'prev') {
      if (fieldIdx > 0) {
        startEditing(visits[rowIdx], EDITABLE_FIELDS_ORDER[fieldIdx - 1])
      } else if (visits[rowIdx - 1]) {
        startEditing(visits[rowIdx - 1], EDITABLE_FIELDS_ORDER[EDITABLE_FIELDS_ORDER.length - 1])
      }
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
    if (e.key === 'Enter') {
      e.preventDefault()
      void commitCell(visit, field, draftValue, 'down')
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      void commitCell(visit, field, draftValue, e.shiftKey ? 'prev' : 'next')
    }
  }

  const projectStatusLabelMap = new Map(projectStatusOptions.map((o) => [o.value, o.label]))

  return (
    <div className="w-full overflow-x-auto touch-pan-x">
      <Table className="w-full min-w-[1490px] border-collapse text-xs">
        <TableHeader>
          <TableRow className="bg-muted/70 hover:bg-muted/70">
            <TableHead className="sticky left-0 z-20 bg-muted/95 backdrop-blur-sm border-r border-border/60 font-semibold w-[170px] min-w-[150px]">Client Name</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[130px]">Phone</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[175px]">Scheduled</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[180px]">Location</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[85px]">Sqft</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[150px]">Project Status</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[95px]">Visit Fee</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[165px]">Assigned To</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[130px]">Status</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[145px]">Follow-up Date</TableHead>
            <TableHead className="border-r border-border/60 font-semibold w-[190px]">Notes</TableHead>
            <TableHead className="text-right font-semibold w-[135px]">Action</TableHead>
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
                        onBlur={() => void commitCell(visit, 'clientName', draftValue)}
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
                        onBlur={() => void commitCell(visit, 'clientPhone', draftValue)}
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
                        onBlur={() => void commitCell(visit, 'scheduledAt', draftValue)}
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
                        onBlur={() => void commitCell(visit, 'location', draftValue)}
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
                        onBlur={() => void commitCell(visit, 'projectSqft', draftValue)}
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
                        onValueChange={(val) => void commitCell(visit, 'projectStatus', val)}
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
                        onBlur={() => void commitCell(visit, 'visitFee', draftValue)}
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
                        onValueChange={(val) => void commitCell(visit, 'assignedToId', val)}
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
                    title={rowEditable ? 'Click to change status (Rescheduled / Potential / Cancelled)' : permission.reason}
                    onClick={() => !isEditing('status') && startEditing(visit, 'status')}
                  >
                    {isEditing('status') ? (
                      <Select
                        open
                        value={draftValue}
                        onValueChange={(val) => void commitCell(visit, 'status', val)}
                        onOpenChange={(open) => {
                          if (!open) setActiveCell(null)
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs px-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {VISIT_STATUS_OPTIONS.map((opt) => (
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
                          {followUpDue ? <BellRing className="h-3 w-3 animate-pulse text-amber-600 dark:text-amber-300" /> : null}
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
                          void commitCell(visit, 'potentialFollowUpAt', draftValue)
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
                                ? 'font-semibold text-amber-700 dark:text-amber-300'
                                : 'text-foreground',
                            )}
                          >
                            {new Date(visit.potentialFollowUpAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                            {followUpDue ? ' (Due)' : ''}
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
                        onBlur={() => void commitCell(visit, 'notes', draftValue)}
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

                  {/* Action / Lock */}
                  <TableCell className="text-right p-1.5">
                    <div className="flex items-center justify-end gap-1.5">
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
  )
}
