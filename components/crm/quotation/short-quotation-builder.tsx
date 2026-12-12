'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  CopyCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GripVertical,
  History,
  Loader2,
  Plus,
  Save,
  SaveAll,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from '@/components/ui/sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CollapsibleCard } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import {
  copyFloorToClipboard,
  copyAreaToClipboard,
  copyItemToClipboard,
  useQuotationClipboard,
  getQuotationClipboard,
  type QuotationClipboardFloor,
  type QuotationClipboardArea,
  type QuotationClipboardItem,
} from '@/lib/quotation-clipboard'
import { QuotationClipboardBanner } from '@/components/crm/quotation/quotation-clipboard-banner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { searchShortQuotationNames } from '@/lib/short-quotation-names'
import {
  parseShortQuotationFile,
  type ParsedShortQuotationResult,
} from '@/lib/short-quotation-importer'
import { ShortQuotationDocument } from '@/components/crm/quotation/pdf/ShortQuotationDocument'
import { downloadPdfFromDocument } from '@/components/crm/quotation/pdf/pdf-download'
import { buildDefaultShortQuotationContent, DEFAULT_SHORT_TERMS } from '@/lib/short-quotation-default'
import {
  buildShortQuotationSummary,
  normalizeShortLine,
  normalizeShortQuotationContent,
  todayShortQuotationDate,
} from '@/lib/short-quotation-calculations'
import { isShortQuotationContent } from '@/lib/quotation-document'
import { getExpiryMonthPickerValue, resolveQuotationExpiryDate } from '@/lib/quotation-expiry'
import { buildShortPreviewUrl, publishShortPreview } from '@/lib/short-quotation-preview-sync'
import {
  loadPlaygroundShortDraft,
  savePlaygroundShortDraft,
} from '@/lib/quotation-playground-storage'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ShortQuotationItemPicker, type PickedCatalogItem, type PickedBundle } from '@/components/crm/quotation/short-quotation-item-picker'
import { listQuotationTemplates } from '@/lib/quotation-templates'
import type {
  ShortQuotationContent,
  ShortQuotationFloor,
  ShortQuotationLine,
  ShortQuotationPackage,
  ShortQuotationRoom,
} from '@/lib/short-quotation-types'

type ShortQuotationBuilderProps = {
  leadId: string
  leadName: string
  leadLocation: string | null
  leadSubStatus: string | null
  mode?: 'lead' | 'playground'
  onDraftSaved?: () => void
}

type DraftPayload = {
  quotationType: string
  projectSqft: number | null
  content: ShortQuotationContent
  grandTotal: number
  status: 'DRAFT' | 'FINALIZED'
}

type DraftResponse = {
  draft: DraftPayload | null
  defaultDraft: DraftPayload | null
  documentType?: 'short' | 'detail'
  canEdit: boolean
}

const SHORT_QUOTATION_PACKAGES: ShortQuotationPackage[] = ['PLATINUM', 'PREMIUM', 'LUXURY', 'MIX']

function copyShortQuotationToPackage(
  content: ShortQuotationContent,
  packageTier: ShortQuotationPackage,
): ShortQuotationContent {
  return normalizeShortQuotationContent({
    ...content,
    packageTier,
    floors: content.floors.map((floor) => ({ ...floor })),
    rooms: content.rooms.map((room) => ({
      ...room,
      lines: room.lines.map((line) => ({ ...line })),
    })),
    footerNotes: [...content.footerNotes],
  })
}

function generateShortQuotationCode(packageTier: ShortQuotationPackage) {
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
  return `SQ-${packageTier.slice(0, 3)}-${datePart}-${timePart}-${randomPart}`
}

function formatShortDownloadDateTime(value: string | undefined) {
  if (!value) return 'Not downloaded yet'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

function findFirstShortQuotationIssue(content: ShortQuotationContent) {
  return content.rooms
    .flatMap((room) => room.lines.map((line) => ({ room, line })))
    .find(({ line }) => {
      if (line.isLumpSum) {
        return (line.total ?? 0) <= 0
      }
      if ((line.unitPrice ?? 0) > 0 && (line.quantitySqft ?? 0) <= 0) {
        return false // Case 1: Unit price only is allowed
      }
      return (line.quantitySqft ?? 0) <= 0 || (line.unitPrice ?? 0) <= 0
    })
}

function scrollToQuotationIssue(elementId: string) {
  document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

export function ShortQuotationBuilder({
  leadId,
  leadName,
  leadLocation,
  leadSubStatus,
  mode = 'lead',
  onDraftSaved,
}: ShortQuotationBuilderProps) {
  const isPlayground = mode === 'playground'
  const previewContext = isPlayground ? 'playground' : 'lead'
  const previewContextId = isPlayground ? 'playground' : leadId
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingAllPackages, setSavingAllPackages] = useState(false)
  const [startingWork, setStartingWork] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [content, setContent] = useState<ShortQuotationContent | null>(null)
  const [selectedPackageTier, setSelectedPackageTier] = useState<ShortQuotationPackage>('PREMIUM')
  const [generatingPdf, setGeneratingPdf] = useState(false)

  // Catalog item picker state
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerRoomId, setPickerRoomId] = useState<string | null>(null)
  const [pickerCatalogKey, setPickerCatalogKey] = useState('ceiling-curtain')
  const [fullTemplates, setFullTemplates] = useState<Array<Record<string, unknown>>>([])
  const catalogs = useMemo(() => {
    if (fullTemplates.length) {
      return fullTemplates.map((template) => ({ key: template.key as string, name: template.name as string }))
    }
    return listQuotationTemplates().map((t) => ({ key: t.key, name: t.name }))
  }, [fullTemplates])

  // ─── Version management state ────────────────────────────────────────────────
  // "Active version" tracking: null = working on the live base draft; string = draftKey of a named version
  const [activeVersionKey, setActiveVersionKey] = useState<string | null>(null)

  // Versions list dialog
  type VersionSummary = {
    id: string
    draftKey: string
    versionTitle: string
    documentType: string
    packageTier: string | null
    quotationType: string
    grandTotal: number
    sqft: number | null
    updatedAt: string
  }
  const [versionsDialogOpen, setVersionsDialogOpen] = useState(false)
  const [versionsList, setVersionsList] = useState<VersionSummary[]>([])
  const [loadingVersions, setLoadingVersions] = useState(false)

  // "Save As" dialog
  const [saveAsDialogOpen, setSaveAsDialogOpen] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')
  const [savingAs, setSavingAs] = useState(false)

  // "Save version" (saving updates to an already-loaded named version)
  const [savingVersion, setSavingVersion] = useState(false)
  const [deletingVersionKey, setDeletingVersionKey] = useState<string | null>(null)
  const skipNextAutoLoadRef = useRef(false)

  // "Import Excel / CSV" dialog
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [importFileName, setImportFileName] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [parsedImport, setParsedImport] = useState<ParsedShortQuotationResult | null>(null)
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace')
  const [importingFile, setImportingFile] = useState(false)

  const handleImportFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setImportingFile(true)
    setImportError(null)
    setImportFileName(file.name)
    try {
      const buffer = await file.arrayBuffer()
      const parsed = parseShortQuotationFile(buffer)
      if (parsed.stats.itemCount === 0) {
        throw new Error('No quotation items were found in this file.')
      }
      setParsedImport(parsed)
    } catch (error) {
      setParsedImport(null)
      setImportError(
        error instanceof Error ? error.message : 'Failed to parse the uploaded file.',
      )
    } finally {
      setImportingFile(false)
      event.target.value = ''
    }
  }

  const handleApplyImport = () => {
    if (!parsedImport) return
    setContent((prev) => {
      const base =
        prev ??
        buildDefaultShortQuotationContent({
          clientName: leadName,
          clientAddress: leadLocation,
          packageTier: selectedPackageTier,
        })

      if (importMode === 'append') {
        const baseFloorOrder = base.floors.length
        const appendedFloors = parsedImport.floors.map((f, idx) => ({
          ...f,
          sortOrder: baseFloorOrder + idx,
        }))
        return normalizeShortQuotationContent({
          ...base,
          floors: [...base.floors, ...appendedFloors],
          rooms: [...base.rooms, ...parsedImport.rooms],
          footerNotes:
            parsedImport.footerNotes.length > 0
              ? [...base.footerNotes, ...parsedImport.footerNotes]
              : base.footerNotes,
        })
      }

      return normalizeShortQuotationContent({
        ...base,
        packageTier: parsedImport.packageTier ?? base.packageTier,
        quotationDate: parsedImport.quotationDate ?? base.quotationDate,
        clientName: parsedImport.clientName ?? base.clientName,
        clientAddress: parsedImport.clientAddress ?? base.clientAddress,
        subject: parsedImport.subject ?? base.subject,
        introLetter: parsedImport.introLetter ?? base.introLetter,
        floors: parsedImport.floors,
        rooms: parsedImport.rooms,
        footerNotes:
          parsedImport.footerNotes.length > 0 ? parsedImport.footerNotes : base.footerNotes,
      })
    })
    toast.success(
      `Imported ${parsedImport.stats.floorCount} floor(s), ${parsedImport.stats.roomCount} room(s), and ${parsedImport.stats.itemCount} item(s). Remember to save!`,
    )
    setImportDialogOpen(false)
    setParsedImport(null)
    setImportFileName(null)
    setImportError(null)
  }


  const { clipboard } = useQuotationClipboard()
  const [collapsedFloorIds, setCollapsedFloorIds] = useState<Set<string>>(new Set())
  const [collapsedRoomIds, setCollapsedRoomIds] = useState<Set<string>>(new Set())

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const toggleFloorCollapse = (floorId: string) => {
    setCollapsedFloorIds((prev) => {
      const next = new Set(prev)
      if (next.has(floorId)) next.delete(floorId)
      else next.add(floorId)
      return next
    })
  }

  const toggleRoomCollapse = (roomId: string) => {
    setCollapsedRoomIds((prev) => {
      const next = new Set(prev)
      if (next.has(roomId)) next.delete(roomId)
      else next.add(roomId)
      return next
    })
  }

  const reorderFloors = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    updateContent((prev) => {
      const currentFloors = [...prev.floors].sort((a, b) => a.sortOrder - b.sortOrder)
      const oldIndex = currentFloors.findIndex((f) => f.id === active.id)
      const newIndex = currentFloors.findIndex((f) => f.id === over.id)
      if (oldIndex === -1 || newIndex === -1) return prev
      const reordered = arrayMove(currentFloors, oldIndex, newIndex).map((floor, i) => ({
        ...floor,
        sortOrder: i + 1,
      }))
      return { ...prev, floors: reordered }
    })
  }

  const reorderRoomLines = (roomId: string, event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) => {
        if (room.id !== roomId) return room
        const oldIndex = room.lines.findIndex((line) => line.id === active.id)
        const newIndex = room.lines.findIndex((line) => line.id === over.id)
        if (oldIndex < 0 || newIndex < 0) return room
        return { ...room, lines: arrayMove(room.lines, oldIndex, newIndex) }
      }),
    }))
  }

  const reorderRooms = (floorId: string, event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    updateContent((prev) => {
      const floorRooms = prev.rooms
        .filter((room) => room.floorId === floorId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      const oldIndex = floorRooms.findIndex((room) => room.id === active.id)
      const newIndex = floorRooms.findIndex((room) => room.id === over.id)
      if (oldIndex < 0 || newIndex < 0) return prev
      const reordered = arrayMove(floorRooms, oldIndex, newIndex).map((room, i) => ({
        ...room,
        sortOrder: i + 1,
      }))
      const otherRooms = prev.rooms.filter((room) => room.floorId !== floorId)
      return { ...prev, rooms: [...otherRooms, ...reordered] }
    })
  }

  const handleCopyShortFloor = (floor: ShortQuotationFloor, rooms: ShortQuotationRoom[]) => {
    const areasPayload = rooms.map((room) => ({
      name: room.name || 'Room',
      lines: (room.lines || []).map((l: ShortQuotationLine) => ({
        description: l.name,
        materials: '',
        unit: l.isLumpSum ? 'ls' : 'sqft',
        rate: l.unitPrice ?? 0,
        quantity: l.quantitySqft ?? 0,
        amount: l.total || 0,
        included: l.included !== false,
        isLumpSum: l.isLumpSum,
        unitPriceLabel: l.unitPriceLabel,
        catalogItemId: l.catalogItemId,
        catalogTemplateKey: l.catalogTemplateKey,
      })),
    }))
    copyFloorToClipboard(
      { name: floor.name || 'Floor' },
      areasPayload,
      { leadId, leadTitle: leadName },
    )
    const totalItems = areasPayload.reduce((sum, a) => sum + a.lines.length, 0)
    toast.success(`Copied floor "${floor.name || 'Floor'}" with ${totalItems} item(s)`)
  }

  const handleCopyShortRoom = (room: ShortQuotationRoom) => {
    const linesPayload = (room.lines || []).map((l: ShortQuotationLine) => ({
      description: l.name,
      materials: '',
      unit: l.isLumpSum ? 'ls' : 'sqft',
      rate: l.unitPrice ?? 0,
      quantity: l.quantitySqft ?? 0,
      amount: l.total || 0,
      included: l.included !== false,
      isLumpSum: l.isLumpSum,
      unitPriceLabel: l.unitPriceLabel,
      catalogItemId: l.catalogItemId,
      catalogTemplateKey: l.catalogTemplateKey,
    }))
    copyAreaToClipboard(
      { name: room.name || 'Room' },
      linesPayload,
      { leadId, leadTitle: leadName },
    )
    toast.success(`Copied room "${room.name || 'Room'}" with ${linesPayload.length} item(s)`)
  }

  const handleCopyShortLine = (line: ShortQuotationLine) => {
    copyItemToClipboard(
      {
        description: line.name,
        materials: '',
        unit: line.isLumpSum ? 'ls' : 'sqft',
        rate: line.unitPrice ?? 0,
        quantity: line.quantitySqft ?? 0,
        amount: line.total || 0,
        included: line.included !== false,
        isLumpSum: line.isLumpSum,
        unitPriceLabel: line.unitPriceLabel,
      },
      { leadId, leadTitle: leadName },
    )
    toast.success(`Copied item "${line.name || 'Item'}"`)
  }

  const handlePasteShortFloor = () => {
    const cb = getQuotationClipboard()
    if (!cb || cb.type !== 'floor') return
    const floorData = cb.data as QuotationClipboardFloor
    updateContent((prev) => {
      const newFloorId = crypto.randomUUID()
      const newFloor: ShortQuotationFloor = {
        id: newFloorId,
        name: floorData.name ? `${floorData.name} (Copy)` : 'New Floor',
        sortOrder: prev.floors.length + 1,
      }
      const newRooms: ShortQuotationRoom[] = floorData.areas.map((areaData, idx) => ({
        id: crypto.randomUUID(),
        floorId: newFloorId,
        name: areaData.name || 'Room',
        sortOrder: idx + 1,
        lines: (areaData.lines || []).map((lineData) => ({
          id: crypto.randomUUID(),
          name: lineData.description || 'Item',
          quantitySqft: lineData.quantity || null,
          unitPrice: lineData.rate || null,
          total: lineData.amount || 0,
          isLumpSum: lineData.isLumpSum ?? (lineData.unit === 'ls'),
          included: lineData.included !== false,
          unitPriceLabel: lineData.unitPriceLabel,
        })),
      }))
      return {
        ...prev,
        floors: [...prev.floors, newFloor],
        rooms: [...prev.rooms, ...newRooms],
      }
    })
    toast.success(`Pasted floor "${floorData.name}" with ${cb.itemCount} item(s)`)
  }

  const handlePasteShortRoom = (floorId: string) => {
    const cb = getQuotationClipboard()
    if (!cb || cb.type !== 'area') return
    const areaData = cb.data as QuotationClipboardArea
    updateContent((prev) => {
      const floorRooms = prev.rooms.filter((r) => r.floorId === floorId)
      const newRoom: ShortQuotationRoom = {
        id: crypto.randomUUID(),
        floorId,
        name: areaData.name ? `${areaData.name} (Copy)` : 'New Room',
        sortOrder: floorRooms.length + 1,
        lines: (areaData.lines || []).map((lineData) => ({
          id: crypto.randomUUID(),
          name: lineData.description || 'Item',
          quantitySqft: lineData.quantity || null,
          unitPrice: lineData.rate || null,
          total: lineData.amount || 0,
          isLumpSum: lineData.isLumpSum ?? (lineData.unit === 'ls'),
          included: lineData.included !== false,
          unitPriceLabel: lineData.unitPriceLabel,
        })),
      }
      return {
        ...prev,
        rooms: [...prev.rooms, newRoom],
      }
    })
    toast.success(`Pasted room "${areaData.name}" with ${cb.itemCount} item(s) into floor`)
  }

  const handlePasteShortItem = (roomId: string) => {
    const cb = getQuotationClipboard()
    if (!cb || cb.type !== 'item') return
    const itemData = cb.data as QuotationClipboardItem
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) => {
        if (room.id !== roomId) return room
        const newLine: ShortQuotationLine = {
          id: crypto.randomUUID(),
          name: itemData.description || 'Item',
          quantitySqft: itemData.quantity || null,
          unitPrice: itemData.rate || null,
          total: itemData.amount || 0,
          isLumpSum: itemData.isLumpSum ?? (itemData.unit === 'ls'),
          included: itemData.included !== false,
          unitPriceLabel: itemData.unitPriceLabel,
        }
        return { ...room, lines: [...room.lines, newLine] }
      }),
    }))
    toast.success(`Pasted item "${itemData.description}" into room`)
  }

  const loadDraft = useCallback(async (targetPackageTier?: ShortQuotationPackage) => {
    const activeTier = targetPackageTier ?? selectedPackageTier
    setLoading(true)
    try {
      if (isPlayground) {
        const stored = loadPlaygroundShortDraft(activeTier)
        if (stored) {
          setContent(copyShortQuotationToPackage(stored, activeTier))
        } else {
          setContent(
            buildDefaultShortQuotationContent({
              clientName: leadName,
              clientAddress: leadLocation,
              packageTier: activeTier,
            }),
          )
        }
        // Load templates for catalog picker in playground too
        try {
          const tmplRes = await fetch('/api/quotation/templates', { cache: 'no-store' })
          const tmplPayload = await tmplRes.json()
          const loaded = tmplPayload.data?.fullTemplates ?? tmplPayload.data?.templates
          if (tmplRes.ok && tmplPayload?.success && Array.isArray(loaded)) {
            setFullTemplates(loaded)
          }
        } catch { /* ignore template fetch errors */ }
        setCanEdit(true)
        return
      }

      const response = await fetch(
        `/api/lead/${leadId}/quotation-draft?documentType=short&packageTier=${activeTier}`,
        { cache: 'no-store' },
      )
      const payload = await response.json()
      if (!response.ok || !payload?.success || !payload?.data) {
        throw new Error(payload?.error ?? 'Failed to load quotation')
      }

      const data = payload.data as DraftResponse & { fullTemplates?: Array<Record<string, unknown>> }
      setCanEdit(Boolean(data.canEdit))

      if (Array.isArray(data.fullTemplates)) {
        setFullTemplates(data.fullTemplates)
      } else {
        try {
          const tmplRes = await fetch('/api/quotation/templates', { cache: 'no-store' })
          const tmplPayload = await tmplRes.json()
          const loaded = tmplPayload.data?.fullTemplates ?? tmplPayload.data?.templates
          if (tmplRes.ok && tmplPayload?.success && Array.isArray(loaded)) {
            setFullTemplates(loaded)
          }
        } catch { /* ignore template fetch errors */ }
      }

      const draftContent = data.draft?.content
      const defaultContent = data.defaultDraft?.content

      if (draftContent && isShortQuotationContent(draftContent)) {
        setContent(copyShortQuotationToPackage(draftContent, activeTier))
      } else if (defaultContent && isShortQuotationContent(defaultContent)) {
        setContent(copyShortQuotationToPackage(defaultContent, activeTier))
      } else {
        setContent(
          buildDefaultShortQuotationContent({
            clientName: leadName,
            clientAddress: leadLocation,
            packageTier: activeTier,
          }),
        )
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load short quotation')
      setContent(null)
    } finally {
      setLoading(false)
    }
  }, [isPlayground, leadId, leadName, leadLocation, selectedPackageTier])

  useEffect(() => {
    if (skipNextAutoLoadRef.current) {
      skipNextAutoLoadRef.current = false
      return
    }
    void loadDraft()
  }, [loadDraft])

  const summary = useMemo(() => {
    if (!content) return null
    return buildShortQuotationSummary(content)
  }, [content])

  const sortedFloors = useMemo(() => {
    if (!content || !Array.isArray(content.floors)) return []
    return [...content.floors].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [content])

  const isAllCollapsed = useMemo(() => {
    if (sortedFloors.length === 0) return false
    return sortedFloors.every((f) => collapsedFloorIds.has(f.id))
  }, [sortedFloors, collapsedFloorIds])

  const toggleCollapseAll = () => {
    if (isAllCollapsed) {
      setCollapsedFloorIds(new Set())
      setCollapsedRoomIds(new Set())
    } else {
      setCollapsedFloorIds(new Set(sortedFloors.map((f) => f.id)))
      const allRoomIds = (content?.rooms ?? []).map((r) => r.id)
      setCollapsedRoomIds(new Set(allRoomIds))
    }
  }

  const updateContent = (updater: (prev: ShortQuotationContent) => ShortQuotationContent) => {
    setContent((prev) => (prev ? normalizeShortQuotationContent(updater(prev)) : prev))
  }

  const [activeFloorId, setActiveFloorId] = useState<string | null>(null)
  const visibleFloorRatios = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    if (!content || content.floors.length === 0) {
      setActiveFloorId(null)
      return
    }
    setActiveFloorId((current) => {
      if (current && content.floors.some((f) => f.id === current)) return current
      return content.floors[0]?.id ?? null
    })
  }, [content])

  useEffect(() => {
    if (!content || content.floors.length === 0) return

    visibleFloorRatios.current.clear()
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const floorId = entry.target.getAttribute('data-floor-id')
          if (!floorId) return
          if (entry.isIntersecting) {
            visibleFloorRatios.current.set(floorId, entry.intersectionRatio)
          } else {
            visibleFloorRatios.current.delete(floorId)
          }
        })

        const mostVisibleFloor = [...visibleFloorRatios.current.entries()]
          .sort((a, b) => b[1] - a[1])[0]?.[0]
        if (mostVisibleFloor) setActiveFloorId(mostVisibleFloor)
      },
      { root: null, rootMargin: '-18% 0px -55% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
    )

    content.floors.forEach((floor) => {
      const element = document.getElementById(`short-quotation-floor-${floor.id}`)
      if (element) observer.observe(element)
    })

    return () => observer.disconnect()
  }, [content])

  useEffect(() => {
    if (!content) return
    const timer = window.setTimeout(() => {
      publishShortPreview({
        updatedAt: new Date().toISOString(),
        context: previewContext,
        contextId: previewContextId,
        packageTier: selectedPackageTier,
        draftKey: activeVersionKey ?? undefined,
        content,
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [content, previewContext, previewContextId, selectedPackageTier, activeVersionKey])

  // Autocomplete state for client name
  const [nameQuery, setNameQuery] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)

  useEffect(() => {
    // initialize query from content
    setNameQuery(content?.clientName ?? '')
  }, [content?.clientName])

  useEffect(() => {
    if (!showSuggestions) return
    setSuggestions(searchShortQuotationNames(nameQuery, 10))
  }, [nameQuery, showSuggestions])

  const persistShortQuotationContent = useCallback(async (contentToSave: ShortQuotationContent) => {
    const response = await fetch(`/api/lead/${leadId}/quotation-draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documentType: 'short',
        quotationType: contentToSave.packageTier,
        content: contentToSave,
        status: 'DRAFT',
      }),
    })
    const payload = await response.json()
    if (!response.ok || !payload?.success) {
      throw new Error(payload?.error ?? 'Failed to save quotation')
    }
  }, [leadId])

  const saveDraft = useCallback(async (options?: { syncAllPackages?: boolean }) => {
    if (!content || !canEdit) return
    const normalized = copyShortQuotationToPackage(content, selectedPackageTier)
    const firstMissingLine = findFirstShortQuotationIssue(normalized)
    if (firstMissingLine) {
      const issue = firstMissingLine.line.isLumpSum
        ? 'Package item total price is missing.'
        : (firstMissingLine.line.quantitySqft ?? 0) <= 0
          ? 'Qty/SFT is missing for this item.'
          : 'Unit price is missing for this item.'
      toast.error(issue)
      scrollToQuotationIssue(`short-line-${firstMissingLine.line.id}`)
      return
    }

    const syncAllPackages = Boolean(options?.syncAllPackages)
    if (syncAllPackages) {
      setSavingAllPackages(true)
    } else {
      setSaving(true)
    }

    try {
      if (isPlayground) {
        const packagesToSave = syncAllPackages ? SHORT_QUOTATION_PACKAGES : [selectedPackageTier]
        packagesToSave.forEach((packageTier) => savePlaygroundShortDraft(copyShortQuotationToPackage(normalized, packageTier)))
        setContent(normalized)
        toast.success(syncAllPackages ? 'Saved the same quotation to all packages' : 'Saved to browser (playground only)')
        return
      }

      const packagesToSave = syncAllPackages ? SHORT_QUOTATION_PACKAGES : [selectedPackageTier]
      for (const packageTier of packagesToSave) {
        const contentForPackage = {
          ...copyShortQuotationToPackage(normalized, packageTier),
          versionTitle: undefined,
        }
        await persistShortQuotationContent(contentForPackage)
      }
      if (!activeVersionKey) {
        setContent({ ...normalized, versionTitle: undefined })
      }
      const tierTitle = selectedPackageTier.charAt(0) + selectedPackageTier.slice(1).toLowerCase()
      toast.success(syncAllPackages ? 'Same quotation saved for Platinum, Premium, and Luxury' : `${tierTitle} short quotation saved`)
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save quotation')
    } finally {
      setSaving(false)
      setSavingAllPackages(false)
    }
  }, [canEdit, content, isPlayground, persistShortQuotationContent, onDraftSaved, selectedPackageTier, activeVersionKey])

  // ─── Version: Load versions list ─────────────────────────────────────────────
  const loadVersionsList = useCallback(async () => {
    if (isPlayground) return
    setLoadingVersions(true)
    try {
      const res = await fetch(`/api/lead/${leadId}/quotation-versions`, { cache: 'no-store' })
      const payload = await res.json()
      if (res.ok && payload?.success && Array.isArray(payload.data?.versions)) {
        // Show only short quotation versions in this builder
        setVersionsList(payload.data.versions.filter((v: { documentType: string }) => v.documentType === 'short'))
      }
    } catch { /* ignore */ }
    finally { setLoadingVersions(false) }
  }, [isPlayground, leadId])

  const openVersionsDialog = () => {
    setVersionsDialogOpen(true)
    void loadVersionsList()
  }

  // ─── Version: Load a named version into the editor ───────────────────────────
  const loadVersion = async (version: { draftKey: string; versionTitle: string }) => {
    setVersionsDialogOpen(false)
    setLoading(true)
    try {
      const res = await fetch(
        `/api/lead/${leadId}/quotation-versions?draftKey=${encodeURIComponent(version.draftKey)}`,
        { cache: 'no-store' },
      )
      const payload = await res.json()
      if (!res.ok || !payload?.success || !payload.data?.draft) {
        throw new Error(payload?.error ?? 'Failed to load version')
      }
      const draftContent = payload.data.draft.content
      if (draftContent && isShortQuotationContent(draftContent)) {
        const targetTier = SHORT_QUOTATION_PACKAGES.includes(draftContent.packageTier)
          ? draftContent.packageTier
          : selectedPackageTier
        const normalizedLoaded = copyShortQuotationToPackage(draftContent, targetTier)
        normalizedLoaded.versionTitle = version.versionTitle
        if (targetTier !== selectedPackageTier) {
          skipNextAutoLoadRef.current = true
          setSelectedPackageTier(targetTier)
        }
        setContent(normalizedLoaded)
        setActiveVersionKey(version.draftKey)
        toast.success(`Loaded version: "${version.versionTitle}"`)
      } else {
        toast.error('Version content could not be parsed as short quotation.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load version')
    } finally {
      setLoading(false)
    }
  }

  // ─── Version: Create a New Blank Version (starts from blank template) ────────
  const [newVersionDialogOpen, setNewVersionDialogOpen] = useState(false)
  const [newVersionName, setNewVersionName] = useState('')
  const [newVersionPackage, setNewVersionPackage] = useState<ShortQuotationPackage>('PREMIUM')
  const [creatingBlankVersion, setCreatingBlankVersion] = useState(false)

  const handleCreateBlankVersion = async () => {
    const trimmedName = newVersionName.trim()
    if (!trimmedName || !canEdit) return
    setCreatingBlankVersion(true)
    try {
      const blankContent = buildDefaultShortQuotationContent({
        clientName: leadName,
        clientAddress: leadLocation,
        packageTier: newVersionPackage,
      })
      blankContent.versionTitle = trimmedName
      const res = await fetch(`/api/lead/${leadId}/quotation-versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionTitle: trimmedName,
          documentType: 'short',
          quotationType: newVersionPackage,
          content: blankContent,
        }),
      })
      const payload = await res.json()
      if (!res.ok || !payload?.success) {
        if (payload?.error === 'DUPLICATE_NAME') {
          toast.error(payload.message ?? 'A version with that name already exists. Please choose a different name.')
        } else {
          throw new Error(payload?.error ?? 'Failed to create new version')
        }
        return
      }
      if (newVersionPackage !== selectedPackageTier) {
        skipNextAutoLoadRef.current = true
        setSelectedPackageTier(newVersionPackage)
      }
      setActiveVersionKey(payload.data.draftKey)
      setContent(blankContent)
      setNewVersionDialogOpen(false)
      setNewVersionName('')
      setVersionsDialogOpen(false)
      toast.success(`Created new version "${trimmedName}" from blank template`)
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create version')
    } finally {
      setCreatingBlankVersion(false)
    }
  }

  // ─── Version: Save As (create a new named version) ───────────────────────────
  const handleSaveAs = async () => {
    const trimmedName = saveAsName.trim()
    if (!content || !canEdit || !trimmedName) return
    setSavingAs(true)
    try {
      const normalized = {
        ...copyShortQuotationToPackage(content, selectedPackageTier),
        versionTitle: trimmedName,
      }
      const res = await fetch(`/api/lead/${leadId}/quotation-versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionTitle: trimmedName,
          documentType: 'short',
          quotationType: selectedPackageTier,
          content: normalized,
        }),
      })
      const payload = await res.json()
      if (!res.ok || !payload?.success) {
        if (payload?.error === 'DUPLICATE_NAME') {
          toast.error(payload.message ?? 'A version with that name already exists.')
        } else {
          throw new Error(payload?.error ?? 'Failed to save version')
        }
        return
      }
      setContent(normalized)
      setActiveVersionKey(payload.data.draftKey)
      setSaveAsDialogOpen(false)
      setSaveAsName('')
      toast.success(`Version "${trimmedName}" saved`)
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save version')
    } finally {
      setSavingAs(false)
    }
  }

  // ─── Version: Save (update an already-open named version) ────────────────────
  const handleSaveVersion = useCallback(async () => {
    if (!content || !canEdit || !activeVersionKey) return
    setSavingVersion(true)
    try {
      const normalized = copyShortQuotationToPackage(content, selectedPackageTier)
      const res = await fetch(`/api/lead/${leadId}/quotation-versions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draftKey: activeVersionKey,
          documentType: 'short',
          quotationType: selectedPackageTier,
          content: normalized,
        }),
      })
      const payload = await res.json()
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'Failed to update version')
      }
      toast.success('Version saved')
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save version')
    } finally {
      setSavingVersion(false)
    }
  }, [content, canEdit, activeVersionKey, leadId, selectedPackageTier, onDraftSaved])

  // ─── Version: Delete a named version ─────────────────────────────────────────
  const handleDeleteVersion = async (version: { draftKey: string; versionTitle: string }) => {
    if (!canEdit || isPlayground) return
    if (!window.confirm(`Delete quotation version "${version.versionTitle}"? This cannot be undone.`)) return
    setDeletingVersionKey(version.draftKey)
    try {
      const res = await fetch(
        `/api/lead/${leadId}/quotation-versions?draftKey=${encodeURIComponent(version.draftKey)}`,
        { method: 'DELETE' },
      )
      const payload = await res.json()
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'Failed to delete version')
      }
      setVersionsList((prev) => prev.filter((v) => v.draftKey !== version.draftKey))
      if (activeVersionKey === version.draftKey) {
        setActiveVersionKey(null)
        void loadDraft(selectedPackageTier)
      }
      toast.success(`Deleted version "${version.versionTitle}"`)
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete version')
    } finally {
      setDeletingVersionKey(null)
    }
  }

  // ─── Version: Re-enable a disabled line in a named version ───────────────────
  const enableLine = (roomId: string, lineId: string) => {
    updateLine(roomId, lineId, { included: true })
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (activeVersionKey) {
          if (!savingVersion) void handleSaveVersion()
        } else if (!saving && !savingAllPackages) {
          void saveDraft()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeVersionKey, saving, savingAllPackages, savingVersion, saveDraft, handleSaveVersion])

  const startWork = async () => {
    setStartingWork(true)
    try {
      const response = await fetch(`/api/lead/${leadId}/quotation-work/start`, { method: 'POST' })
      const payload = await response.json()
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error ?? 'Failed to start quotation work')
      }
      toast.success('Quotation work started')
      await loadDraft()
      onDraftSaved?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to start quotation work')
    } finally {
      setStartingWork(false)
    }
  }

  const addFloor = () => {
    updateContent((prev) => ({
      ...prev,
      floors: [
        ...prev.floors,
        {
          id: crypto.randomUUID(),
          name: '',
          sortOrder: prev.floors.length + 1,
        },
      ],
    }))
  }

  const addRoom = (floorId: string) => {
    updateContent((prev) => {
      const roomsOnFloor = prev.rooms.filter((room) => room.floorId === floorId)
      return {
        ...prev,
        rooms: [
          ...prev.rooms,
          {
            id: crypto.randomUUID(),
            floorId,
            name: '',
            sortOrder: roomsOnFloor.length + 1,
            lines: [],
          },
        ],
      }
    })
  }

  const removeFloor = (floorId: string) => {
    const itemCount = content?.rooms
      .filter((room) => room.floorId === floorId)
      .reduce((count, room) => count + room.lines.length, 0) ?? 0
    if (itemCount > 0 && !window.confirm(`This floor contains ${itemCount} item(s). Delete the floor and all of its items?`)) return

    updateContent((prev) => ({
      ...prev,
      floors: prev.floors
        .filter((floor) => floor.id !== floorId)
        .map((floor, index) => ({ ...floor, sortOrder: index + 1 })),
      rooms: prev.rooms.filter((room) => room.floorId !== floorId),
    }))
  }

  const removeRoom = (roomId: string) => {
    const itemCount = content?.rooms.find((room) => room.id === roomId)?.lines.length ?? 0
    if (itemCount > 0 && !window.confirm(`This room contains ${itemCount} item(s). Delete the room and all of its items?`)) return

    updateContent((prev) => {
      const room = prev.rooms.find((item) => item.id === roomId)
      if (!room) return prev

      const remainingRooms = prev.rooms.filter((item) => item.id !== roomId)
      let sortOrder = 0
      return {
        ...prev,
        rooms: remainingRooms.map((item) => {
          if (item.floorId !== room.floorId) return item
          sortOrder += 1
          return { ...item, sortOrder }
        }),
      }
    })
  }

  const addSqftLine = (roomId: string) => {
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === roomId
          ? {
              ...room,
              lines: [
                ...room.lines,
                {
                  id: crypto.randomUUID(),
                  name: '',
                  quantitySqft: 0,
                  unitPrice: 0,
                  total: 0,
                  isLumpSum: false,
                },
              ],
            }
          : room,
      ),
    }))
  }

  const addLumpSumLine = (roomId: string) => {
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === roomId
          ? {
              ...room,
              lines: [
                ...room.lines,
                {
                  id: crypto.randomUUID(),
                  name: '',
                  quantitySqft: null,
                  unitPrice: null,
                  unitPriceLabel: 'as per project design',
                  total: 0,
                  isLumpSum: true,
                },
              ],
            }
          : room,
      ),
    }))
  }

  const openPickerForRoom = (roomId: string) => {
    setPickerRoomId(roomId)
    setPickerOpen(true)
  }

  const handlePickCatalogItem = (picked: PickedCatalogItem) => {
    if (!pickerRoomId) return
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === pickerRoomId
          ? {
              ...room,
              lines: [
                ...room.lines,
                {
                  id: crypto.randomUUID(),
                  name: picked.name,
                  quantitySqft: null,
                  unitPrice: picked.unitPrice > 0 ? picked.unitPrice : null,
                  total: 0,
                  isLumpSum: false,
                  catalogItemId: picked.catalogItemId,
                  catalogTemplateKey: picked.catalogTemplateKey,
                  materials: picked.materials,
                },
              ],
            }
          : room,
      ),
    }))
    toast.success(`Added: ${picked.name}`)
  }

  const handlePickBundle = (picked: PickedBundle) => {
    if (!pickerRoomId) return
    const { bundle } = picked
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === pickerRoomId
          ? {
              ...room,
              lines: [
                ...room.lines,
                ...bundle.lines.map((bundleLine) => ({
                  id: crypto.randomUUID(),
                  name: bundleLine.name,
                  quantitySqft: null,
                  unitPrice: null,
                  total: 0,
                  isLumpSum: bundleLine.isLumpSum,
                  ...(bundleLine.unitPriceLabel ? { unitPriceLabel: bundleLine.unitPriceLabel } : {}),
                })),
              ],
            }
          : room,
      ),
    }))
    toast.success(`Added ${bundle.lines.length} items from "${bundle.name}"`)
  }

  const addFooterNote = () => {
    updateContent((prev) => ({
      ...prev,
      footerNotes: [...prev.footerNotes, ''],
    }))
  }

  const updateLine = (roomId: string, lineId: string, patch: Partial<ShortQuotationLine>) => {
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) => {
        if (room.id !== roomId) return room
        return {
          ...room,
          lines: room.lines.map((line) => {
            if (line.id !== lineId) return line
            return normalizeShortLine({ ...line, ...patch })
          }),
        }
      }),
    }))
  }

  const removeLine = (roomId: string, lineId: string) => {
    updateContent((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === roomId
          ? { ...room, lines: room.lines.filter((line) => line.id !== lineId) }
          : room,
      ),
    }))
  }

  const setPackageTier = (packageTier: ShortQuotationPackage) => {
    if (packageTier === selectedPackageTier && !activeVersionKey) return
    setActiveVersionKey(null)
    if (packageTier === selectedPackageTier) {
      void loadDraft(packageTier)
    } else {
      setSelectedPackageTier(packageTier)
    }
  }

  const canStartWork =
    !isPlayground &&
    (leadSubStatus === 'QUOTATION_ASSIGNED' || leadSubStatus === 'QUOTATION_CORRECTION')

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading short quotation...
        </CardContent>
      </Card>
    )
  }

  if (!content || !summary) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-destructive">
          {isPlayground
            ? 'Unable to load playground short quotation.'
            : 'Unable to load short quotation for this lead.'}
        </CardContent>
      </Card>
    )
  }

  const handleDownloadPdf = async (variant: 'quotation' | 'checklist' = 'quotation') => {
    if (!content) return
    setGeneratingPdf(true)
    try {
      const downloadedAt = new Date().toISOString()
      const contentForDownload = normalizeShortQuotationContent({
        ...content,
        quotationCode: generateShortQuotationCode(content.packageTier),
        downloadedAt,
      })

      if (isPlayground) {
        savePlaygroundShortDraft(contentForDownload)
      } else if (canEdit) {
        if (activeVersionKey) {
          const res = await fetch(`/api/lead/${leadId}/quotation-versions`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              draftKey: activeVersionKey,
              documentType: 'short',
              quotationType: contentForDownload.packageTier,
              content: contentForDownload,
            }),
          })
          const payload = await res.json()
          if (!res.ok || !payload?.success) {
            throw new Error(payload?.error ?? 'Failed to update version')
          }
        } else {
          await persistShortQuotationContent(contentForDownload)
        }
      }

      setContent(contentForDownload)
      publishShortPreview({
        updatedAt: downloadedAt,
        context: previewContext,
        contextId: previewContextId,
        packageTier: selectedPackageTier,
        draftKey: activeVersionKey ?? undefined,
        content: contentForDownload,
      })

      const safeClientName = (contentForDownload.clientName || 'Quotation').replace(/[^a-z0-9]/gi, '_').toLowerCase()
      const prefix = variant === 'checklist' ? 'Short_Checklist_PDF' : 'Short_Quotation'
      await downloadPdfFromDocument(
        <ShortQuotationDocument content={contentForDownload} variant={variant} />,
        `${prefix}_${safeClientName}_${contentForDownload.quotationCode}.pdf`,
      )
      toast.success(`${variant === 'checklist' ? 'Checklist PDF' : 'PDF'} downloaded with quotation code ${contentForDownload.quotationCode}`)
    } catch (error) {
      console.error('PDF generation error:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to generate PDF')
    } finally {
      setGeneratingPdf(false)
    }
  }

  const allRooms = Array.isArray(content?.rooms) ? content.rooms : []
  const taskbarFloorId = activeFloorId ?? sortedFloors.at(-1)?.id ?? null
  const taskbarRoomId = taskbarFloorId
    ? allRooms
        .filter((room) => room.floorId === taskbarFloorId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .at(-1)?.id ?? null
    : null
  const openLivePreviewTab = () => {
    if (content) {
      publishShortPreview({
        updatedAt: new Date().toISOString(),
        context: previewContext,
        contextId: previewContextId,
        packageTier: selectedPackageTier,
        draftKey: activeVersionKey ?? undefined,
        content,
      })
    }
    void window.open(
      buildShortPreviewUrl({
        context: previewContext,
        contextId: previewContextId,
        packageTier: selectedPackageTier,
        draftKey: activeVersionKey ?? undefined,
      }),
      '_blank',
      'noopener,noreferrer',
    )
  }
  const addTaskbarRoom = () => {
    if (!taskbarFloorId) {
      toast.error('Add a floor first')
      return
    }
    addRoom(taskbarFloorId)
  }
  const openTaskbarCatalogPicker = () => {
    if (!taskbarRoomId) {
      toast.error('Add a floor and room first')
      return
    }
    openPickerForRoom(taskbarRoomId)
  }

  return (
    <div className="space-y-5 pb-28 print:pb-0 short-quotation-root">
      <Card className="overflow-hidden border border-amber-100 bg-gradient-to-br from-amber-50 via-white to-orange-50 shadow-lg print:hidden">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-2xl text-amber-950">Short Quotation Studio</CardTitle>
              <p className="text-sm text-muted-foreground">
                Premium workspace for fast team editing — header, footer, rooms, prices, and totals stay organized.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeVersionKey ? (
                <div className="flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100/90 px-3 py-1 text-xs font-semibold text-amber-950 shadow-sm dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200">
                  <span>Version: {content.versionTitle || 'Custom Version'}</span>
                  <button
                    type="button"
                    onClick={() => { setActiveVersionKey(null); void loadDraft(); }}
                    className="ml-1 rounded px-1 text-amber-800 hover:bg-amber-200/80 hover:text-black dark:text-amber-300 dark:hover:bg-amber-900 font-bold cursor-pointer"
                    title="Switch back to main working draft"
                  >
                    ✕
                  </button>
                </div>
              ) : null}
              <Badge variant="outline">{content.packageTier}</Badge>
              {isPlayground ? (
                <Badge variant="secondary">Playground</Badge>
              ) : (
                <Badge variant="secondary">{formatLabel(leadSubStatus)}</Badge>
              )}
            </div>
          </div>

          {/* Package Tabs (Platinum, Premium, Luxury) - Always Enabled for Read-Only & Edit */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-200/60 pt-4 print:hidden">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-950">
                Package Tiers:
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                {SHORT_QUOTATION_PACKAGES.map((pkg) => {
                  const isActive = !activeVersionKey && pkg === selectedPackageTier
                  return (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => setPackageTier(pkg)}
                      className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-all cursor-pointer shadow-sm ${
                        isActive
                          ? 'border-amber-600 bg-amber-600 text-white shadow-md ring-2 ring-amber-400/40'
                          : 'border-slate-200 bg-white hover:bg-amber-50 text-slate-800'
                      }`}
                    >
                      {pkg.charAt(0) + pkg.slice(1).toLowerCase()}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 border-t border-amber-100 bg-background p-5 text-foreground md:p-6">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Package</p>
              <Select
                value={selectedPackageTier}
                onValueChange={(value) => setPackageTier(value as ShortQuotationPackage)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PLATINUM">Platinum</SelectItem>
                  <SelectItem value="PREMIUM">Premium</SelectItem>
                  <SelectItem value="LUXURY">Luxury</SelectItem>
                  <SelectItem value="MIX">Mix</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Quotation Date</p>
              <Input
                value={content.quotationDate}
                disabled={!canEdit}
                placeholder={todayShortQuotationDate()}
                onChange={(event) =>
                  updateContent((prev) => ({ ...prev, quotationDate: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-medium text-muted-foreground">Expiry Month</p>
                {content.expiryMonth ? (
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => updateContent((prev) => ({ ...prev, expiryMonth: undefined }))}
                    className="text-[10px] font-medium text-amber-700 hover:underline disabled:opacity-50"
                  >
                    Reset
                  </button>
                ) : null}
              </div>
              <Input
                type="month"
                value={getExpiryMonthPickerValue(content.quotationDate, content.expiryMonth)}
                disabled={!canEdit}
                onChange={(event) =>
                  updateContent((prev) => ({ ...prev, expiryMonth: event.target.value || undefined }))
                }
              />
              <p className="text-[10px] text-muted-foreground">
                Displays: {resolveQuotationExpiryDate(content.quotationDate, content.expiryMonth).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-')}
                {!content.expiryMonth ? ' (1 mo default)' : ''}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Grand Total</p>
              <p className="pt-2 text-lg font-semibold">
                {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(summary.grandTotal)}
              </p>
            </div>
          </div>

          <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm md:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/30">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Last Quotation Code</p>
              <p className="font-semibold text-slate-900 dark:text-slate-100">{content.quotationCode ?? 'Not downloaded yet'}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Last Download Time</p>
              <p className="font-semibold text-slate-900 dark:text-slate-100">{formatShortDownloadDateTime(content.downloadedAt)}</p>
            </div>
          </div>

          <CollapsibleCard title="Header details" defaultOpen={false} compact>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Client Name</p>
                <div className="relative">
                  <Input
                    value={nameQuery}
                    disabled={!canEdit}
                    onChange={(event) => {
                      const v = event.target.value
                      setNameQuery(v)
                      updateContent((prev) => ({ ...prev, clientName: v }))
                      setShowSuggestions(true)
                    }}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                    placeholder="Type to search or enter a custom name"
                  />
                  {showSuggestions && suggestions.length > 0 && (
                    <div className="absolute z-50 mt-1 max-h-48 w-full overflow-auto rounded-md border bg-white shadow-sm">
                      {suggestions.map((s) => (
                        <div
                          key={s}
                          className="cursor-pointer px-3 py-2 text-sm hover:bg-neutral-100"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setNameQuery(s)
                            updateContent((prev) => ({ ...prev, clientName: s }))
                            setShowSuggestions(false)
                          }}
                        >
                          {s}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Address</p>
                <Input
                  value={content.clientAddress}
                  disabled={!canEdit}
                  onChange={(event) =>
                    updateContent((prev) => ({ ...prev, clientAddress: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1 md:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">Subject</p>
                <Input
                  value={content.subject}
                  disabled={!canEdit}
                  onChange={(event) =>
                    updateContent((prev) => ({ ...prev, subject: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1 md:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">Intro Letter</p>
                <Textarea
                  rows={4}
                  value={content.introLetter}
                  disabled={!canEdit}
                  onChange={(event) =>
                    updateContent((prev) => ({ ...prev, introLetter: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1 md:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">Terms &amp; Conditions</p>
                <Textarea
                  rows={6}
                  value={content.terms ?? DEFAULT_SHORT_TERMS}
                  disabled={!canEdit}
                  onChange={(event) =>
                    updateContent((prev) => ({ ...prev, terms: event.target.value }))
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Format each line as &quot;Header Title: Description&quot; for bold headers in preview and PDF.
                </p>
              </div>
            </div>
          </CollapsibleCard>

          <CollapsibleCard title="Footer notes" defaultOpen={false} compact>
            {content.footerNotes.length === 0 ? (
              <p className="text-xs text-muted-foreground">No footer notes yet.</p>
            ) : (
              content.footerNotes.map((note, index) => (
                <div key={`footer-${index}`} className="flex gap-2">
                  <Input
                    value={note}
                    disabled={!canEdit}
                    onChange={(event) =>
                      updateContent((prev) => ({
                        ...prev,
                        footerNotes: prev.footerNotes.map((item, noteIndex) =>
                          noteIndex === index ? event.target.value : item,
                        ),
                      }))
                    }
                  />
                  {canEdit ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        updateContent((prev) => ({
                          ...prev,
                          footerNotes: prev.footerNotes.filter((_, noteIndex) => noteIndex !== index),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              ))
            )}
            {canEdit && (
              <Button type="button" size="sm" variant="outline" onClick={addFooterNote} className="mt-2">
                Add Note
              </Button>
            )}
          </CollapsibleCard>

          <div className="flex flex-wrap gap-2">
            {canStartWork ? (
              <Button type="button" disabled={startingWork} onClick={() => void startWork()}>
                {startingWork ? 'Starting...' : 'Start Work'}
              </Button>
            ) : null}
            <Button type="button" variant="outline" disabled={!canEdit} onClick={addFloor}>
              <Plus className="mr-2 h-4 w-4" />
              Add Floor
            </Button>
            {sortedFloors.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={toggleCollapseAll}
                title={isAllCollapsed ? 'Expand all floors and rooms' : 'Collapse all floors and rooms'}
              >
                <ChevronsUpDown className="mr-2 h-4 w-4" />
                {isAllCollapsed ? 'Expand All' : 'Collapse All'}
              </Button>
            )}
            {clipboard?.type === 'floor' && canEdit && (
              <Button
                type="button"
                variant="outline"
                className="border-emerald-500 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                onClick={handlePasteShortFloor}
                title={`Paste copied floor: ${clipboard.title}`}
              >
                <ClipboardPaste className="mr-2 h-4 w-4" />
                Paste Floor ({clipboard.title})
              </Button>
            )}

            {/* ── Save / Save As ── */}
            {activeVersionKey ? (
              <>
                <Button
                  type="button"
                  disabled={!canEdit || savingVersion}
                  onClick={() => void handleSaveVersion()}
                  title={`Save changes to the current version`}
                >
                  <Save className="mr-2 h-4 w-4" />
                  {savingVersion ? 'Saving Version...' : 'Save Version'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canEdit || saving || savingAllPackages}
                  onClick={() => void saveDraft()}
                  title="Also save changes to the base package draft"
                >
                  <Save className="mr-2 h-4 w-4" />
                  {saving ? 'Saving...' : `Save ${selectedPackageTier.charAt(0) + selectedPackageTier.slice(1).toLowerCase()}`}
                </Button>
              </>
            ) : (
              <Button type="button" disabled={!canEdit || saving || savingAllPackages} onClick={() => void saveDraft()}>
                <Save className="mr-2 h-4 w-4" />
                {saving ? 'Saving...' : `Save ${selectedPackageTier.charAt(0) + selectedPackageTier.slice(1).toLowerCase()}`}
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              disabled={!canEdit || saving || savingAllPackages}
              onClick={() => void saveDraft({ syncAllPackages: true })}
              title="Copy the current quotation data into Platinum, Premium, and Luxury. Use normal save after editing one package differently."
            >
              <CopyCheck className="mr-2 h-4 w-4" />
              {savingAllPackages ? 'Saving all...' : 'Save Same to All Packages'}
            </Button>

            {/* ── Save As (create a named version) ── */}
            {!isPlayground && canEdit ? (
              <Button
                type="button"
                variant="outline"
                disabled={saving || savingAllPackages || savingAs}
                onClick={() => { setSaveAsName(''); setSaveAsDialogOpen(true) }}
                title="Save a named copy of the current quotation state"
              >
                <SaveAll className="mr-2 h-4 w-4" />
                Save As Version
              </Button>
            ) : null}

            {/* ── Quotation Versions ── */}
            {!isPlayground ? (
              <Button
                type="button"
                variant="outline"
                onClick={openVersionsDialog}
                title="View and load saved quotation versions"
              >
                <History className="mr-2 h-4 w-4" />
                Quotation Versions
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setImportError(null)
                  setParsedImport(null)
                  setImportFileName(null)
                  setImportDialogOpen(true)
                }}
                title="Import floors, rooms, and items from an Excel (.xlsx/.xls) or CSV file"
              >
                <Upload className="mr-2 h-4 w-4" />
                Import Excel / CSV
              </Button>
            ) : null}

            <Button type="button" variant="secondary" onClick={openLivePreviewTab}>
              <ExternalLink className="mr-2 h-4 w-4" />
              Live Preview
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={generatingPdf}
              onClick={() => void handleDownloadPdf('checklist')}
              title="Download short quotation checklist PDF with blank unit price and total columns"
            >
              {generatingPdf ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Download className="mr-2 h-4 w-4" />
                  Checklist PDF
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={generatingPdf}
              onClick={() => void handleDownloadPdf('quotation')}
            >
              {generatingPdf ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating PDF...
                </>
              ) : (
                <>
                  <Download className="mr-2 h-4 w-4" />
                  Download PDF
                </>
              )}
            </Button>
            {!isPlayground ? (
              <Button type="button" variant="outline" asChild>
                <Link href="/quotation-team/my-work">Back to My Work</Link>
              </Button>
            ) : null}
          </div>

          {canEdit ? (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100">
              Use <span className="font-semibold">Save This Package</span> when Platinum, Premium, or Luxury needs separate row data. Use <span className="font-semibold">Save Same to All Packages</span> only when the current rows should be copied to every package.
            </p>
          ) : (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-100">
              <p className="font-semibold">⚠ Read-only — your changes are NOT being saved.</p>
              <p className="mt-1 text-xs">
                {canStartWork
                  ? 'Click "Start Work" above to enable editing and saving.'
                  : 'Only an assigned quotation team member can edit this draft while it is in Working or Correction status.'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="print:hidden space-y-4">
        <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={reorderFloors}>
          <SortableContext items={sortedFloors.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            {sortedFloors.map((floor) => {
              const floorRooms = allRooms
                .filter((room) => room.floorId === floor.id)
                .sort((a, b) => a.sortOrder - b.sortOrder)
              const floorSummary = summary?.floors?.find((item) => item.floor.id === floor.id)
              const isFloorCollapsed = collapsedFloorIds.has(floor.id)

              return (
                <SortableShortFloorCard
                  key={floor.id}
                  floor={floor}
                  floorRooms={floorRooms}
                  floorSummary={floorSummary}
                  isCollapsed={isFloorCollapsed}
                  toggleCollapse={() => toggleFloorCollapse(floor.id)}
                  canEdit={canEdit}
                  onUpdateFloorName={(name) =>
                    updateContent((prev) => ({
                      ...prev,
                      floors: prev.floors.map((item) =>
                        item.id === floor.id ? { ...item, name } : item,
                      ),
                    }))
                  }
                  onAddRoom={() => addRoom(floor.id)}
                  onRemoveFloor={() => removeFloor(floor.id)}
                  onCopyFloor={() => handleCopyShortFloor(floor, floorRooms)}
                  canPasteRoom={clipboard?.type === 'area' && canEdit}
                  onPasteRoom={() => handlePasteShortRoom(floor.id)}
                  clipboardTitle={clipboard?.title}
                >
                  <DndContext
                    sensors={dndSensors}
                    collisionDetection={closestCenter}
                    onDragEnd={(event) => reorderRooms(floor.id, event)}
                  >
                    <SortableContext
                      items={floorRooms.map((room) => room.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-3">
                        {floorRooms.map((room, roomIndex) => {
                          const roomSummary = floorSummary?.rooms.find((item) => item.room.id === room.id)
                          return (
                            <SortableRoomCard
                              key={room.id}
                              room={room}
                              roomIndex={roomIndex}
                              roomSummary={roomSummary}
                              canEdit={canEdit}
                              isCollapsed={collapsedRoomIds.has(room.id)}
                              toggleCollapse={() => toggleRoomCollapse(room.id)}
                              dndSensors={dndSensors}
                              updateContent={updateContent}
                              addSqftLine={addSqftLine}
                              addLumpSumLine={addLumpSumLine}
                              removeRoom={removeRoom}
                              openPickerForRoom={openPickerForRoom}
                              reorderRoomLines={reorderRoomLines}
                              updateLine={updateLine}
                              removeLine={removeLine}
                              onCopyRoom={() => handleCopyShortRoom(room)}
                              onCopyLine={handleCopyShortLine}
                              canPasteItem={clipboard?.type === 'item' && canEdit}
                              onPasteItem={() => handlePasteShortItem(room.id)}
                              clipboardTitle={clipboard?.title}
                            />
                          )
                        })}
                      </div>
                    </SortableContext>
                  </DndContext>
                </SortableShortFloorCard>
              )
            })}
          </SortableContext>
        </DndContext>
      </div>



      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 px-3 py-3 shadow-[0_-18px_45px_-28px_rgba(15,23,42,0.55)] backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={!canEdit} onClick={addFloor}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add Floor
          </Button>
          {clipboard?.type === 'floor' && canEdit && (
            <Button
              type="button"
              size="sm"
              variant="default"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={handlePasteShortFloor}
              title={`Paste copied floor: ${clipboard.title}`}
            >
              <ClipboardPaste className="mr-1.5 h-4 w-4" />
              Paste Floor ({clipboard.title})
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={!canEdit || !taskbarFloorId} onClick={addTaskbarRoom}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add Room
          </Button>
          {activeVersionKey ? (
            <Button type="button" size="sm" disabled={!canEdit || savingVersion} onClick={() => void handleSaveVersion()}>
              <Save className="mr-1.5 h-4 w-4" />
              {savingVersion ? 'Saving Version...' : 'Save Version'}
            </Button>
          ) : (
            <Button type="button" size="sm" disabled={!canEdit || saving || savingAllPackages} onClick={() => void saveDraft()}>
              <Save className="mr-1.5 h-4 w-4" />
              {saving ? 'Saving...' : `Save ${selectedPackageTier.charAt(0) + selectedPackageTier.slice(1).toLowerCase()}`}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={openLivePreviewTab}>
            <ExternalLink className="mr-1.5 h-4 w-4" />
            Live Preview
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={generatingPdf}
            onClick={() => void handleDownloadPdf('checklist')}
            title="Download short quotation checklist PDF with blank unit price and total columns"
          >
            {generatingPdf ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Download className="mr-1.5 h-4 w-4" />
                Checklist PDF
              </>
            )}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={generatingPdf} onClick={() => void handleDownloadPdf('quotation')}>
            {generatingPdf ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Generating PDF...
              </>
            ) : (
              <>
                <Download className="mr-1.5 h-4 w-4" />
                Download PDF
              </>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5"
            disabled={!canEdit || !taskbarRoomId}
            onClick={openTaskbarCatalogPicker}
            title="Add a saved catalog item or room bundle to the current room"
          >
            <BookOpen className="h-4 w-4" />
            Add from Catalog / Bundle
          </Button>
          {!isPlayground ? (
            <Button type="button" size="sm" variant="outline" asChild>
              <Link href="/quotation-team/my-work">Back to My Work</Link>
            </Button>
          ) : null}
          <span className="text-xs text-muted-foreground">Ctrl+S saves</span>
        </div>
      </div>


      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .short-quotation-root,
          .short-quotation-root * {
            visibility: visible;
          }
          .short-quotation-root {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>

      <ShortQuotationItemPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        catalogs={catalogs}
        fullTemplates={fullTemplates}
        catalogTemplateKey={pickerCatalogKey}
        onCatalogTemplateKeyChange={setPickerCatalogKey}
        onPickCatalogItem={handlePickCatalogItem}
        onPickBundle={handlePickBundle}
      />

      {/* ── Dialog: Import Excel / CSV ── */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Import Short Quotation (Excel / CSV)
            </DialogTitle>
            <DialogDescription>
              Upload an Excel (.xlsx, .xls) or CSV file with columns SL, NAME, QTY SFT, UNIT PRICE, TOTAL. Floors, rooms/areas, and products will be detected automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-4 bg-muted/20">
              <label htmlFor="short-quotation-import-input" className="text-xs font-semibold">
                Select Excel or CSV File
              </label>
              <Input
                id="short-quotation-import-input"
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={importingFile}
                onChange={(e) => void handleImportFileChange(e)}
                className="cursor-pointer bg-background"
              />
              {importFileName ? (
                <p className="text-xs text-muted-foreground">
                  Selected: <span className="font-medium text-foreground">{importFileName}</span>
                </p>
              ) : null}
            </div>

            {importingFile ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Parsing file...
              </div>
            ) : null}

            {importError ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {importError}
              </div>
            ) : null}

            {parsedImport ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{parsedImport.stats.floorCount} Floors</Badge>
                  <Badge variant="secondary">{parsedImport.stats.roomCount} Rooms</Badge>
                  <Badge variant="secondary">{parsedImport.stats.itemCount} Products</Badge>
                  <Badge variant="outline">
                    Parsed Total: ৳ {formatAmount(parsedImport.stats.computedTotal)}
                  </Badge>
                  {parsedImport.stats.fileGrandTotal !== null ? (
                    <Badge
                      variant={
                        Math.abs(parsedImport.stats.computedTotal - parsedImport.stats.fileGrandTotal) <= 5
                          ? 'default'
                          : 'destructive'
                      }
                    >
                      File Grand Total: ৳ {formatAmount(parsedImport.stats.fileGrandTotal)}
                    </Badge>
                  ) : null}
                </div>

                {(parsedImport.clientName || parsedImport.packageTier || parsedImport.quotationDate) ? (
                  <div className="rounded-md border bg-muted/20 p-2.5 text-xs space-y-0.5">
                    {parsedImport.clientName ? (
                      <p><span className="font-semibold">Client:</span> {parsedImport.clientName}</p>
                    ) : null}
                    {parsedImport.clientAddress ? (
                      <p><span className="font-semibold">Address:</span> {parsedImport.clientAddress}</p>
                    ) : null}
                    {parsedImport.quotationDate ? (
                      <p><span className="font-semibold">Date:</span> {parsedImport.quotationDate}</p>
                    ) : null}
                    {parsedImport.packageTier ? (
                      <p><span className="font-semibold">Package:</span> {parsedImport.packageTier}</p>
                    ) : null}
                  </div>
                ) : null}

                <div className="max-h-56 overflow-y-auto rounded-md border p-3 space-y-2 text-xs">
                  {parsedImport.floors.map((floor) => {
                    const floorRooms = parsedImport.rooms.filter((r) => r.floorId === floor.id)
                    return (
                      <div key={floor.id} className="space-y-1">
                        <p className="font-bold text-primary">{floor.name}</p>
                        <div className="pl-3 space-y-1">
                          {floorRooms.map((room) => (
                            <div key={room.id} className="flex items-center justify-between text-muted-foreground">
                              <span className="font-medium text-foreground">{room.name}</span>
                              <span>{room.lines.length} item(s)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="flex items-center gap-4 text-xs pt-1">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="short-import-mode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                    />
                    <span>Replace current quotation</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="short-import-mode"
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                    />
                    <span>Append floors &amp; rooms to current quotation</span>
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setImportDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!parsedImport}
              onClick={handleApplyImport}
            >
              Apply to Short Quotation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Save As Version ── */}
      <Dialog open={saveAsDialogOpen} onOpenChange={setSaveAsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save As New Quotation Version</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p className="text-xs text-muted-foreground">
              Enter a unique version name for this lead (e.g. &quot;Option B - Minimal&quot;, &quot;Client Review Draft&quot;).
              Any unchecked items will remain disabled in this version.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="save-as-name-input" className="text-xs font-semibold">Version Name</label>
              <Input
                id="save-as-name-input"
                autoFocus
                placeholder="e.g. Option B - Without False Ceiling"
                value={saveAsName}
                onChange={(e) => setSaveAsName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && saveAsName.trim() && !savingAs) {
                    void handleSaveAs()
                  }
                }}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={savingAs}
              onClick={() => setSaveAsDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!saveAsName.trim() || savingAs}
              onClick={() => void handleSaveAs()}
            >
              {savingAs ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Version'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Quotation Versions List ── */}
      <Dialog open={versionsDialogOpen} onOpenChange={setVersionsDialogOpen}>
        <DialogContent className="sm:max-w-3xl w-full max-h-[85vh] flex flex-col p-6 overflow-hidden">
          <DialogHeader className="pb-3 border-b pr-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <DialogTitle className="text-lg font-bold">Short Quotation Versions</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Select any saved quotation version to load and review in the studio.
                </DialogDescription>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0 h-8 text-xs font-medium"
                  onClick={() => {
                    setNewVersionName('')
                    setNewVersionDialogOpen(true)
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Version (Blank)
                </Button>
              ) : null}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-3 py-3 pr-1">
            {activeVersionKey ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-center gap-2 truncate">
                  <span className="font-semibold shrink-0">Currently editing:</span>
                  <span className="truncate font-bold">{content.versionTitle || activeVersionKey}</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 shrink-0 text-xs font-semibold text-amber-900 hover:bg-amber-200/60 dark:text-amber-200"
                  onClick={() => {
                    setActiveVersionKey(null)
                    void loadDraft()
                    setVersionsDialogOpen(false)
                  }}
                >
                  Switch to Main Working Draft
                </Button>
              </div>
            ) : null}

            {loadingVersions ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading saved versions...
              </div>
            ) : versionsList.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No named versions saved yet.</p>
                <p className="mt-1 text-xs">
                  Click &quot;Save As Version&quot; in the studio toolbar to snapshot your current quotation as a version.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {versionsList.map((ver) => {
                  const isCurrent = activeVersionKey === ver.draftKey
                  return (
                    <div
                      key={ver.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors ${
                        isCurrent
                          ? 'border-amber-300 bg-amber-50/70 shadow-xs dark:border-amber-800 dark:bg-amber-950/30'
                          : 'border-border bg-card hover:border-muted-foreground/30 hover:bg-muted/30'
                      }`}
                    >
                      {/* Left info */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-foreground truncate max-w-[280px]" title={ver.versionTitle}>
                            {ver.versionTitle}
                          </span>
                          {isCurrent ? (
                            <Badge variant="secondary" className="bg-amber-200/90 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200 text-[10px] py-0 px-1.5 font-semibold">
                              Active
                            </Badge>
                          ) : null}
                          <Badge variant="outline" className="text-[10px] capitalize px-1.5 py-0">
                            {ver.packageTier ? `${ver.packageTier.toLowerCase()} short` : ver.documentType}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
                          <span>
                            Saved {new Date(ver.updatedAt).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {ver.sqft ? (
                            <span>• {ver.sqft.toLocaleString()} sqft</span>
                          ) : null}
                        </div>
                      </div>

                      {/* Right metrics & action */}
                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
                        <div className="text-left sm:text-right">
                          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Total Amount</div>
                          <div className="text-sm font-bold text-foreground">
                            ৳ {ver.grandTotal.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isCurrent ? (
                            <Button size="sm" variant="secondary" disabled className="h-8 text-xs font-semibold cursor-default opacity-80">
                              Loaded
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition-colors"
                              onClick={() => void loadVersion(ver)}
                            >
                              Open Version
                            </Button>
                          )}
                          {canEdit ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              disabled={deletingVersionKey === ver.draftKey}
                              onClick={() => void handleDeleteVersion(ver)}
                              title={`Delete "${ver.versionTitle}"`}
                            >
                              {deletingVersionKey === ver.draftKey ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3 border-t">
            <Button type="button" variant="ghost" onClick={() => setVersionsDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Create New Version from Blank Template (Quotation Team) ── */}
      <Dialog open={newVersionDialogOpen} onOpenChange={setNewVersionDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Version (Blank Template)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p className="text-xs text-muted-foreground">
              Create a fresh quotation version from scratch with a blank template and start adding floors &amp; items.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="new-version-name-input" className="text-xs font-semibold">Version Name</label>
              <Input
                id="new-version-name-input"
                autoFocus
                placeholder="e.g. Option C - Budget Friendly"
                value={newVersionName}
                onChange={(e) => setNewVersionName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Package Tier</label>
              <Select
                value={newVersionPackage}
                onValueChange={(val) => setNewVersionPackage(val as ShortQuotationPackage)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PLATINUM">Platinum</SelectItem>
                  <SelectItem value="PREMIUM">Premium</SelectItem>
                  <SelectItem value="LUXURY">Luxury</SelectItem>
                  <SelectItem value="MIX">Mix</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={creatingBlankVersion}
              onClick={() => setNewVersionDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!newVersionName.trim() || creatingBlankVersion}
              onClick={() => void handleCreateBlankVersion()}
            >
              {creatingBlankVersion ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                'Create Version'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuotationClipboardBanner currentLeadId={leadId} currentLeadTitle={leadName} />
    </div>
  )
}

type SortableRoomCardProps = {
  room: ShortQuotationContent['rooms'][number]
  roomIndex: number
  roomSummary: ReturnType<typeof buildShortQuotationSummary>['floors'][number]['rooms'][number] | undefined
  canEdit: boolean
  isCollapsed: boolean
  toggleCollapse: () => void
  dndSensors: ReturnType<typeof useSensors>
  updateContent: (updater: (prev: ShortQuotationContent) => ShortQuotationContent) => void
  addSqftLine: (roomId: string) => void
  addLumpSumLine: (roomId: string) => void
  removeRoom: (roomId: string) => void
  openPickerForRoom: (roomId: string) => void
  reorderRoomLines: (roomId: string, event: DragEndEvent) => void
  updateLine: (roomId: string, lineId: string, patch: Partial<ShortQuotationLine>) => void
  removeLine: (roomId: string, lineId: string) => void
  onCopyRoom: () => void
  onCopyLine: (line: ShortQuotationLine) => void
  canPasteItem: boolean
  onPasteItem: () => void
  clipboardTitle?: string
}

function SortableRoomCard({
  room,
  roomIndex,
  roomSummary,
  canEdit,
  isCollapsed,
  toggleCollapse,
  dndSensors,
  updateContent,
  addSqftLine,
  addLumpSumLine,
  removeRoom,
  openPickerForRoom,
  reorderRoomLines,
  updateLine,
  removeLine,
  onCopyRoom,
  onCopyLine,
  canPasteItem,
  onPasteItem,
  clipboardTitle,
}: SortableRoomCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: room.id })

  const cardStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
  }

  return (
    <div ref={setNodeRef} style={cardStyle} className="rounded-lg border bg-background p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {canEdit && (
            <button
              type="button"
              className="flex-shrink-0 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
              aria-label="Drag room"
              title="Drag to change serial of room"
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Expand room' : 'Collapse room'}
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>

          <span className="text-xs font-bold text-muted-foreground w-5 text-center">
            {String(roomIndex + 1).padStart(2, '0')}
          </span>
          <Input
            className="max-w-sm font-medium"
            value={room.name}
            disabled={!canEdit}
            onChange={(event) =>
              updateContent((prev) => ({
                ...prev,
                rooms: prev.rooms.map((item) =>
                  item.id === room.id ? { ...item, name: event.target.value } : item,
                ),
              }))
            }
          />

          {isCollapsed && (
            <Badge variant="secondary" className="text-xs">
              {room.lines.length} item{room.lines.length === 1 ? '' : 's'}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-sm font-medium">
            Room Total: {formatAmount(roomSummary?.total ?? 0)}
          </span>
          {canEdit && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={onCopyRoom}
              title={`Copy room "${room.name || 'Room'}" and all items`}
              aria-label="Copy room"
            >
              <Copy className="h-4 w-4" />
            </Button>
          )}
          {canPasteItem && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-emerald-500 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              onClick={onPasteItem}
              title={`Paste copied item: ${clipboardTitle}`}
            >
              <ClipboardPaste className="mr-1 h-3.5 w-3.5" /> Paste Item
            </Button>
          )}
          {canEdit ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => removeRoom(room.id)}
              aria-label={`Delete ${room.name || 'room'}`}
              title="Delete room and its items"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {!isCollapsed && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  {canEdit && <th className="w-6 px-1 py-2" />}
                  <th className="w-10 px-2 py-2 text-center" title="Include in quotation">Inc</th>
                  <th className="px-2 py-2">Name</th>
              <th className="px-2 py-2">Qty Sft</th>
              <th className="px-2 py-2">Unit Price</th>
              <th className="px-2 py-2">Total</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            <DndContext
              sensors={dndSensors}
              collisionDetection={closestCenter}
              onDragEnd={(event) => reorderRoomLines(room.id, event)}
            >
              <SortableContext
                items={room.lines.map((line) => line.id)}
                strategy={verticalListSortingStrategy}
              >
                {room.lines.map((line) => (
                  <SortableShortRow
                    key={line.id}
                    line={line}
                    roomId={room.id}
                    canEdit={canEdit}
                    updateLine={updateLine}
                    removeLine={removeLine}
                    onCopyLine={onCopyLine}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </tbody>
        </table>
      </div>

      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => addSqftLine(room.id)}
          >
            Add Item (Qty × Unit Price)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => addLumpSumLine(room.id)}
          >
            Add Lump Sum Item
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5"
            onClick={() => openPickerForRoom(room.id)}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Add from Catalog / Bundle
          </Button>
        </div>
      ) : null}
        </>
      )}
    </div>
  )
}

type SortableShortRowProps = {
  line: ShortQuotationLine
  roomId: string
  canEdit: boolean
  updateLine: (roomId: string, lineId: string, patch: Partial<ShortQuotationLine>) => void
  removeLine: (roomId: string, lineId: string) => void
  onCopyLine?: (line: ShortQuotationLine) => void
}

function SortableShortRow({
  line,
  roomId,
  canEdit,
  updateLine,
  removeLine,
  onCopyLine,
}: SortableShortRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: line.id })

  const isIncluded = line.included !== false

  const rowStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : isIncluded ? 1 : 0.38,
    backgroundColor: isDragging
      ? 'hsl(var(--muted))'
      : !isIncluded
        ? 'rgba(0, 0, 0, 0.04)'
        : undefined,
  }

  return (
    <tr
      id={`short-line-${line.id}`}
      ref={setNodeRef}
      style={rowStyle}
      className={`border-t align-top scroll-mt-28 transition-all duration-150 ${
        !isIncluded ? 'opacity-40 bg-slate-100/60 dark:bg-slate-900/40 line-through-label' : ''
      }`}
    >
      {canEdit && (
        <td className="px-1 py-2 text-muted-foreground">
          <button
            type="button"
            className="cursor-grab touch-none rounded p-1 hover:bg-muted active:cursor-grabbing"
            aria-label="Drag row"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        </td>
      )}
      <td className="px-2 py-2 text-center align-middle">
        <input
          type="checkbox"
          checked={isIncluded}
          disabled={!canEdit}
          onChange={(event) => updateLine(roomId, line.id, { included: event.target.checked })}
          className="h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
          title={isIncluded ? 'Uncheck to temporarily disable product' : 'Check to enable product'}
        />
      </td>
      <td className="px-2 py-2">
        <div className="space-y-0.5">
          <Input
            value={line.name}
            disabled={!canEdit}
            onChange={(event) => updateLine(roomId, line.id, { name: event.target.value })}
            className={!isIncluded ? 'text-muted-foreground' : ''}
          />
          {!isIncluded && (
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Disabled in this version
            </p>
          )}
        </div>
      </td>
      <td className="px-2 py-2">
        {line.isLumpSum ? (
          <Badge variant="secondary" className="bg-amber-100 text-amber-800 border-amber-200 font-bold text-[10px] uppercase">
            Package
          </Badge>
        ) : (
          <Input
            type="text"
            inputMode="decimal"
            disabled={!canEdit}
            value={line.quantitySqft ?? ''}
            placeholder={(line.unitPrice ?? 0) > 0 ? '--' : ''}
            onChange={(event) =>
              updateLine(roomId, line.id, {
                quantitySqft: event.target.value === '' ? null : Number(event.target.value.replace(/,/g, '')) || 0,
              })
            }
          />
        )}
      </td>
      <td className="px-2 py-2">
        {line.isLumpSum ? (
          <Input
            type="text"
            disabled={!canEdit}
            value={line.unitPriceLabel ?? 'as per project design'}
            onChange={(event) =>
              updateLine(roomId, line.id, {
                unitPriceLabel: event.target.value,
              })
            }
            placeholder="as per project design"
          />
        ) : (
          <Input
            type="text"
            inputMode="decimal"
            disabled={!canEdit}
            value={line.unitPrice ?? ''}
            onChange={(event) =>
              updateLine(roomId, line.id, {
                unitPrice: event.target.value === '' ? null : Number(event.target.value.replace(/,/g, '')) || 0,
              })
            }
          />
        )}
      </td>
      <td className="px-2 py-2">
        {line.isLumpSum ? (
          <Input
            type="text"
            inputMode="decimal"
            disabled={!canEdit}
            value={line.total === 0 ? '' : (line.total ?? '')}
            placeholder="e.g. 75000"
            onChange={(event) => {
              const val = event.target.value.replace(/,/g, '')
              updateLine(roomId, line.id, {
                total: val === '' ? 0 : Number(val) || 0,
              })
            }}
          />
        ) : (line.unitPrice ?? 0) > 0 && (line.quantitySqft ?? 0) === 0 ? (
          <span className="font-medium text-muted-foreground">--</span>
        ) : (
          <span className={`font-medium ${!isIncluded ? 'text-muted-foreground line-through' : ''}`}>
            {formatAmount(line.total)}
          </span>
        )}
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-1">
          {!isIncluded && canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2 text-xs border-emerald-500 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
              onClick={() => updateLine(roomId, line.id, { included: true })}
              title="Re-enable this item in this quotation"
            >
              Enable
            </Button>
          )}
          {canEdit && onCopyLine ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={() => onCopyLine(line)}
              title={`Copy item "${line.name || 'product'}"`}
              aria-label="Copy item"
            >
              <Copy className="h-4 w-4" />
            </Button>
          ) : null}
          {canEdit ? (
            <Button type="button" size="icon" variant="ghost" onClick={() => removeLine(roomId, line.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  )
}

type SortableShortFloorCardProps = {
  floor: ShortQuotationFloor
  floorRooms: ShortQuotationRoom[]
  floorSummary: ReturnType<typeof buildShortQuotationSummary>['floors'][number] | undefined
  isCollapsed: boolean
  toggleCollapse: () => void
  canEdit: boolean
  onUpdateFloorName: (name: string) => void
  onAddRoom: () => void
  onRemoveFloor: () => void
  onCopyFloor: () => void
  canPasteRoom: boolean
  onPasteRoom: () => void
  clipboardTitle?: string
  children: React.ReactNode
}

function SortableShortFloorCard({
  floor,
  floorRooms,
  floorSummary,
  isCollapsed,
  toggleCollapse,
  canEdit,
  onUpdateFloorName,
  onAddRoom,
  onRemoveFloor,
  onCopyFloor,
  canPasteRoom,
  onPasteRoom,
  clipboardTitle,
  children,
}: SortableShortFloorCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: floor.id,
    disabled: !canEdit,
  })

  const cardStyle = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 30 : undefined,
  }

  const floorItemCount = floorRooms.reduce((sum, r) => sum + r.lines.length, 0)

  return (
    <Card
      ref={setNodeRef}
      style={cardStyle}
      id={`short-quotation-floor-${floor.id}`}
      data-floor-id={floor.id}
      className="scroll-mt-24 overflow-hidden border-muted/60 shadow-sm print:hidden"
    >
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 py-3 bg-muted/20 border-b">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {canEdit && (
            <button
              type="button"
              className="flex-shrink-0 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
              aria-label="Drag floor"
              title="Drag to change serial of floor"
              onPointerDown={(e) => e.stopPropagation()}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Expand floor' : 'Collapse floor'}
          >
            {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>

          <Input
            className="max-w-sm font-semibold"
            value={floor.name}
            disabled={!canEdit}
            placeholder="e.g. Ground Floor"
            onChange={(event) => onUpdateFloorName(event.target.value)}
          />

          <Badge variant="outline">{floorRooms.length} room{floorRooms.length === 1 ? '' : 's'}</Badge>
          <Badge variant="secondary">{floorItemCount} item{floorItemCount === 1 ? '' : 's'}</Badge>

          {isCollapsed && (
            <Badge variant="default" className="bg-neutral-800 text-white font-semibold">
              Floor Total: {formatAmount(floorSummary?.total ?? 0)}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isCollapsed && (
            <span className="text-sm font-medium">
              Floor Total: {formatAmount(floorSummary?.total ?? 0)}
            </span>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canEdit}
            onClick={onAddRoom}
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add Room
          </Button>

          {canEdit && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={onCopyFloor}
              title={`Copy floor "${floor.name || 'Floor'}" and all rooms/items`}
              aria-label="Copy floor"
            >
              <Copy className="h-4 w-4" />
            </Button>
          )}

          {canPasteRoom && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-emerald-500 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              onClick={onPasteRoom}
              title={`Paste copied room "${clipboardTitle}" into this floor`}
            >
              <ClipboardPaste className="mr-1 h-3.5 w-3.5" /> Paste Room
            </Button>
          )}

          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={!canEdit}
            onClick={onRemoveFloor}
            aria-label={`Delete ${floor.name || 'floor'}`}
            title="Delete floor and its rooms"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>

      {!isCollapsed && (
        <CardContent className="space-y-4 p-4">
          {children}
        </CardContent>
      )}
    </Card>
  )
}

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)
}

function formatLabel(value: string | null | undefined) {
  if (!value) return 'N/A'
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}
