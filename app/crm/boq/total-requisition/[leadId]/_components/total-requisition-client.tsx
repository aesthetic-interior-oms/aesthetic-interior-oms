'use client'

import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Building2,
  FileSpreadsheet,
  Layers,
  Lock,
  Plus,
  Receipt,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from '@/components/ui/sonner'
import { saveMaterialRequisition, type RequisitionItemInput } from '@/lib/boq-service'
import type { QuotationArea, QuotationDraftContent, QuotationLineItem } from '@/lib/quotation-types'
import type { ParsedRequisitionResult } from '@/lib/requisition-file-importer'
import {
  EXTRA_KEY,
} from '@/app/crm/boq/builder/[leadId]/_components/constants/boq-builder-constants'
import {
  blankItem,
  flattenItems,
  sectionItemKey,
  seedFromExisting,
} from '@/app/crm/boq/builder/[leadId]/_components/helpers/boq-state-seeders'
import { ExtraCard } from '@/app/crm/boq/builder/[leadId]/_components/sections/extra-card'
import { ImportRequisitionModal } from '@/app/crm/boq/builder/[leadId]/_components/import-requisition-modal'
import {
  RequisitionPdfExportModal,
  formatMaterialItem,
} from '@/app/crm/boq/builder/[leadId]/_components/requisition-pdf-modal'
import {
  resolveLaminateFinishKind,
  type LaminateFinishKind,
} from '@/components/crm/quotation/pdf/RequisitionDocument'
import type {
  AccessoriesSubType,
  ApplianceSubType,
  BoardVariantAttributes,
  CabinetSubType,
  CardSection,
  CeilingSubType,
  ItemsMap,
  RequisitionFieldValue,
  RequisitionWorkCategory,
  SavedRequisitionItem,
  SectionsMap,
  WallPanelingSubType,
} from '@/app/crm/boq/builder/[leadId]/_components/types/boq-builder-types'

type RequisitionBatch = {
  id: string
  requisitionNo: string
  status: string
  notes: string | null
  createdAt?: string
  items: SavedRequisitionItem[]
}

const FINISH_BADGE_CLASSES: Record<LaminateFinishKind, { label: string; cls: string }> = {
  HPL: { label: 'HPL PASTING', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  PRELAMINATED: { label: 'PRE-LAMINATED', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  DUCO: { label: 'DUCO', cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30' },
  RAW: { label: 'RAW BOARD', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' },
}

function FinishBadgeCell({ value, explicitType }: { value?: string; explicitType?: string }) {
  const kind = resolveLaminateFinishKind(value, explicitType)
  const badge = FINISH_BADGE_CLASSES[kind]
  const cleanValue = (value || '')
    .replace(/\s*\((both sides?|same|same as front|f\/l|b\/l|front|back)\)/gi, '')
    .trim()

  return (
    <div className="flex flex-col gap-0.5">
      <span className={`inline-flex w-fit items-center px-1.5 py-0.5 rounded border text-[9px] font-bold tracking-wide ${badge.cls}`}>
        {badge.label}
      </span>
      {kind !== 'RAW' && cleanValue ? (
        <span className="font-semibold text-foreground text-xs">{cleanValue}</span>
      ) : null}
    </div>
  )
}

type CategorizedSummaryRow = {
  key: string
  mainCategory: 'WALL_PANELING' | 'CABINETS_CLOSETS' | 'CEILING_ELECTRICAL' | 'ACCESSORIES' | 'APPLIANCES' | 'OTHERS'
  subGroupKey: string
  subGroupLabel: string
  isBoard: boolean
  thickness?: string
  frontLaminate?: string
  backLaminate?: string
  frontLaminateType?: string
  backLaminateType?: string
  baseMaterial?: string
  productType: string
  description: string
  unit: string
  qty: number
  sources: string[]
}

const CATEGORY_FILTER_TABS: { key: CategorizedSummaryRow['mainCategory'] | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All Categories' },
  { key: 'WALL_PANELING', label: 'Wall Paneling' },
  { key: 'CABINETS_CLOSETS', label: 'Cabinets & Closets' },
  { key: 'CEILING_ELECTRICAL', label: 'Ceiling & Electrical' },
  { key: 'ACCESSORIES', label: 'Accessories' },
  { key: 'APPLIANCES', label: 'Appliances' },
  { key: 'OTHERS', label: 'Others' },
]

const SUBGROUP_SORT_ORDER: Record<string, number> = {
  'WALL_PANELING::BOARDS': 1,
  'WALL_PANELING::DECORATIVE': 2,
  'WALL_PANELING::HARDWARE': 3,
  'WALL_PANELING::NAILS': 4,
  'WALL_PANELING::ADHESIVES': 5,
  'WALL_PANELING::OTHER': 6,
  'CABINETS_CLOSETS::BOARDS': 10,
  'CABINETS_CLOSETS::SHUTTER': 11,
  'CABINETS_CLOSETS::HARDWARE': 12,
  'CABINETS_CLOSETS::OTHER': 13,
  'CEILING_ELECTRICAL::LIGHTING': 20,
  'CEILING_ELECTRICAL::ELECTRICAL': 21,
  'ACCESSORIES::ALL': 30,
  'APPLIANCES::ALL': 40,
  'OTHERS::ALL': 50,
}

export function TotalRequisitionClient({
  lead,
  detailQuotation,
  simpleRequisition,
  floorRequisitions,
}: {
  lead: { id: string; name: string; phone: string | null; location: string | null }
  detailQuotation: { id: string; content: Record<string, unknown> | null } | null
  simpleRequisition: RequisitionBatch | null
  floorRequisitions: RequisitionBatch[]
}) {
  const router = useRouter()
  const [activeMode, setActiveMode] = useState<'SIMPLE' | 'FLOOR_BASED'>(() =>
    simpleRequisition && simpleRequisition.items.length > 0
      ? 'SIMPLE'
      : floorRequisitions.some((r) => r.items.length > 0)
        ? 'FLOOR_BASED'
        : 'SIMPLE',
  )

  const [simpleReqId, setSimpleReqId] = useState<string | null>(simpleRequisition?.id ?? null)
  const [simpleReqNo, setSimpleReqNo] = useState<string>(
    simpleRequisition?.requisitionNo ?? `REQ-${lead.id.slice(-6).toUpperCase()}`,
  )
  const [simpleStatus, setSimpleStatus] = useState<string>(simpleRequisition?.status ?? 'DRAFT')
  const [simpleNotes, setSimpleNotes] = useState<string>(simpleRequisition?.notes ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [pdfModalScope, setPdfModalScope] = useState<'SIMPLE' | 'FLOOR_BASED' | null>(null)
  const [floorCategoryFilter, setFloorCategoryFilter] = useState<CategorizedSummaryRow['mainCategory'] | 'ALL'>('ALL')

  // Simple Requisition State (kept strictly separate from Floor-Based)
  const initialSimple = useMemo(() => {
    if (simpleRequisition?.items && simpleRequisition.items.length > 0) {
      return seedFromExisting(simpleRequisition.items)
    }
    return {
      sectionsMap: { [EXTRA_KEY]: [] } as SectionsMap,
      itemsMap: {} as ItemsMap,
    }
  }, [simpleRequisition])

  const [simpleSectionsMap, setSimpleSectionsMap] = useState<SectionsMap>(initialSimple.sectionsMap)
  const [simpleItemsMap, setSimpleItemsMap] = useState<ItemsMap>(initialSimple.itemsMap)

  const simpleSections = useMemo(
    () => simpleSectionsMap[EXTRA_KEY] ?? [],
    [simpleSectionsMap],
  )

  const simpleItemsList = useMemo(
    () => flattenItems(simpleItemsMap),
    [simpleItemsMap],
  )

  const hasSimpleMaterials = simpleItemsList.length > 0

  // Quotation metadata for Floor-Based Requisition display
  const quotation = (detailQuotation?.content ?? null) as QuotationDraftContent | null
  const lineItems: QuotationLineItem[] = useMemo(() => quotation?.lineItems ?? [], [quotation])
  const areas: QuotationArea[] = useMemo(() => quotation?.areas ?? [], [quotation])

  // Floor-Based Requisition State (combined from all floor-based batches, never merged with Simple)
  const floorCombined = useMemo(() => {
    const allFloorItems = floorRequisitions.flatMap((r) => r.items)
    if (allFloorItems.length === 0) {
      return {
        sectionsMap: {} as SectionsMap,
        itemsMap: {} as ItemsMap,
        items: [] as SavedRequisitionItem[],
      }
    }
    const seeded = seedFromExisting(allFloorItems)
    return {
      sectionsMap: seeded.sectionsMap,
      itemsMap: seeded.itemsMap,
      items: allFloorItems,
    }
  }, [floorRequisitions])

  const floorSummaryRows = useMemo(() => {
    const map = new Map<string, CategorizedSummaryRow>()

    for (const [cardKey, sections] of Object.entries(floorCombined.sectionsMap)) {
      const li = lineItems.find((l) => l.id === cardKey)
      const area = li?.areaId ? areas.find((a) => a.id === li.areaId) : undefined
      const sourceLabel = li
        ? `${area?.name ? `${area.name} — ` : ''}${li.description}`
        : 'Site-wide / Extra'

      for (const sec of sections) {
        const rows = floorCombined.itemsMap[sectionItemKey(cardKey, sec.id)] ?? []
        for (const row of rows) {
          if (!row.materialName && !row.specifications && !(Number(row.finalQuantity) > 0)) continue
          const formatted = formatMaterialItem(row, sec)
          const isBoard = Boolean(
            formatted.thickness ||
            formatted.frontLaminate ||
            formatted.isCabinet ||
            formatted.productType === 'Boards' ||
            formatted.productType === 'Cabinet / Closet Boards',
          )

          let mainCategory: CategorizedSummaryRow['mainCategory'] = 'OTHERS'
          let subGroupKey = 'OTHERS::ALL'
          let subGroupLabel = 'Other / General Supplies'

          if (sec.category === 'WALL_PANELING' || row.workCategory === 'WALL_PANELING') {
            mainCategory = 'WALL_PANELING'
            const wpSub = sec.wallPanelingSubType
            if (wpSub === 'CORE_BOARDS' || isBoard) {
              subGroupKey = 'WALL_PANELING::BOARDS'
              subGroupLabel = 'Wall Paneling — Boards'
            } else if (wpSub === 'LOUVERS_PROFILES' || formatted.productType === 'Decorative Panels') {
              subGroupKey = 'WALL_PANELING::DECORATIVE'
              subGroupLabel = 'Wall Paneling — Decorative Panels'
            } else if (wpSub === 'SCREWS_FASTENERS' || formatted.productType === 'Hardware ( Screw )') {
              subGroupKey = 'WALL_PANELING::HARDWARE'
              subGroupLabel = 'Wall Paneling — Hardware (Screws & Fasteners)'
            } else if (wpSub === 'NAILS_PINS') {
              subGroupKey = 'WALL_PANELING::NAILS'
              subGroupLabel = 'Wall Paneling — Nails & Pins'
            } else if (wpSub === 'ADHESIVES') {
              subGroupKey = 'WALL_PANELING::ADHESIVES'
              subGroupLabel = 'Wall Paneling — Adhesives & Glues'
            } else {
              subGroupKey = 'WALL_PANELING::OTHER'
              subGroupLabel = 'Wall Paneling — Other Materials'
            }
          } else if (sec.category === 'CABINETS_CLOSETS' || row.workCategory === 'CABINETS_CLOSETS') {
            mainCategory = 'CABINETS_CLOSETS'
            if (sec.cabinetSubType === 'HPL_PASTING') {
              subGroupKey = 'CABINETS_CLOSETS::SHUTTER'
              subGroupLabel = 'Cabinets — Shutter Finishes'
            } else if ((sec.cabinetSubType as string) === 'HARDWARE_ACCESSORIES') {
              subGroupKey = 'CABINETS_CLOSETS::HARDWARE'
              subGroupLabel = 'Cabinets — Hardware & Hinges'
            } else if (isBoard) {
              subGroupKey = 'CABINETS_CLOSETS::BOARDS'
              subGroupLabel = 'Cabinets — Carcass & Core Boards'
            } else {
              subGroupKey = 'CABINETS_CLOSETS::OTHER'
              subGroupLabel = 'Cabinets — Deliverables & Others'
            }
          } else if (
            sec.category === 'CEILING' ||
            sec.category === 'ELECTRICAL_WORK' ||
            row.workCategory === 'CEILING' ||
            row.workCategory === 'ELECTRICAL_WORK'
          ) {
            mainCategory = 'CEILING_ELECTRICAL'
            if (sec.ceilingSubType === 'ELECTRICAL_DEVICES' || row.workCategory === 'ELECTRICAL_WORK') {
              subGroupKey = 'CEILING_ELECTRICAL::ELECTRICAL'
              subGroupLabel = 'Ceiling & Electrical — Devices, Drivers & Switches'
            } else {
              subGroupKey = 'CEILING_ELECTRICAL::LIGHTING'
              subGroupLabel = 'Ceiling & Electrical — Ceiling Lighting & Profiles'
            }
          } else if (sec.category === 'ACCESSORIES' || row.workCategory === 'ACCESSORIES') {
            mainCategory = 'ACCESSORIES'
            subGroupKey = 'ACCESSORIES::ALL'
            subGroupLabel = 'Accessories & Hardware Fittings'
          } else if (sec.category === 'APPLIANCES' || row.workCategory === 'APPLIANCES') {
            mainCategory = 'APPLIANCES'
            subGroupKey = 'APPLIANCES::ALL'
            subGroupLabel = 'Kitchen & Home Appliances'
          }

          const key = isBoard
            ? `${subGroupKey}::${(formatted.thickness || '').toLowerCase()}::${(formatted.frontLaminateType || '').toLowerCase()}:${(formatted.frontLaminate || '').toLowerCase()}::${(formatted.backLaminateType || '').toLowerCase()}:${(formatted.backLaminate || '').toLowerCase()}::${(formatted.baseMaterial || '').toLowerCase()}::${formatted.unit.toLowerCase()}`
            : `${subGroupKey}::${formatted.productType}::${formatted.materialDescription.toLowerCase()}::${formatted.unit.toLowerCase()}`

          const qty = Number(row.finalQuantity) || 0
          const existing = map.get(key)
          if (existing) {
            existing.qty += qty
            if (!existing.sources.includes(sourceLabel)) existing.sources.push(sourceLabel)
          } else {
            map.set(key, {
              key,
              mainCategory,
              subGroupKey,
              subGroupLabel,
              isBoard,
              thickness: formatted.thickness,
              frontLaminate: formatted.frontLaminate,
              backLaminate: formatted.backLaminate,
              frontLaminateType: formatted.frontLaminateType,
              backLaminateType: formatted.backLaminateType,
              baseMaterial: formatted.baseMaterial,
              productType: formatted.productType,
              description: formatted.materialDescription,
              unit: formatted.unit,
              qty,
              sources: [sourceLabel],
            })
          }
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const orderA = SUBGROUP_SORT_ORDER[a.subGroupKey] ?? 99
      const orderB = SUBGROUP_SORT_ORDER[b.subGroupKey] ?? 99
      if (orderA !== orderB) return orderA - orderB
      return a.description.localeCompare(b.description)
    })
  }, [areas, floorCombined.itemsMap, floorCombined.sectionsMap, lineItems])

  const groupedFloorSections = useMemo(() => {
    const filtered =
      floorCategoryFilter === 'ALL'
        ? floorSummaryRows
        : floorSummaryRows.filter((r) => r.mainCategory === floorCategoryFilter)

    const groups = new Map<
      string,
      {
        subGroupKey: string
        subGroupLabel: string
        isBoard: boolean
        rows: CategorizedSummaryRow[]
      }
    >()

    for (const row of filtered) {
      if (!groups.has(row.subGroupKey)) {
        groups.set(row.subGroupKey, {
          subGroupKey: row.subGroupKey,
          subGroupLabel: row.subGroupLabel,
          isBoard: row.isBoard,
          rows: [],
        })
      }
      groups.get(row.subGroupKey)!.rows.push(row)
    }

    return Array.from(groups.values())
  }, [floorCategoryFilter, floorSummaryRows])

  // ── Simple Requisition Handlers ──
  const getRowsForSection = useCallback(
    (sectionId: string) => simpleItemsMap[sectionItemKey(EXTRA_KEY, sectionId)] ?? [],
    [simpleItemsMap],
  )

  const handleChangeRow = useCallback(
    (sectionId: string, ri: number, field: keyof RequisitionItemInput, value: RequisitionFieldValue) => {
      const sKey = sectionItemKey(EXTRA_KEY, sectionId)
      setSimpleItemsMap((prev) => {
        const rows = [...(prev[sKey] ?? [])]
        if (!rows[ri]) return prev
        const updated = { ...rows[ri], [field]: value }
        if (field === 'netQuantity' || field === 'wastagePercent') {
          const net = Number(updated.netQuantity) || 0
          const waste = Number(updated.wastagePercent) || 0
          updated.finalQuantity = Math.ceil(net * (1 + waste / 100) * 100) / 100
        }
        rows[ri] = updated
        return { ...prev, [sKey]: rows }
      })
    },
    [],
  )

  const handleUpdateVariant = useCallback(
    (sectionId: string, ri: number, field: keyof BoardVariantAttributes, value: string) => {
      const sKey = sectionItemKey(EXTRA_KEY, sectionId)
      setSimpleItemsMap((prev) => {
        const rows = [...(prev[sKey] ?? [])]
        if (!rows[ri]) return prev
        rows[ri] = {
          ...rows[ri],
          variantAttributes: {
            ...(rows[ri].variantAttributes || {}),
            [field]: value,
          },
        }
        return { ...prev, [sKey]: rows }
      })
    },
    [],
  )

  const handleAddRow = useCallback(
    (sectionId: string) => {
      const sec = simpleSections.find((s) => s.id === sectionId)
      if (!sec) return
      const sKey = sectionItemKey(EXTRA_KEY, sectionId)
      const newRow = blankItem(
        sec.category,
        sec.wallPanelingSubType,
        sec.cabinetSubType,
        sec.accessoriesSubType,
        sec.applianceSubType,
        sec.ceilingSubType,
      )
      setSimpleItemsMap((prev) => ({
        ...prev,
        [sKey]: [...(prev[sKey] ?? []), newRow],
      }))
    },
    [simpleSections],
  )

  const handleRemoveRow = useCallback((sectionId: string, ri: number) => {
    const sKey = sectionItemKey(EXTRA_KEY, sectionId)
    setSimpleItemsMap((prev) => ({
      ...prev,
      [sKey]: (prev[sKey] ?? []).filter((_, idx) => idx !== ri),
    }))
  }, [])

  const handleAddSection = useCallback(
    (
      category: RequisitionWorkCategory,
      wpSubType?: WallPanelingSubType,
      cabSubType?: CabinetSubType,
      accSubType?: AccessoriesSubType,
      appSubType?: ApplianceSubType,
      ceilSubType?: CeilingSubType,
    ) => {
      const newSecId = `sec-simple-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const newSec: CardSection = {
        id: newSecId,
        category,
        wallPanelingSubType: wpSubType,
        cabinetSubType: cabSubType,
        accessoriesSubType: accSubType,
        applianceSubType: appSubType,
        ceilingSubType: ceilSubType,
        collapsed: false,
      }
      setSimpleSectionsMap((prev) => ({
        ...prev,
        [EXTRA_KEY]: [...(prev[EXTRA_KEY] ?? []), newSec],
      }))
      setSimpleItemsMap((prev) => ({
        ...prev,
        [sectionItemKey(EXTRA_KEY, newSecId)]: [
          blankItem(category, wpSubType, cabSubType, accSubType, appSubType, ceilSubType),
        ],
      }))
    },
    [],
  )

  const handleRemoveSection = useCallback((sectionId: string) => {
    setSimpleSectionsMap((prev) => ({
      ...prev,
      [EXTRA_KEY]: (prev[EXTRA_KEY] ?? []).filter((s) => s.id !== sectionId),
    }))
    setSimpleItemsMap((prev) => {
      const next = { ...prev }
      delete next[sectionItemKey(EXTRA_KEY, sectionId)]
      return next
    })
  }, [])

  const handleToggleCollapse = useCallback((sectionId: string) => {
    setSimpleSectionsMap((prev) => ({
      ...prev,
      [EXTRA_KEY]: (prev[EXTRA_KEY] ?? []).map((s) =>
        s.id === sectionId ? { ...s, collapsed: !s.collapsed } : s,
      ),
    }))
  }, [])

  const handleClearSimple = () => {
    setSimpleSectionsMap({ [EXTRA_KEY]: [] })
    setSimpleItemsMap({})
    toast.info('Simple Requisition cleared. You can now upload a new file or add sections manually.')
  }

  const handleSaveSimple = async (status: 'DRAFT' | 'SUBMITTED') => {
    setIsSaving(true)
    try {
      const res = await saveMaterialRequisition({
        leadId: lead.id,
        requisitionId: simpleReqId,
        quotationDraftId: detailQuotation?.id,
        status,
        notes: simpleNotes,
        items: simpleItemsList,
        requisitionKind: 'SIMPLE',
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to save Simple Requisition')
        return
      }
      if (res.requisitionId) setSimpleReqId(res.requisitionId)
      if (res.requisitionNo) setSimpleReqNo(res.requisitionNo)
      if (res.status) setSimpleStatus(res.status)
      toast.success(
        status === 'SUBMITTED'
          ? `Simple Requisition ${res.requisitionNo || ''} submitted!`
          : 'Simple Requisition saved as Draft!',
      )
      router.refresh()
    } finally {
      setIsSaving(false)
    }
  }

  const handleImportSimpleFile = async (
    result: ParsedRequisitionResult,
    options: { mode: 'append' | 'replace'; autoSave: boolean },
  ) => {
    if (hasSimpleMaterials) {
      toast.error('File upload is only allowed when no material has been added yet.')
      return
    }

    const grouped = new Map<
      string,
      { workCategory: RequisitionWorkCategory; subType: string; items: RequisitionItemInput[] }
    >()

    for (const row of result.rows) {
      const key = `${row.workCategory}::${row.subType}`
      if (!grouped.has(key)) {
        grouped.set(key, {
          workCategory: row.workCategory as RequisitionWorkCategory,
          subType: row.subType,
          items: [],
        })
      }
      grouped.get(key)!.items.push(row.item)
    }

    const nextSections: CardSection[] = []
    const nextItemsMap: ItemsMap = {}

    for (const group of grouped.values()) {
      const newSecId = `sec-simple-import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      nextSections.push({
        id: newSecId,
        category: group.workCategory,
        wallPanelingSubType: group.workCategory === 'WALL_PANELING' ? (group.subType as WallPanelingSubType) : undefined,
        cabinetSubType: group.workCategory === 'CABINETS_CLOSETS' ? (group.subType as CabinetSubType) : undefined,
        accessoriesSubType: group.workCategory === 'ACCESSORIES' ? (group.subType as AccessoriesSubType) : undefined,
        applianceSubType: group.workCategory === 'APPLIANCES' ? (group.subType as ApplianceSubType) : undefined,
        ceilingSubType:
          group.workCategory === 'CEILING' || group.workCategory === 'ELECTRICAL_WORK'
            ? (group.subType as CeilingSubType)
            : undefined,
        collapsed: false,
      })
      nextItemsMap[sectionItemKey(EXTRA_KEY, newSecId)] = group.items
    }

    const nextSectionsMap: SectionsMap = { [EXTRA_KEY]: nextSections }
    setSimpleSectionsMap(nextSectionsMap)
    setSimpleItemsMap(nextItemsMap)

    if (options.autoSave) {
      const flattened = flattenItems(nextItemsMap)
      const res = await saveMaterialRequisition({
        leadId: lead.id,
        requisitionId: simpleReqId,
        quotationDraftId: detailQuotation?.id,
        status: 'DRAFT',
        notes: simpleNotes,
        items: flattened,
        requisitionKind: 'SIMPLE',
      })
      if (res.success) {
        if (res.requisitionId) setSimpleReqId(res.requisitionId)
        if (res.requisitionNo) setSimpleReqNo(res.requisitionNo)
        toast.success(`Imported & saved ${result.rows.length} items as Simple Requisition!`)
      } else {
        toast.error('Imported into Simple Requisition, but auto-save failed', { description: res.error })
      }
    } else {
      toast.success(`Imported ${result.rows.length} items into Simple Requisition`)
    }
  }

  return (
    <div className="w-full px-3 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* Top Header */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link href="/crm/boq/assigned-task" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Assigned Tasks
            </Link>
            <span>•</span>
            <span className="font-semibold text-primary">Total Requisition</span>
          </div>
          <h1 className="text-xl font-black text-foreground flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-primary" />
            {lead.name}
          </h1>
          <p className="text-xs text-muted-foreground">
            {lead.location || 'Dhaka, Bangladesh'}
            {lead.phone ? ` · ${lead.phone}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/crm/boq/builder/${lead.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-primary" />
            Open Floor-Based Builder
          </Link>
        </div>
      </div>

      {/* Mode Switcher: Simple Requisition vs Floor-Based Requisition (Never Merged) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setActiveMode('SIMPLE')}
          className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
            activeMode === 'SIMPLE'
              ? 'border-[#1f363d] bg-[#1f363d]/5 ring-2 ring-[#1f363d]/20 shadow-xs'
              : 'border-border/80 bg-card hover:bg-muted/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-foreground flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-600" />
              1. Simple Requisition
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {simpleItemsList.length} items
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Upload a file (when empty) or enter total quantities manually. Kept strictly separate from Floor-Based work.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('FLOOR_BASED')}
          className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
            activeMode === 'FLOOR_BASED'
              ? 'border-[#1f363d] bg-[#1f363d]/5 ring-2 ring-[#1f363d]/20 shadow-xs'
              : 'border-border/80 bg-card hover:bg-muted/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              2. Floor-Based Requisition
            </span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300">
              {floorSummaryRows.length} unique items
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Automatically combined from all floor/area/room-based builder work. Never merged with Simple Requisition.
          </p>
        </button>
      </div>

      {/* ─── VIEW 1: SIMPLE REQUISITION ─── */}
      {activeMode === 'SIMPLE' ? (
        <div className="space-y-4">
          {/* Action & Upload Bar */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={hasSimpleMaterials}
                onClick={() => setIsImportModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                  hasSimpleMaterials
                    ? 'bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-70'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer'
                }`}
                title={
                  hasSimpleMaterials
                    ? 'File upload is only available when no material has been added yet'
                    : 'Upload PDF, Excel, or Word requisition file'
                }
              >
                {hasSimpleMaterials ? <Lock className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                Import Requisition File
              </button>

              {hasSimpleMaterials && (
                <button
                  type="button"
                  onClick={handleClearSimple}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </button>
              )}

              <span className="text-[11px] text-muted-foreground">
                {hasSimpleMaterials
                  ? 'Upload locked because Simple Requisition already has materials. Clear All to upload a new file.'
                  : 'No materials added yet — upload a PDF/Excel/Word file or add sections manually below.'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono px-2 py-1 rounded bg-muted text-muted-foreground">
                {simpleReqNo} ({simpleStatus})
              </span>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveSimple('DRAFT')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-input bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-amber-500" />
                Save Draft
              </button>
              <button
                type="button"
                disabled={!hasSimpleMaterials}
                onClick={() => setPdfModalScope('SIMPLE')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-input bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground cursor-pointer disabled:opacity-50"
              >
                <Receipt className="w-3.5 h-3.5 text-blue-600" />
                PDF
              </button>
              <button
                type="button"
                disabled={isSaving || !hasSimpleMaterials}
                onClick={() => handleSaveSimple('SUBMITTED')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary/90 px-4 py-2 text-xs font-bold text-primary-foreground cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Submit Simple Requisition
              </button>
            </div>
          </div>

          {/* Manual Simple Requisition Editor */}
          <ExtraCard
            sections={simpleSections}
            getRowsForSection={getRowsForSection}
            onChangeRow={handleChangeRow}
            onUpdateVariant={handleUpdateVariant}
            onAddRow={handleAddRow}
            onRemoveRow={handleRemoveRow}
            onLoadPreset={() => {}}
            onLoadCabinetPreset={() => {}}
            onAddSection={handleAddSection}
            onRemoveSection={handleRemoveSection}
            onToggleSectionCollapse={handleToggleCollapse}
          />

          <div className="rounded-xl border border-border/80 bg-card p-4 space-y-2">
            <label className="text-xs font-bold text-foreground uppercase tracking-wider">
              Simple Requisition Notes
            </label>
            <textarea
              rows={2}
              value={simpleNotes}
              onChange={(e) => setSimpleNotes(e.target.value)}
              placeholder="Optional remarks for Simple Requisition..."
              className="w-full bg-background border border-input rounded-md p-2.5 text-xs text-foreground"
            />
          </div>
        </div>
      ) : (
        /* ─── VIEW 2: FLOOR-BASED REQUISITION (SEPARATED BY CATEGORY & SUB-SECTION) ─── */
        <div className="space-y-4">
          <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Combined Floor-Based Requisition ({floorSummaryRows.length} Material Types)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Aggregated from {floorRequisitions.length} floor/room-based requisition batch
                  {floorRequisitions.length === 1 ? '' : 'es'}, separated by Wall Paneling, Cabinets, Ceiling, Accessories &amp; Others.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/crm/boq/builder/${lead.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-input bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Edit in Floor-Based Builder
                </Link>
                <button
                  type="button"
                  disabled={floorSummaryRows.length === 0}
                  onClick={() => setPdfModalScope('FLOOR_BASED')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f363d] hover:bg-[#16272c] px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Export Floor-Based PDF
                </button>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {CATEGORY_FILTER_TABS.map((tab) => {
                const count =
                  tab.key === 'ALL'
                    ? floorSummaryRows.length
                    : floorSummaryRows.filter((r) => r.mainCategory === tab.key).length
                if (tab.key !== 'ALL' && count === 0) return null
                const active = floorCategoryFilter === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFloorCategoryFilter(tab.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1f363d] text-white shadow-xs'
                        : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-white/20 text-white' : 'bg-background text-foreground'}`}>
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {groupedFloorSections.length === 0 ? (
            <div className="rounded-2xl border border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
              No Floor-Based Requisition items have been created yet. Open the Floor-Based Builder to add room/floor materials.
            </div>
          ) : (
            groupedFloorSections.map((group) => (
              <div key={group.subGroupKey} className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-xs">
                <div className="bg-[#1f363d] text-white px-4 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold uppercase tracking-wider">
                      {group.subGroupLabel}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 font-semibold">
                      {group.rows.length} {group.rows.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/60 text-muted-foreground text-[10px] uppercase tracking-wider border-b border-border/70">
                      {group.isBoard ? (
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">SL</th>
                          <th className="py-2.5 px-3 w-24 text-center">Thickness</th>
                          <th className="py-2.5 px-3 min-w-[180px]">Front Laminate</th>
                          <th className="py-2.5 px-3 min-w-[180px]">Back Laminate</th>
                          <th className="py-2.5 px-3 min-w-[160px]">Base Material</th>
                          <th className="py-2.5 px-3 text-center w-28">Total Qty</th>
                          <th className="py-2.5 px-3 min-w-[200px]">Floors / Rooms</th>
                        </tr>
                      ) : (
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">SL</th>
                          <th className="py-2.5 px-3 w-48">Type</th>
                          <th className="py-2.5 px-3 min-w-[220px]">Material Description</th>
                          <th className="py-2.5 px-3 text-center w-28">Total Qty</th>
                          <th className="py-2.5 px-3 min-w-[200px]">Floors / Rooms</th>
                        </tr>
                      )}
                    </thead>
                    <tbody className="divide-y divide-border/60 bg-card">
                      {group.rows.map((row, idx) => (
                        <tr key={row.key} className="hover:bg-muted/30">
                          <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          {group.isBoard ? (
                            <>
                              <td className="py-2.5 px-3 text-center font-bold text-primary">
                                {row.thickness || '—'}
                              </td>
                              <td className="py-2.5 px-3">
                                <FinishBadgeCell value={row.frontLaminate} explicitType={row.frontLaminateType} />
                              </td>
                              <td className="py-2.5 px-3">
                                <FinishBadgeCell value={row.backLaminate} explicitType={row.backLaminateType} />
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-foreground">
                                {(row.baseMaterial || '').replace(/\s+HPL\s+Pasting$/i, '').trim() || '—'}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2.5 px-3 font-semibold text-foreground">{row.productType}</td>
                              <td className="py-2.5 px-3 font-bold text-foreground">{row.description}</td>
                            </>
                          )}
                          <td className="py-2.5 px-3 text-center font-bold text-primary whitespace-nowrap">
                            {Math.round(row.qty * 10) / 10} {row.unit}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-muted-foreground">
                            {row.sources.join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Import Modal (only for Simple Requisition when empty) */}
      {isImportModalOpen && !hasSimpleMaterials && (
        <ImportRequisitionModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportConfirm={handleImportSimpleFile}
        />
      )}

      {/* PDF Export Modal (strictly scoped to either SIMPLE or FLOOR_BASED) */}
      {pdfModalScope && (
        <RequisitionPdfExportModal
          isOpen={Boolean(pdfModalScope)}
          onClose={() => setPdfModalScope(null)}
          lead={lead}
          requisitionNo={pdfModalScope === 'SIMPLE' ? simpleReqNo : `REQ-${lead.id.slice(-6).toUpperCase()}`}
          lineItems={pdfModalScope === 'SIMPLE' ? [] : lineItems}
          areas={pdfModalScope === 'SIMPLE' ? [] : areas}
          sectionsMap={pdfModalScope === 'SIMPLE' ? simpleSectionsMap : floorCombined.sectionsMap}
          itemsMap={pdfModalScope === 'SIMPLE' ? simpleItemsMap : floorCombined.itemsMap}
          notes={pdfModalScope === 'SIMPLE' ? simpleNotes : undefined}
        />
      )}
    </div>
  )
}
