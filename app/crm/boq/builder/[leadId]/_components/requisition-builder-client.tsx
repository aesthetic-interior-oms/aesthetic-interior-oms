'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, memo } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Save,
  Send,
  Plus,
  Trash2,
  Boxes,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Search,
  Target,
  Package,
  Layers,
  Building,
  Folder,
  CheckCircle2,
  Sparkles,
  AlertCircle,
  Download,
  Wrench,
  Pin,
  FlaskConical,
  Receipt,
  Lightbulb,
  Zap,
  Check,
  X,
  Truck,
  Lock,
  Upload,
  FileSpreadsheet,
  ClipboardCheck,
} from 'lucide-react'
import { saveMaterialRequisition, createBoqAmendment, pushPartialRequisition, RequisitionItemInput } from '@/lib/boq-service'
import { DEFAULT_CABINET_CATALOG, getCabinetThicknessOptions } from '@/lib/boq-cabinet-catalog'
import {
  inferProductCategoryRule,
  UI_SECTION_CATEGORIES,
  type UiSectionCategory,
} from '@/lib/boq-product-category-map'
import { RequisitionPdfExportModal, formatMaterialItem } from './requisition-pdf-modal'
import { ImportRequisitionModal } from './import-requisition-modal'
import type { ParsedRequisitionResult } from '@/lib/requisition-file-importer'
import { toast } from '@/components/ui/sonner'
import type { BoqCopiedRowPayload } from './helpers/boq-clipboard-helper'
import {
  readGlobalBoqClipboard,
  writeGlobalBoqClipboard,
  getSectionCanonicalType,
  inferItemCanonicalType,
  BOQ_CLIPBOARD_EVENT,
} from './helpers/boq-clipboard-helper'
import type {
  QuotationDraftContent,
  QuotationSection,
  QuotationArea,
  QuotationLineItem,
} from '@/lib/quotation-types'

import type {
  RequisitionWorkCategory,
  WallPanelingSubType,
  CabinetSubType,
  AccessoriesSubType,
  ApplianceSubType,
  CeilingSubType,
  ViewModeType,
  CardSection,
  SectionsMap,
  ItemsMap,
  RequisitionFieldValue,
  SavedRequisitionItem,
  BoardVariantAttributes,
  BoqSavedAccessoryItem,
  BoqSavedApplianceItem,
  Props,
} from './types/boq-builder-types'
import {
  WORK_CATEGORIES,
  UOM_OPTIONS,
  EXTRA_KEY,
  DEFAULT_ACCESSORY_CATEGORIES,
  DEFAULT_SAVED_ACCESSORIES,
  DEFAULT_APPLIANCE_CATEGORIES,
  DEFAULT_SAVED_APPLIANCES,
  BOARD_BASE_MATERIAL_GROUPS,
  BOARD_BASE_MATERIALS,
  BOARD_LAMINATE_CATALOG,
  WALL_PANELING_SUBTYPES,
  WALL_PANEL_ONLY_SUBTYPES,
  HARDWARE_ONLY_SUBTYPES,
  HARDWARE_COLORS,
  CABINET_SUBTYPES,
  ACCESSORIES_SUBTYPES,
  APPLIANCE_SUBTYPES,
  CEILING_SUBTYPES,
  CATEGORY_COLORS,
} from './constants/boq-builder-constants'
import {
  scheduleItem,
  CEILING_LIGHTING_CATALOG,
  CEILING_LIGHTING_SCHEDULE,
  CEILING_ELECTRICAL_CATALOG,
  CEILING_ELECTRICAL_SCHEDULE,
  ELECTRICAL_WORK_SCHEDULE,
} from './constants/boq-lighting-electrical-catalogs'
import {
  SAMPLE_WALL_PANEL_ITEMS,
  SAMPLE_LOUVER_PROFILE_ITEMS,
  SAMPLE_SCREW_FASTENER_ITEMS,
  SAMPLE_NAIL_PIN_ITEMS,
  SAMPLE_ADHESIVE_CHEMICAL_ITEMS,
  SAMPLE_CABINET_CORE_BOARD_ITEMS,
  SAMPLE_CABINET_HPL_PASTING_ITEMS,
  SAMPLE_ACCESSORY_HARDWARE_ITEMS,
  SAMPLE_ACCESSORY_SERVICES_ITEMS,
  SAMPLE_CORE_APPLIANCE_ITEMS,
} from './constants/boq-seed-catalogs'

export type {
  RequisitionWorkCategory,
  WallPanelingSubType,
  CabinetSubType,
  AccessoriesSubType,
  ApplianceSubType,
  CeilingSubType,
  ViewModeType,
  CardSection,
  SectionsMap,
  ItemsMap,
  RequisitionFieldValue,
  SavedRequisitionItem,
  BoardVariantAttributes,
  BoqSavedAccessoryItem,
  BoqSavedApplianceItem,
  Props,
}
export {
  DEFAULT_ACCESSORY_CATEGORIES,
  DEFAULT_SAVED_ACCESSORIES,
  DEFAULT_APPLIANCE_CATEGORIES,
  DEFAULT_SAVED_APPLIANCES,
  CEILING_LIGHTING_CATALOG,
  CEILING_LIGHTING_SCHEDULE,
  CEILING_ELECTRICAL_CATALOG,
  CEILING_ELECTRICAL_SCHEDULE,
  ELECTRICAL_WORK_SCHEDULE,
}

import {
  sectionItemKey,
  blankItem,
  flattenItems,
  parseDimensions,
  formatDimensions,
  seedFromExisting,
  computeInitialState,
} from './helpers/boq-state-seeders'
import {
  type SaveStatus,
  type PdfTableDoc,
  type PdfRgb,
  type PdfColumnStyles,
  type RequisitionPdfTableConfig,
  getViewModeForSection,
  getWorkCategoryLabel,
  formatBdtRounded,
  safePdfText,
  safeFilePart,
  cleanPdfLabel,
  getSectionTypeLabel,
  pdfAttr,
  pdfQty,
  buildSectionPdfTable,
} from './helpers/boq-pdf-builder'
import {
  DECORATIVE_PANEL_GROUPS,
  isReadymadePanel,
  isCustomizePanel,
} from './helpers/boq-panel-classification'
import {
  GRID_CELL_INPUT,
  GRID_CELL_BOLD,
  GRID_CELL_MONO,
  GRID_CELL_NUM,
  GRID_CELL_SELECT,
  GRID_TH,
  GRID_TD,
} from './constants/boq-grid-styles'
import { QuotationProductsDrawer } from './drawer/quotation-products-drawer'
import { ProductReviewModal } from './drawer/product-review-modal'
import { UsedMaterialsPalette } from './palette/used-materials-palette'
import { EdgingTapeInput } from './inputs/edging-tape-input'
import { BoardDatalists } from './inputs/board-datalists'
import { CabinetCombobox } from './inputs/cabinet-combobox'
import { AccessoryItemCombobox } from './inputs/accessory-item-combobox'
import { ApplianceItemCombobox } from './inputs/appliance-item-combobox'
import { LaminateFinishPicker } from './inputs/laminate-finish-picker'
import { AddSectionForm, AddSectionModal, ScheduleSelection } from './sections/add-section-modal'
import { CeilingVendorWorkOrderCard, type CeilingVendorAgreement } from './ceiling-vendor-work-order-card'




























/* ─────────────────────────────────────────────
   Sub-component: Material row table
───────────────────────────────────────────── */
import { QuotationLineItemCard } from './sections/quotation-line-item-card'
import { ExtraCard } from './sections/extra-card'
import { MaterialRowsTable } from './sections/material-rows-table'
import { SectionBlock } from './sections/section-block'
import { DisabledProductHistoryCard } from './sections/disabled-product-history-card'

interface SlideSectionItemProps {
  section: CardSection
  cardKey: string
  rows: RequisitionItemInput[]
  currentSlideItemId?: string
  copiedMaterial: RequisitionItemInput | null
  copiedRowData?: BoqCopiedRowPayload | null
  boqSavedAccessories: BoqSavedAccessoryItem[]
  boqSavedAppliances: BoqSavedApplianceItem[]
  updateRow: (cardKey: string, sectionId: string, ri: number, field: keyof RequisitionItemInput, rawValue: RequisitionFieldValue) => void
  updateVariant: (cardKey: string, sectionId: string, rowIndex: number, field: keyof BoardVariantAttributes, value: string) => void
  addRow: (cardKey: string, sectionId: string, quotationLineItemId?: string) => void
  removeRow: (cardKey: string, sectionId: string, rowIndex: number) => void
  loadPresetForSection: (cardKey: string, sectionId: string, subType: WallPanelingSubType, quotationLineItemId?: string) => void
  loadCabinetPresetForSection: (cardKey: string, sectionId: string, subType: CabinetSubType, quotationLineItemId?: string) => void
  loadAccessoryPresetForSection: (cardKey: string, sectionId: string, subType: AccessoriesSubType, quotationLineItemId?: string) => void
  loadAppliancePresetForSection: (cardKey: string, sectionId: string, subType: ApplianceSubType, quotationLineItemId?: string) => void
  loadCeilingPresetForSection: (cardKey: string, sectionId: string, subType: CeilingSubType, quotationLineItemId?: string) => void
  toggleSectionCollapse: (cardKey: string, sectionId: string) => void
  removeSection: (cardKey: string, sectionId: string) => void
  handleSelectSavedAccessory: (cardKey: string, sectionId: string, rowIndex: number, item: BoqSavedAccessoryItem) => void
  handleSaveNewAccessory: (name: string, category?: string, itemCode?: string) => Promise<void> | void
  handleSelectSavedAppliance: (cardKey: string, sectionId: string, rowIndex: number, item: BoqSavedApplianceItem) => void
  handlePasteItemToSection: (item: RequisitionItemInput, targetSectionId?: string, targetCardKey?: string) => void
  handleCopyRowFromSection: (sectionId: string, rowIndex: number, cardKey?: string) => void
  boardOptions?: string[]
  prelaminatedOptions?: string[]
  hplBrands?: string[]
  docuOptions?: string[]
  onAddNewBoardFinish?: (name: string, type: 'BOARD' | 'PRELAMINATED' | 'HPL' | 'DOCU') => Promise<void> | void
  readOnly?: boolean
}

const SlideSectionItem = memo(function SlideSectionItem({
  section,
  cardKey,
  rows,
  currentSlideItemId,
  copiedMaterial,
  copiedRowData,
  boqSavedAccessories,
  boqSavedAppliances,
  updateRow,
  updateVariant,
  addRow,
  removeRow,
  loadPresetForSection,
  loadCabinetPresetForSection,
  loadAccessoryPresetForSection,
  loadAppliancePresetForSection,
  loadCeilingPresetForSection,
  toggleSectionCollapse,
  removeSection,
  handleSelectSavedAccessory,
  handleSaveNewAccessory,
  handleSelectSavedAppliance,
  handlePasteItemToSection,
  handleCopyRowFromSection,
  boardOptions,
  prelaminatedOptions,
  hplBrands,
  docuOptions,
  onAddNewBoardFinish,
  readOnly = false,
}: SlideSectionItemProps) {
  const onChange = useCallback(
    (ri: number, field: keyof RequisitionItemInput, val: RequisitionFieldValue) => {
      updateRow(cardKey, section.id, ri, field, val)
    },
    [updateRow, cardKey, section.id]
  )

  const onUpdateVariant = useCallback(
    (ri: number, field: keyof BoardVariantAttributes, val: string) => {
      updateVariant(cardKey, section.id, ri, field, val)
    },
    [updateVariant, cardKey, section.id]
  )

  const onAddRow = useCallback(() => {
    addRow(cardKey, section.id, currentSlideItemId)
  }, [addRow, cardKey, section.id, currentSlideItemId])

  const onRemoveRow = useCallback(
    (ri: number) => {
      removeRow(cardKey, section.id, ri)
    },
    [removeRow, cardKey, section.id]
  )

  const onToggleCollapse = useCallback(() => {
    toggleSectionCollapse(cardKey, section.id)
  }, [toggleSectionCollapse, cardKey, section.id])

  const onRemove = useCallback(() => {
    removeSection(cardKey, section.id)
  }, [removeSection, cardKey, section.id])

  const onPasteItem = useCallback(
    (item: RequisitionItemInput) => {
      handlePasteItemToSection(item, section.id, cardKey)
    },
    [handlePasteItemToSection, section.id, cardKey]
  )

  const onCopyRow = useCallback(
    (ri: number) => {
      handleCopyRowFromSection(section.id, ri, cardKey)
    },
    [handleCopyRowFromSection, section.id, cardKey]
  )

  const onSelectAccessory = useCallback(
    (ri: number, item: BoqSavedAccessoryItem) => {
      handleSelectSavedAccessory(cardKey, section.id, ri, item)
    },
    [handleSelectSavedAccessory, cardKey, section.id]
  )

  const onSelectAppliance = useCallback(
    (ri: number, item: BoqSavedApplianceItem) => {
      handleSelectSavedAppliance(cardKey, section.id, ri, item)
    },
    [handleSelectSavedAppliance, cardKey, section.id]
  )

  const onLoadPreset = useCallback(
    (subType: WallPanelingSubType) => {
      loadPresetForSection(cardKey, section.id, subType, currentSlideItemId)
    },
    [loadPresetForSection, cardKey, section.id, currentSlideItemId]
  )

  const onLoadCabinetPreset = useCallback(
    (subType: CabinetSubType) => {
      loadCabinetPresetForSection(cardKey, section.id, subType, currentSlideItemId)
    },
    [loadCabinetPresetForSection, cardKey, section.id, currentSlideItemId]
  )

  const onLoadAccessoryPreset = useCallback(
    (subType: AccessoriesSubType) => {
      loadAccessoryPresetForSection(cardKey, section.id, subType, currentSlideItemId)
    },
    [loadAccessoryPresetForSection, cardKey, section.id, currentSlideItemId]
  )

  const onLoadAppliancePreset = useCallback(
    (subType: ApplianceSubType) => {
      loadAppliancePresetForSection(cardKey, section.id, subType, currentSlideItemId)
    },
    [loadAppliancePresetForSection, cardKey, section.id, currentSlideItemId]
  )

  const onLoadCeilingPreset = useCallback(
    (subType: CeilingSubType) => {
      loadCeilingPresetForSection(cardKey, section.id, subType, currentSlideItemId)
    },
    [loadCeilingPresetForSection, cardKey, section.id, currentSlideItemId]
  )

  return (
    <SectionBlock
      section={section}
      rows={rows}
      onChange={onChange}
      onUpdateVariant={onUpdateVariant}
      onAddRow={onAddRow}
      onRemoveRow={onRemoveRow}
      onLoadPreset={onLoadPreset}
      onLoadCabinetPreset={onLoadCabinetPreset}
      onLoadAccessoryPreset={onLoadAccessoryPreset}
      onLoadAppliancePreset={onLoadAppliancePreset}
      onLoadCeilingPreset={onLoadCeilingPreset}
      onToggleCollapse={onToggleCollapse}
      onRemove={onRemove}
      boqSavedAccessories={boqSavedAccessories}
      onSelectSavedAccessory={onSelectAccessory}
      onSaveNewSavedAccessory={handleSaveNewAccessory}
      boqSavedAppliances={boqSavedAppliances}
      onSelectSavedAppliance={onSelectAppliance}
      onPasteItem={onPasteItem}
      onCopyRow={onCopyRow}
      copiedItem={copiedMaterial}
      copiedRowData={copiedRowData}
      boardOptions={boardOptions}
      prelaminatedOptions={prelaminatedOptions}
      hplBrands={hplBrands}
      docuOptions={docuOptions}
      onAddNewBoardFinish={onAddNewBoardFinish}
      readOnly={readOnly}
    />
  )
})

export function RequisitionBuilderClient({
  lead,
  detailQuotation,
  existingRequisition,
  allRequisitions = [],
  initialVendorAgreements = [],
  canManageCeilingWorkOrder = false,
  isBoqLeader = false,
  isPc = false,
  agreementSyncMeta,
}: Props) {
  const router = useRouter()
  const [vendorAgreements, setVendorAgreements] = useState<CeilingVendorAgreement[]>(initialVendorAgreements || [])
  const [executionModes, setExecutionModes] = useState<Record<string, 'REQUISITION' | 'WORK_ORDER'>>({})

  const reloadVendorAgreements = useCallback(async () => {
    try {
      const res = await fetch(`/api/vendors/agreements?leadId=${lead.id}`)
      const json = await res.json()
      if (json.success && Array.isArray(json.data)) {
        setVendorAgreements(json.data)
      }
    } catch (e) {
      console.error('Failed to reload vendor agreements', e)
    }
  }, [lead.id])
  const [isPending, startTransition] = useTransition()
  const [activeRequisitionId, setActiveRequisitionId] = useState<string | null>(existingRequisition?.id || null)
  const [activeRequisitionNo, setActiveRequisitionNo] = useState<string>(
    existingRequisition?.requisitionNo || 'New Draft'
  )
  const [activeRequisitionStatus, setActiveRequisitionStatus] = useState<string>(
    existingRequisition?.status || 'DRAFT'
  )
  const [isPartialPushModalOpen, setIsPartialPushModalOpen] = useState(false)
  const [isPushingPartial, setIsPushingPartial] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const [lastSavedStatus, setLastSavedStatus] = useState<SaveStatus | null>(
    existingRequisition?.status === 'SUBMITTED' ? 'SUBMITTED' : existingRequisition ? 'DRAFT' : null
  )
  const [isPdfGenerating, setIsPdfGenerating] = useState(false)
  const [isAmendmentModalOpen, setIsAmendmentModalOpen] = useState(false)
  const [amendmentText, setAmendmentText] = useState('')
  const [isSubmittingAmendment, setIsSubmittingAmendment] = useState(false)
  const [notes, setNotes] = useState<string>(existingRequisition?.notes || '')
  const [boqSavedAccessories, setBoqSavedAccessories] = useState<BoqSavedAccessoryItem[]>(DEFAULT_SAVED_ACCESSORIES)
  const [boqSavedAppliances, setBoqSavedAppliances] = useState<BoqSavedApplianceItem[]>(DEFAULT_SAVED_APPLIANCES)
  const [boardFinishCatalog, setBoardFinishCatalog] = useState<{
    boards: string[]
    prelaminated: string[]
    hpl: string[]
    docu: string[]
  }>({
    boards: BOARD_BASE_MATERIALS,
    prelaminated: ['Champagne Gold', 'Elegent', 'Starlight', 'Starlight White', 'Rose Gold'],
    hpl: DEFAULT_CABINET_CATALOG.hplBrands,
    docu: ['Glossy', 'Soft matt', 'White Duco', 'Satin Matt'],
  })

  const [headerVisible, setHeaderVisible] = useState(true)
  const [isTopDrawerOpen, setIsTopDrawerOpen] = useState(false)
  const headerAutoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastScrollTopRef = useRef(0)

  useEffect(() => {
    const scrollEl = document.querySelector('main')

    const handleScroll = () => {
      const top = scrollEl ? scrollEl.scrollTop : window.scrollY
      const prev = lastScrollTopRef.current
      lastScrollTopRef.current = top

      if (top <= 40) {
        // Always show at the very top
        setHeaderVisible(true)
        if (headerAutoCloseTimerRef.current) {
          clearTimeout(headerAutoCloseTimerRef.current)
          headerAutoCloseTimerRef.current = null
        }
        return
      }

      const scrollingUp = top < prev

      if (scrollingUp) {
        // Scrolling up → show header immediately
        setHeaderVisible(true)
        if (headerAutoCloseTimerRef.current) {
          clearTimeout(headerAutoCloseTimerRef.current)
          headerAutoCloseTimerRef.current = null
        }
      } else {
        // Scrolling down → start 3s auto-close timer (only if not manually expanded)
        if (!isTopDrawerOpen) {
          if (headerAutoCloseTimerRef.current) {
            clearTimeout(headerAutoCloseTimerRef.current)
          }
          headerAutoCloseTimerRef.current = setTimeout(() => {
            setHeaderVisible(false)
            headerAutoCloseTimerRef.current = null
          }, 3000)
        }
      }
    }

    scrollEl?.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      scrollEl?.removeEventListener('scroll', handleScroll)
      window.removeEventListener('scroll', handleScroll)
      if (headerAutoCloseTimerRef.current) {
        clearTimeout(headerAutoCloseTimerRef.current)
      }
    }
  }, [isTopDrawerOpen])

  // When the user manually opens the drawer panel, keep header visible
  useEffect(() => {
    if (isTopDrawerOpen) {
      setHeaderVisible(true)
      if (headerAutoCloseTimerRef.current) {
        clearTimeout(headerAutoCloseTimerRef.current)
        headerAutoCloseTimerRef.current = null
      }
    }
  }, [isTopDrawerOpen])

  // isDrawerExpanded = the metadata/KPI sub-panel inside the header is open
  const isDrawerExpanded = isTopDrawerOpen

  useEffect(() => {
    fetch('/api/boq/saved-accessories')
      .then((r) => r.json())
      .then((data: { success: boolean; items?: BoqSavedAccessoryItem[] }) => {
        if (data.success && data.items && data.items.length > 0) setBoqSavedAccessories(data.items)
      })
      .catch(() => {})

    fetch('/api/boq/saved-appliances')
      .then((r) => r.json())
      .then((data: { success: boolean; items?: BoqSavedApplianceItem[] }) => {
        if (data.success && data.items && data.items.length > 0) setBoqSavedAppliances(data.items)
      })
      .catch(() => {})

    fetch('/api/boq/board-finishes')
      .then((r) => r.json())
      .then((data: { success: boolean; items?: any[] }) => {
        if (data.success && Array.isArray(data.items) && data.items.length > 0) {
          const boards = data.items.filter((i: any) => i.type === 'BOARD').map((i: any) => i.name)
          const prelaminated = data.items.filter((i: any) => i.type === 'PRELAMINATED').map((i: any) => i.name)
          const hpl = data.items.filter((i: any) => i.type === 'HPL').map((i: any) => i.name)
          const docu = data.items.filter((i: any) => i.type === 'DOCU').map((i: any) => i.name)

          setBoardFinishCatalog({
            boards: boards.length > 0 ? boards : BOARD_BASE_MATERIALS,
            prelaminated: prelaminated.length > 0 ? prelaminated : ['Champagne Gold', 'Elegent', 'Starlight'],
            hpl: hpl.length > 0 ? hpl : DEFAULT_CABINET_CATALOG.hplBrands,
            docu: docu.length > 0 ? docu : ['Glossy', 'Soft matt', 'White Duco'],
          })
        }
      })
      .catch(() => {})
  }, [])

  // ── Per-section architecture state ──
  const [sectionsMap, setSectionsMap] = useState<SectionsMap>(() => computeInitialState(existingRequisition).sectionsMap)
  const [itemsMap, setItemsMap] = useState<ItemsMap>(() => computeInitialState(existingRequisition).itemsMap)

  // ── Parse quotation content ──
  const quotation = useMemo<QuotationDraftContent | null>(() => {
    if (!detailQuotation?.content) return null
    try {
      const c = detailQuotation.content
      return typeof c === 'string' ? (JSON.parse(c) as QuotationDraftContent) : (c as QuotationDraftContent)
    } catch {
      return null
    }
  }, [detailQuotation])

  const disabledItemIdSet = useMemo(() => {
    const set = new Set<string>(agreementSyncMeta?.disabledItemIds ?? [])
    for (const li of quotation?.lineItems ?? []) {
      if (!li.included && (agreementSyncMeta?.hasActiveAgreementSubmission || (agreementSyncMeta?.historicalItemsByLineItemId?.[li.id]?.length ?? 0) > 0)) {
        set.add(li.id)
      }
    }
    return set
  }, [agreementSyncMeta, quotation])

  const newlyAddedItemIdSet = useMemo(
    () => new Set<string>(agreementSyncMeta?.newlyAddedItemIds ?? []),
    [agreementSyncMeta]
  )

  const disabledItemNotes = agreementSyncMeta?.disabledItemNotes ?? {}
  const historicalItemsByLineItemId = agreementSyncMeta?.historicalItemsByLineItemId ?? {}

  const getProductSyncStatus = useCallback(
    (li: QuotationLineItem): 'ACTIVE' | 'DISABLED' | 'NEW' => {
      if (!li.included || disabledItemIdSet.has(li.id)) return 'DISABLED'
      if (newlyAddedItemIdSet.has(li.id)) return 'NEW'
      return 'ACTIVE'
    },
    [disabledItemIdSet, newlyAddedItemIdSet]
  )

  const sections = useMemo<QuotationSection[]>(() => quotation?.sections ?? [], [quotation])
  const areas = useMemo<QuotationArea[]>(() => quotation?.areas ?? [], [quotation])
  const lineItems = useMemo<QuotationLineItem[]>(
    () =>
      (quotation?.lineItems ?? []).filter(
        (li) =>
          li.included ||
          disabledItemIdSet.has(li.id) ||
          (historicalItemsByLineItemId[li.id]?.length ?? 0) > 0 ||
          Boolean(agreementSyncMeta?.hasActiveAgreementSubmission)
      ),
    [quotation, disabledItemIdSet, historicalItemsByLineItemId, agreementSyncMeta?.hasActiveAgreementSubmission]
  )

  const areaMap = useMemo(() => {
    const m = new Map<string, QuotationArea>()
    for (const a of areas) m.set(a.id, a)
    return m
  }, [areas])

  // ── Product slides for Level 1 focus view ──
  const productSlides = useMemo(() => {
    const slides: {
      id: string
      type: 'LINE_ITEM' | 'EXTRA'
      index: number
      title: string
      floorId?: string
      areaId?: string
      areaName?: string
      sectionName?: string
      amount: number
      quantity?: number
      unit?: string
      materials?: string | null
      item?: QuotationLineItem
      quotationStatus?: 'ACTIVE' | 'DISABLED' | 'NEW'
      disabledNote?: string | null
    }[] = []

    let idx = 1
    for (const s of sections) {
      const sItems = lineItems.filter((li) => li.sectionId === s.id)
      for (const li of sItems) {
        const area = li.areaId ? areaMap.get(li.areaId) : undefined
        const quotationStatus = getProductSyncStatus(li)
        slides.push({
          id: li.id,
          type: 'LINE_ITEM',
          index: idx++,
          title: li.description,
          floorId: s.id,
          areaId: li.areaId,
          areaName: area?.name,
          sectionName: s.name,
          amount: li.amount,
          quantity: li.quantity,
          unit: li.unit,
          materials: li.materials,
          item: li,
          quotationStatus,
          disabledNote: disabledItemNotes[li.id] ?? null,
        })
      }
    }

    // Include line items without matching section if any
    const assignedIds = new Set(slides.map((s) => s.id))
    for (const li of lineItems) {
      if (!assignedIds.has(li.id)) {
        const area = li.areaId ? areaMap.get(li.areaId) : undefined
        const quotationStatus = getProductSyncStatus(li)
        slides.push({
          id: li.id,
          type: 'LINE_ITEM',
          index: idx++,
          title: li.description,
          floorId: li.sectionId,
          areaId: li.areaId,
          areaName: area?.name,
          sectionName: 'General',
          amount: li.amount,
          quantity: li.quantity,
          unit: li.unit,
          materials: li.materials,
          item: li,
          quotationStatus,
          disabledNote: disabledItemNotes[li.id] ?? null,
        })
      }
    }

    // Always include Extra & General Materials as the last slide
    slides.push({
      id: EXTRA_KEY,
      type: 'EXTRA',
      index: idx,
      title: 'Extra & General Materials',
      sectionName: 'Site Supplies & Sundries',
      amount: 0,
    })

    return slides
  }, [sections, lineItems, areaMap, getProductSyncStatus, disabledItemNotes])

  // ── Slide view and drawer navigation state (persisted across refresh) ──
  const [activeSlideIndex, setActiveSlideIndex] = useState(() => {
    if (typeof window === 'undefined') return 0
    try {
      const sp = new URLSearchParams(window.location.search)
      const slideParam = sp.get('slide')
      if (slideParam !== null) {
        const parsed = parseInt(slideParam, 10)
        if (!isNaN(parsed) && parsed >= 0) return parsed
      }
      const stored = localStorage.getItem(`boq_active_slide_${lead.id}`)
      if (stored !== null) {
        const parsed = parseInt(stored, 10)
        if (!isNaN(parsed) && parsed >= 0) return parsed
      }
    } catch {
      // ignore
    }
    return 0
  })
  const [slideDirection, setSlideDirection] = useState<'left' | 'right'>('right')
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [viewModePreference, setViewModePreference] = useState<'SLIDE' | 'ALL' | 'TOTAL'>('SLIDE')
  const [isAddSectionModalOpen, setIsAddSectionModalOpen] = useState(false)
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false)
  const [isUsedPaletteOpen, setIsUsedPaletteOpen] = useState(false)

  // Helper: navigate slides with direction tracking
  const goToSlide = useCallback((indexOrUpdater: number | ((prev: number) => number)) => {
    setActiveSlideIndex((prev) => {
      const next = typeof indexOrUpdater === 'function' ? indexOrUpdater(prev) : indexOrUpdater
      const clamped = Math.min(Math.max(0, next), Math.max(0, productSlides.length - 1))
      setSlideDirection(clamped >= prev ? 'right' : 'left')
      return clamped
    })
  }, [productSlides.length])

  const safeSlideIndex = Math.min(Math.max(0, activeSlideIndex), Math.max(0, productSlides.length - 1))
  const currentSlide = productSlides[safeSlideIndex] ?? productSlides[0]
  const currentCardKey = currentSlide?.id ?? EXTRA_KEY
  const currentSlideSections = sectionsMap[currentCardKey] ?? []

  // Check if current active product is a Ceiling item
  const isCurrentSlideCeiling = useMemo(() => {
    if (!currentSlide || currentSlide.type !== 'LINE_ITEM') return false
    const title = (currentSlide.title || '').toLowerCase()
    const materials = (currentSlide.materials || '').toLowerCase()
    const secName = (currentSlide.sectionName || '').toLowerCase()
    const rule = inferProductCategoryRule(currentSlide.title)

    const hasCeilingAgreement = vendorAgreements.some(
      (ag) => ag.quotationLineItemId === currentSlide.item?.id && ag.workCategory === 'CEILING'
    )
    const hasCeilingSection = (sectionsMap[currentCardKey] || []).some((s) => s.category === 'CEILING')

    return (
      rule.defaultUiCategory === 'CEILING' ||
      title.includes('ceiling') ||
      materials.includes('ceiling') ||
      secName.includes('ceiling') ||
      hasCeilingAgreement ||
      hasCeilingSection
    )
  }, [currentSlide, vendorAgreements, sectionsMap, currentCardKey])

  // Active ceiling work order for current slide line item (if any)
  const currentSlideCeilingWorkOrder = useMemo(() => {
    if (!currentSlide?.item?.id) return null
    return (
      vendorAgreements.find(
        (ag) =>
          ag.quotationLineItemId === currentSlide.item?.id &&
          ag.workCategory === 'CEILING'
      ) ||
      vendorAgreements.find(
        (ag) => ag.workCategory === 'CEILING' && ag.workScope?.toLowerCase().includes(currentSlide.title.toLowerCase())
      ) ||
      null
    )
  }, [vendorAgreements, currentSlide])

  const currentExecutionMode = useMemo<'REQUISITION' | 'WORK_ORDER'>(() => {
    if (executionModes[currentCardKey]) return executionModes[currentCardKey]
    if (currentSlideCeilingWorkOrder) return 'WORK_ORDER'
    return 'REQUISITION'
  }, [executionModes, currentCardKey, currentSlideCeilingWorkOrder])

  // Restore slide by product ID if products reordered or on fresh mount
  useEffect(() => {
    try {
      const storedProdId = localStorage.getItem(`boq_active_product_${lead.id}`)
      if (storedProdId) {
        const idx = productSlides.findIndex((s) => s.id === storedProdId)
        if (idx !== -1 && idx !== activeSlideIndex) {
          setActiveSlideIndex(idx)
        }
      }
    } catch {
      // ignore
    }
  }, [lead.id, productSlides])

  // Sync active slide to localStorage & URL query param so refresh stays on this exact product
  useEffect(() => {
    try {
      localStorage.setItem(`boq_active_slide_${lead.id}`, String(safeSlideIndex))
      if (currentSlide?.id) {
        localStorage.setItem(`boq_active_product_${lead.id}`, currentSlide.id)
      }
      const url = new URL(window.location.href)
      if (url.searchParams.get('slide') !== String(safeSlideIndex)) {
        url.searchParams.set('slide', String(safeSlideIndex))
        window.history.replaceState({}, '', url.toString())
      }
    } catch {
      // ignore
    }
  }, [safeSlideIndex, currentSlide?.id, lead.id])

  // ── Active section detection for bottom smart action bar (IntersectionObserver) ──
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const visibleSectionRatios = useRef(new Map<string, number>())

  useEffect(() => {
    visibleSectionRatios.current.clear()

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const sectionId = entry.target.getAttribute('data-boq-section-id')
          if (!sectionId) return
          if (entry.isIntersecting) {
            visibleSectionRatios.current.set(sectionId, entry.intersectionRatio)
          } else {
            visibleSectionRatios.current.delete(sectionId)
          }
        })

        const mostVisible = [...visibleSectionRatios.current.entries()].sort((a, b) => b[1] - a[1])[0]
        if (mostVisible) {
          setActiveSectionId(mostVisible[0])
        }
      },
      {
        rootMargin: '-10% 0px -40% 0px',
        threshold: [0, 0.25, 0.5, 0.75, 1],
      }
    )

    const sectionElements = document.querySelectorAll('[data-boq-section-id]')
    sectionElements.forEach((el) => observer.observe(el))

    return () => {
      observer.disconnect()
    }
  }, [sectionsMap, safeSlideIndex, viewModePreference])

  const effectiveActiveSectionId = useMemo(() => {
    if (activeSectionId && currentSlideSections.some((s) => s.id === activeSectionId)) {
      return activeSectionId
    }
    return currentSlideSections[0]?.id ?? null
  }, [activeSectionId, currentSlideSections])

  const activeSectionObj = useMemo(
    () => currentSlideSections.find((s) => s.id === effectiveActiveSectionId) ?? currentSlideSections[0] ?? null,
    [currentSlideSections, effectiveActiveSectionId]
  )

  const activeSectionName = useMemo(() => {
    if (!activeSectionObj) return null
    return getSectionTypeLabel(activeSectionObj)
  }, [activeSectionObj])

  // ── Keyboard shortcuts: ArrowLeft / Right for slides, Esc for drawer ──
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Don't intercept if user is typing in an input, textarea, select, or editable element
      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable ||
        target?.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return
      }

      // If a modal or palette is open, don't navigate slides on arrow keys
      if (isAddSectionModalOpen || isPdfModalOpen || isAmendmentModalOpen) {
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goToSlide((prev) => Math.max(0, prev - 1))
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))
      } else if (event.key === 'Escape') {
        if (isDrawerOpen) {
          event.preventDefault()
          setIsDrawerOpen(false)
        } else if (isUsedPaletteOpen) {
          event.preventDefault()
          setIsUsedPaletteOpen(false)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [productSlides.length, isDrawerOpen, isUsedPaletteOpen, isAddSectionModalOpen, isPdfModalOpen, isAmendmentModalOpen, goToSlide])

  // ── Section helpers ──
  const getSectionsForCard = (cardKey: string): CardSection[] => sectionsMap[cardKey] ?? []

  const getRowsForSection = (cardKey: string, sectionId: string): RequisitionItemInput[] =>
    itemsMap[sectionItemKey(cardKey, sectionId)] ?? []

  const addSection = (
    cardKey: string,
    category: RequisitionWorkCategory,
    wallPanelingSubType?: WallPanelingSubType,
    cabinetSubType?: CabinetSubType,
    accessoriesSubType?: AccessoriesSubType,
    applianceSubType?: ApplianceSubType,
    ceilingSubType?: CeilingSubType,
    quotationLineItemId?: string,
    includeSourceSchedule = false,
  ) => {
    if (disabledItemIdSet.has(cardKey)) {
      toast.warning('This product is disabled in the Agreement Quotation. Existing requisitions are read-only.')
      return
    }
    const isElectrical = category === 'ELECTRICAL_WORK' || (category === 'CEILING' && ceilingSubType === 'ELECTRICAL_DEVICES')
    const isLighting = category === 'CEILING' && ceilingSubType !== 'ELECTRICAL_DEVICES'
    const scheduleKey = isLighting ? 'ceiling-light-xl-v2' : isElectrical ? 'ceiling-electrical-xl-v1' : null
    if (includeSourceSchedule && scheduleKey) {
      const alreadyLoaded = (sectionsMap[cardKey] ?? []).some((section) =>
        (itemsMap[sectionItemKey(cardKey, section.id)] ?? []).some((item) => item.variantAttributes?.sourceScheduleKey === scheduleKey),
      )
      if (alreadyLoaded) {
        toast.warning(`The ${isLighting ? 'ceiling lighting' : 'electrical devices'} schedule is already loaded for this quotation item. Add rows to the existing section instead of importing it again.`)
        return
      }
    }
    const sectionId = `section-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const initialRows = includeSourceSchedule && isLighting
      ? CEILING_LIGHTING_SCHEDULE.map((item) => ({ ...item, quotationLineItemId, variantAttributes: { ...(item.variantAttributes || {}), ceilingSubType: 'CEILING_LIGHTING' } }))
      : includeSourceSchedule && isElectrical
      ? ELECTRICAL_WORK_SCHEDULE.map((item) => ({ ...item, quotationLineItemId, variantAttributes: { ...(item.variantAttributes || {}), ceilingSubType: 'ELECTRICAL_DEVICES' } }))
      : category === 'APPLIANCES' && applianceSubType === 'CORE_APPLIANCES'
      ? SAMPLE_CORE_APPLIANCE_ITEMS.map((item) => ({
          ...item,
          quotationLineItemId,
          variantAttributes: { ...(item.variantAttributes || {}), applianceSubType },
        }))
      : (() => {
          const item = blankItem(category, wallPanelingSubType, cabinetSubType, accessoriesSubType, applianceSubType, ceilingSubType, quotationLineItemId)
          // Auto-set srNo '1' for first cabinet row
          if (category === 'CABINETS_CLOSETS') {
            item.variantAttributes = { ...item.variantAttributes, srNo: '1', lineNo: '1' }
          }
          return [item]
        })()

    setSectionsMap((prev) => ({
      ...prev,
      [cardKey]: [...(prev[cardKey] ?? []), { id: sectionId, category, wallPanelingSubType, cabinetSubType, accessoriesSubType, applianceSubType, ceilingSubType, collapsed: false }],
    }))
    setItemsMap((prev) => ({
      ...prev,
      [sectionItemKey(cardKey, sectionId)]: initialRows,
    }))
  }


  const removeSection = useCallback((cardKey: string, sectionId: string) => {
    if (disabledItemIdSet.has(cardKey)) {
      toast.warning('Cannot delete requisitions for a disabled quotation product.')
      return
    }
    setSectionsMap((prev) => ({
      ...prev,
      [cardKey]: (prev[cardKey] ?? []).filter((s) => s.id !== sectionId),
    }))
    setItemsMap((prev) => {
      const next = { ...prev }
      delete next[sectionItemKey(cardKey, sectionId)]
      return next
    })
  }, [disabledItemIdSet])

  const toggleSectionCollapse = useCallback((cardKey: string, sectionId: string) => {
    setSectionsMap((prev) => ({
      ...prev,
      [cardKey]: (prev[cardKey] ?? []).map((s) => (s.id === sectionId ? { ...s, collapsed: !s.collapsed } : s)),
    }))
  }, [])

  const updateRow = useCallback((cardKey: string, sectionId: string, rowIndex: number, field: keyof RequisitionItemInput, rawValue: RequisitionFieldValue) => {
    if (disabledItemIdSet.has(cardKey)) return
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => {
      const rows = [...(prev[key] ?? [])]
      const current = { ...rows[rowIndex], [field]: rawValue }
      if (field === 'netQuantity' && current.variantAttributes?.sourceScheduleKey) {
        const confirmed = rawValue !== '' && rawValue !== null && rawValue !== undefined && Number.isFinite(Number(rawValue))
        current.variantAttributes = { ...current.variantAttributes, sourceQuantityStatus: confirmed ? 'CONFIRMED' : 'NEEDS_CONFIRMATION' }
        if (confirmed && current.remarks?.includes('Quantity not specified in source list')) current.remarks = ''
      }
      if (field === 'netQuantity' || field === 'wastagePercent') {
        const net = Number(field === 'netQuantity' ? rawValue : current.netQuantity) || 0
        const waste = Number(field === 'wastagePercent' ? rawValue : current.wastagePercent) || 0
        current.finalQuantity = Math.round(net * (1 + waste / 100) * 100) / 100
      }
      rows[rowIndex] = current
      return { ...prev, [key]: rows }
    })
  }, [])

  const updateVariant = useCallback((cardKey: string, sectionId: string, rowIndex: number, field: keyof BoardVariantAttributes, value: string) => {
    if (disabledItemIdSet.has(cardKey)) return
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => {
      const rows = [...(prev[key] ?? [])]
      const current = { ...rows[rowIndex] }
      const prevAttrs: BoardVariantAttributes = current.variantAttributes || {}
      const nextAttrs = { ...prevAttrs, [field]: value }
      // Auto-rebuild dimensions string when any individual dimension field changes
      if (field === 'dimW' || field === 'dimH' || field === 'dimD') {
        nextAttrs.dimensions = formatDimensions(nextAttrs.dimW, nextAttrs.dimD, nextAttrs.dimH)
      }
      // Auto-configure PVC Base Material: 3mm thickness, empty front/back laminate, no edging tape, Waterproof Backing usage
      if (field === 'baseMaterial' || field === 'coreSubstrateType') {
        const lower = (value || '').toLowerCase()
        if (lower.includes('pvc')) {
          nextAttrs.coreThickness = '3mm'
          nextAttrs.laminateTopSurface = ''
          nextAttrs.boardLaminateType = undefined
          nextAttrs.surfaceCodeFinish = ''
          nextAttrs.boardBackLaminateType = undefined
          nextAttrs.frontLaminateCode = ''
          nextAttrs.laminateFinishDetails = ''
          nextAttrs.frontLaminateType = undefined
          nextAttrs.backLaminateCode = ''
          nextAttrs.backLaminateType = undefined
          nextAttrs.isHplPasting = false
          nextAttrs.edgingTapeQty = ''
          nextAttrs.functionalUsage = 'Waterproof Backing'
          nextAttrs.usage = 'Waterproof Backing'
          current.productionPhase = 'Waterproof Backing'
          current.materialName = value
        }
      }
      if (field === 'usage' || field === 'functionalUsage') {
        const lower = (value || '').toLowerCase()
        if (lower.includes('waterproof')) {
          nextAttrs.coreThickness = '3mm'
        }
      }
      current.variantAttributes = nextAttrs
      const specParts = [
        nextAttrs.coreThickness || nextAttrs.profileType || nextAttrs.fastenerType || nextAttrs.nailType || nextAttrs.chemicalClass || nextAttrs.accessoryCategory || nextAttrs.serviceCategory || nextAttrs.brandModelCode,
        nextAttrs.baseMaterial || nextAttrs.coreSubstrateType || nextAttrs.material || nextAttrs.lengthInches || nextAttrs.lengthSpec || nextAttrs.applicationMethod || nextAttrs.itemCode || nextAttrs.quantityUnit || nextAttrs.outerDimensions,
        nextAttrs.laminateTopSurface || nextAttrs.laminateFinishDetails || nextAttrs.frontLaminateCode || nextAttrs.accentFinish || nextAttrs.gaugeSize || nextAttrs.thicknessSpec || nextAttrs.dimensions || nextAttrs.rateType || nextAttrs.cabinetNicheCutOutSize,
        nextAttrs.surfaceCodeFinish || nextAttrs.backLaminateCode || nextAttrs.sideSpecification || nextAttrs.codeVariant || nextAttrs.materialFinish || nextAttrs.unitPrice || nextAttrs.estimatedTotal || nextAttrs.mepUtilityRequirements,
      ].filter(Boolean)
      if (specParts.length > 0) current.specifications = specParts.join(' | ')
      rows[rowIndex] = current
      return { ...prev, [key]: rows }
    })
  }, [sectionsMap])

  const addRow = useCallback((cardKey: string, sectionId: string, quotationLineItemId?: string) => {
    if (disabledItemIdSet.has(cardKey)) {
      toast.warning('Cannot add requisitions for a disabled quotation product.')
      return
    }
    const sectionInfo = (sectionsMap[cardKey] ?? []).find((s) => s.id === sectionId)
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => {
      const existingRows = prev[key] ?? []
      const newItem = blankItem(
        sectionInfo?.category ?? 'WALL_PANELING',
        sectionInfo?.wallPanelingSubType,
        sectionInfo?.cabinetSubType,
        sectionInfo?.accessoriesSubType,
        sectionInfo?.applianceSubType,
        sectionInfo?.ceilingSubType,
        quotationLineItemId
      )
      // Auto-increment srNo for cabinet rows
      if (sectionInfo?.category === 'CABINETS_CLOSETS') {
        const nextSrNo = String(existingRows.length + 1)
        newItem.variantAttributes = { ...newItem.variantAttributes, srNo: nextSrNo, lineNo: nextSrNo }
      }
      return { ...prev, [key]: [...existingRows, newItem] }
    })
  }, [sectionsMap])

  const removeRow = useCallback((cardKey: string, sectionId: string, rowIndex: number) => {
    if (disabledItemIdSet.has(cardKey)) {
      toast.warning('Cannot delete requisitions for a disabled quotation product.')
      return
    }
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: (prev[key] ?? []).filter((_, i) => i !== rowIndex) }))
  }, [disabledItemIdSet])

  const [copiedRowData, setCopiedRowData] = useState<BoqCopiedRowPayload | null>(() => {
    return readGlobalBoqClipboard()
  })

  const copiedMaterial = copiedRowData?.item ?? null

  useEffect(() => {
    const handleSync = () => {
      setCopiedRowData(readGlobalBoqClipboard())
    }
    const handleCustom = (e: Event) => {
      const customEvt = e as CustomEvent<BoqCopiedRowPayload>
      if (customEvt && customEvt.detail) {
        setCopiedRowData(customEvt.detail)
      } else {
        handleSync()
      }
    }
    window.addEventListener('storage', handleSync)
    window.addEventListener(BOQ_CLIPBOARD_EVENT as any, handleCustom)
    return () => {
      window.removeEventListener('storage', handleSync)
      window.removeEventListener(BOQ_CLIPBOARD_EVENT as any, handleCustom)
    }
  }, [])

  const handleCopyMaterial = useCallback((item: RequisitionItemInput, explicitSection?: CardSection) => {
    const typeMeta = explicitSection ? getSectionCanonicalType(explicitSection) : inferItemCanonicalType(item)
    const payload: BoqCopiedRowPayload = {
      item,
      category: explicitSection?.category || item.workCategory,
      wallPanelingSubType: explicitSection?.wallPanelingSubType,
      cabinetSubType: explicitSection?.cabinetSubType,
      accessoriesSubType: explicitSection?.accessoriesSubType,
      applianceSubType: explicitSection?.applianceSubType,
      ceilingSubType: explicitSection?.ceilingSubType,
      typeKey: typeMeta.typeKey,
      typeLabel: typeMeta.typeLabel,
      copiedAt: Date.now(),
    }
    setCopiedRowData(payload)
    writeGlobalBoqClipboard(payload)
    const displayName = item.materialName?.trim() || 'Material row'
    toast.info(`Copied row from "${typeMeta.typeLabel}". Ready to paste into matching sections.`, {
      description: displayName,
    })
  }, [])

  const handleCopyRowFromSection = useCallback((sectionId: string, rowIndex: number, cardKey?: string) => {
    const cKey = cardKey || currentCardKey
    const key = sectionItemKey(cKey, sectionId)
    const rows = itemsMap[key] ?? []
    const targetItem = rows[rowIndex]
    if (!targetItem) return

    const cardSections = sectionsMap[cKey] ?? []
    const sec = cardSections.find((s) => s.id === sectionId)
    const typeMeta = sec ? getSectionCanonicalType(sec) : inferItemCanonicalType(targetItem)

    const payload: BoqCopiedRowPayload = {
      item: targetItem,
      sourceSectionId: sectionId,
      sourceCardKey: cKey,
      category: sec?.category || targetItem.workCategory,
      wallPanelingSubType: sec?.wallPanelingSubType,
      cabinetSubType: sec?.cabinetSubType,
      accessoriesSubType: sec?.accessoriesSubType,
      applianceSubType: sec?.applianceSubType,
      ceilingSubType: sec?.ceilingSubType,
      typeKey: typeMeta.typeKey,
      typeLabel: typeMeta.typeLabel,
      copiedAt: Date.now(),
    }

    setCopiedRowData(payload)
    writeGlobalBoqClipboard(payload)

    const displayName = targetItem.materialName?.trim() || 'Material row'
    toast.info(`Copied row from "${typeMeta.typeLabel}". Ready to paste into matching sections.`, {
      description: displayName,
    })
  }, [currentCardKey, itemsMap, sectionsMap])

  const handlePasteItemToSection = useCallback((item: RequisitionItemInput, targetSectionId?: string, targetCardKey?: string) => {
    const cardKey = targetCardKey || currentCardKey
    if (disabledItemIdSet.has(cardKey)) {
      toast.warning('Cannot paste items into a disabled quotation product.')
      return
    }
    const cardSections = sectionsMap[cardKey] ?? []
    const secId = targetSectionId || activeSectionObj?.id || cardSections[0]?.id

    if (!secId) {
      toast.error('Please add a section first before pasting materials.')
      return
    }

    const targetSec = cardSections.find((s) => s.id === secId)
    if (!targetSec) {
      toast.error('Target section not found.')
      return
    }

    const targetTypeMeta = getSectionCanonicalType(targetSec)

    // Determine the source type of the item being pasted
    const isClipboardMatch = copiedRowData && (
      (copiedRowData.item.id && copiedRowData.item.id === item.id) ||
      copiedRowData.item.materialName === item.materialName
    )
    const sourceMeta = isClipboardMatch
      ? { typeKey: copiedRowData.typeKey, typeLabel: copiedRowData.typeLabel }
      : inferItemCanonicalType(item)

    // Strict validation: cannot paste into a different section type or subtype
    if (sourceMeta.typeKey !== targetTypeMeta.typeKey) {
      toast.error(
        `Cannot paste into "${targetTypeMeta.typeLabel}". Copied row is for "${sourceMeta.typeLabel}". Data can only be pasted into the same type.`,
        {
          duration: 4500,
        }
      )
      return
    }

    const key = sectionItemKey(cardKey, secId)
    setItemsMap((prev) => {
      const existingRows = prev[key] ?? []
      const clonedItem: RequisitionItemInput = {
        ...item,
        id: `copied-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        quotationLineItemId: cardKey !== EXTRA_KEY ? cardKey : undefined,
        variantAttributes: {
          ...(item.variantAttributes || {}),
          ...(targetSec.wallPanelingSubType ? { wpSubType: targetSec.wallPanelingSubType } : {}),
          ...(targetSec.cabinetSubType ? { cabinetSubType: targetSec.cabinetSubType } : {}),
          ...(targetSec.accessoriesSubType ? { accessoriesSubType: targetSec.accessoriesSubType } : {}),
          ...(targetSec.applianceSubType ? { applianceSubType: targetSec.applianceSubType } : {}),
          ...(targetSec.ceilingSubType ? { ceilingSubType: targetSec.ceilingSubType } : {}),
        },
      }

      // If cabinet row, ensure appropriate srNo
      if (targetSec.category === 'CABINETS_CLOSETS') {
        const nextSrNo = String(existingRows.length + 1)
        clonedItem.variantAttributes = { ...clonedItem.variantAttributes, srNo: nextSrNo, lineNo: nextSrNo }
      }

      // If existing section has only 1 empty row, replace it
      const firstRow = existingRows[0]
      const isFirstEmpty = existingRows.length === 1 && (
        !firstRow?.materialName || firstRow?.materialName.trim() === '' || firstRow?.materialName === 'Board'
      ) && (
        !firstRow?.variantAttributes?.baseMaterial &&
        !firstRow?.variantAttributes?.laminateTopSurface &&
        !firstRow?.variantAttributes?.profileType &&
        !firstRow?.variantAttributes?.fastenerType &&
        !firstRow?.variantAttributes?.itemCode
      )

      if (isFirstEmpty) {
        return { ...prev, [key]: [clonedItem] }
      }

      return { ...prev, [key]: [...existingRows, clonedItem] }
    })

    if (targetSec.collapsed) {
      toggleSectionCollapse(cardKey, secId)
    }
    setTimeout(() => {
      document.getElementById(`section-dom-${secId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      })
    }, 150)

    const itemName = item.materialName?.trim() || 'Material'
    toast.success(`Pasted "${itemName}" into "${targetTypeMeta.typeLabel}".`)
  }, [activeSectionObj, copiedRowData, currentCardKey, sectionsMap, toggleSectionCollapse])

  const loadPresetForSection = useCallback((cardKey: string, sectionId: string, subType: WallPanelingSubType, quotationLineItemId?: string) => {
    const presetMap: Record<WallPanelingSubType, RequisitionItemInput[]> = {
      CORE_BOARDS: SAMPLE_WALL_PANEL_ITEMS,
      LOUVERS_PROFILES: SAMPLE_LOUVER_PROFILE_ITEMS,
      SCREWS_FASTENERS: SAMPLE_SCREW_FASTENER_ITEMS,
      NAILS_PINS: SAMPLE_NAIL_PIN_ITEMS,
      ADHESIVES: SAMPLE_ADHESIVE_CHEMICAL_ITEMS,
    }
    const presetItems = presetMap[subType].map((item) => ({
      ...item,
      quotationLineItemId,
      variantAttributes: { ...(item.variantAttributes || {}), wpSubType: subType },
    }))
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), ...presetItems] }))
  }, [])

  const loadCabinetPresetForSection = useCallback((cardKey: string, sectionId: string, subType: CabinetSubType, quotationLineItemId?: string) => {
    const presetMap: Record<CabinetSubType, RequisitionItemInput[]> = {
      BOARD_SPEC: SAMPLE_CABINET_CORE_BOARD_ITEMS,
      CORE_BOARD_SPEC: SAMPLE_CABINET_CORE_BOARD_ITEMS,
      HPL_PASTING: SAMPLE_CABINET_HPL_PASTING_ITEMS,
    }
    const presetItems = presetMap[subType].map((item) => ({
      ...item,
      quotationLineItemId,
      variantAttributes: { ...(item.variantAttributes || {}), cabinetSubType: subType },
    }))
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), ...presetItems] }))
  }, [])

  const loadAccessoryPresetForSection = useCallback((cardKey: string, sectionId: string, subType: AccessoriesSubType, quotationLineItemId?: string) => {
    const presetMap: Record<AccessoriesSubType, RequisitionItemInput[]> = {
      HARDWARE_ACCESSORIES: SAMPLE_ACCESSORY_HARDWARE_ITEMS,
      SERVICES_DELIVERABLES: SAMPLE_ACCESSORY_SERVICES_ITEMS,
    }
    const presetItems = presetMap[subType].map((item) => {
      const attrs = item.variantAttributes || {}
      const parsed = parseDimensions(attrs.dimensions as string | undefined)
      return {
        ...item,
        quotationLineItemId,
        variantAttributes: {
          ...attrs,
          dimW: attrs.dimW || parsed.dimW,
          dimD: attrs.dimD || parsed.dimD,
          dimH: attrs.dimH || parsed.dimH,
          accessoriesSubType: subType,
        },
      }
    })
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), ...presetItems] }))
  }, [])

  const handleSelectSavedAccessory = useCallback((cardKey: string, sectionId: string, rowIndex: number, item: BoqSavedAccessoryItem) => {
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => {
      const rows = [...(prev[key] ?? [])]
      const current = { ...rows[rowIndex] }
      current.materialName = item.name
      if (item.defaultUnit) current.unit = item.defaultUnit
      const prevAttrs: BoardVariantAttributes = current.variantAttributes || {}
      const nextAttrs: BoardVariantAttributes = {
        ...prevAttrs,
        accessoryCategory: item.category,
        brand: item.brand || prevAttrs.brand,
        accessoryBrand: item.brand || prevAttrs.accessoryBrand,
        itemCode: item.itemCode,
        imageUrl: item.imageUrl || prevAttrs.imageUrl,
      }
      current.variantAttributes = nextAttrs
      const specParts = [
        nextAttrs.accessoryCategory,
        nextAttrs.brand ? `Brand: ${nextAttrs.brand}` : '',
        nextAttrs.itemCode ? `Code: ${nextAttrs.itemCode}` : '',
        nextAttrs.dimensions,
      ].filter(Boolean)
      if (specParts.length > 0) current.specifications = specParts.join(' | ')
      rows[rowIndex] = current
      return { ...prev, [key]: rows }
    })
  }, [])

  const handleSelectSavedAppliance = useCallback((cardKey: string, sectionId: string, rowIndex: number, item: BoqSavedApplianceItem) => {
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => {
      const rows = [...(prev[key] ?? [])]
      const current = { ...rows[rowIndex] }
      current.materialName = item.name
      if (item.defaultUnit) current.unit = item.defaultUnit
      const prevAttrs: BoardVariantAttributes = current.variantAttributes || {}
      const b = item.brand || ''
      const m = item.modelCode || ''
      const bmc = [b, m].filter(Boolean).join(' ') || item.brandModelCode
      const nextAttrs: BoardVariantAttributes = {
        ...prevAttrs,
        applianceCategory: item.category,
        brand: b || prevAttrs.brand,
        applianceBrand: b || prevAttrs.applianceBrand,
        modelCode: m || prevAttrs.modelCode,
        brandModelCode: bmc || prevAttrs.brandModelCode,
        dimW: item.dimW || prevAttrs.dimW,
        dimD: item.dimD || prevAttrs.dimD,
        dimH: item.dimH || prevAttrs.dimH,
        cabinetNicheCutOutSize: item.cabinetNicheCutOutSize || prevAttrs.cabinetNicheCutOutSize,
        unitPrice: item.defaultUnitPrice || prevAttrs.unitPrice,
        imageUrl: item.imageUrl || prevAttrs.imageUrl,
      }
      if (item.defaultUnitPrice) {
        const cleanP = parseFloat(item.defaultUnitPrice.replace(/[^0-9.]/g, ''))
        const qty = parseFloat(String(prevAttrs.qtyLabel || current.netQuantity || 1))
        if (!isNaN(cleanP) && !isNaN(qty)) {
          nextAttrs.totalAmount = `৳${Math.round(qty * cleanP).toLocaleString('en-IN')}`
        }
      }
      current.variantAttributes = nextAttrs
      const specParts = [
        nextAttrs.applianceCategory,
        nextAttrs.brand ? `Brand: ${nextAttrs.brand}` : '',
        nextAttrs.modelCode ? `Model: ${nextAttrs.modelCode}` : '',
        nextAttrs.cabinetNicheCutOutSize ? `Cutout: ${nextAttrs.cabinetNicheCutOutSize}` : '',
      ].filter(Boolean)
      if (specParts.length > 0) current.specifications = specParts.join(' | ')
      rows[rowIndex] = current
      return { ...prev, [key]: rows }
    })
  }, [])

  const handleSaveNewAccessory = useCallback(async (name: string, category?: string, itemCode?: string) => {
    try {
      const res = await fetch('/api/boq/saved-accessories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, category, itemCode }),
      })
      const data = await res.json()
      if (data.success && data.item) {
        setBoqSavedAccessories((prev) => [...prev, data.item])
      }
    } catch (e) {
      console.error('Failed to save accessory item to library', e)
    }
  }, [])

  const loadAppliancePresetForSection = useCallback((cardKey: string, sectionId: string, subType: ApplianceSubType, quotationLineItemId?: string) => {
    const presetMap: Record<ApplianceSubType, RequisitionItemInput[]> = {
      CORE_APPLIANCES: SAMPLE_CORE_APPLIANCE_ITEMS,
    }
    const presetItems = presetMap[subType].map((item) => ({
      ...item,
      quotationLineItemId,
      variantAttributes: { ...(item.variantAttributes || {}), applianceSubType: subType },
    }))
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), ...presetItems] }))
  }, [])

  const handleAddNewBoardFinish = useCallback(
    async (name: string, type: 'BOARD' | 'PRELAMINATED' | 'HPL' | 'DOCU') => {
      const cleanName = name.trim()
      if (!cleanName) return
      try {
        const res = await fetch('/api/boq/board-finishes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, name: cleanName }),
        })
        const data = await res.json()
        if (data.success) {
          setBoardFinishCatalog((prev) => {
            const key =
              type === 'BOARD'
                ? 'boards'
                : type === 'PRELAMINATED'
                  ? 'prelaminated'
                  : type === 'HPL'
                    ? 'hpl'
                    : 'docu'
            if (prev[key].some((x) => x.toLowerCase() === cleanName.toLowerCase())) return prev
            return { ...prev, [key]: [...prev[key], cleanName] }
          })
          toast.success(`Added "${cleanName}" to Shared Settings catalog`)
        } else {
          toast.error(data.error || 'Failed to save material')
        }
      } catch {
        toast.error('Failed to save material to Settings')
      }
    },
    [],
  )

  const loadCeilingPresetForSection = useCallback((cardKey: string, sectionId: string, subType: CeilingSubType, quotationLineItemId?: string) => {
    const presetItems = (subType === 'ELECTRICAL_DEVICES' ? CEILING_ELECTRICAL_SCHEDULE : CEILING_LIGHTING_SCHEDULE)
      .map((item) => ({
        ...item,
        quotationLineItemId,
        variantAttributes: { ...(item.variantAttributes || {}), ceilingSubType: subType },
      }))
    const key = sectionItemKey(cardKey, sectionId)
    setItemsMap((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), ...presetItems] }))
  }, [])

  // ── Summary counts ──
  const requisitionItems = useMemo(() => flattenItems(itemsMap), [itemsMap])
  const totalMaterialRows = requisitionItems.length
  const coveredLineItems = useMemo(
    () => lineItems.filter((li) => (sectionsMap[li.id] ?? []).some((s) => (itemsMap[sectionItemKey(li.id, s.id)]?.length ?? 0) > 0)).length,
    [lineItems, sectionsMap, itemsMap]
  )
  const extraRowCount = useMemo(
    () => (sectionsMap[EXTRA_KEY] ?? []).reduce((sum, s) => sum + (itemsMap[sectionItemKey(EXTRA_KEY, s.id)]?.length ?? 0), 0),
    [sectionsMap, itemsMap]
  )
  const categorySummary = useMemo(() => {
    const summary: Partial<Record<RequisitionWorkCategory, number>> = {}
    for (const item of requisitionItems) {
      const category = item.workCategory as RequisitionWorkCategory
      summary[category] = (summary[category] ?? 0) + 1
    }
    return Object.entries(summary)
      .map(([category, count]) => `${getWorkCategoryLabel(category)}: ${count}`)
      .join('  |  ')
  }, [requisitionItems])
  const coveragePct = lineItems.length > 0 ? Math.round((coveredLineItems / lineItems.length) * 100) : 0

  // ── Auto-save: debounced background save 30s after last change ──
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isAutoSavingRef = useRef(false)
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  useEffect(() => {
    // Don't auto-save if nothing has been added yet
    if (requisitionItems.length === 0) return
    // Don't auto-save if already submitted/in-procurement
    if (lastSavedStatus === 'SUBMITTED' || activeRequisitionStatus === 'IN_PROCUREMENT' || activeRequisitionStatus === 'FULFILLED') return

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    autoSaveTimerRef.current = setTimeout(async () => {
      if (isAutoSavingRef.current) return
      isAutoSavingRef.current = true
      setAutoSaveStatus('saving')
      try {
        const res = await saveMaterialRequisition({
          leadId: lead.id,
          requisitionId: activeRequisitionId,
          quotationDraftId: detailQuotation?.id,
          status: 'DRAFT',
          notes,
          items: requisitionItems,
        })
        if (res.success) {
          if (res.requisitionId && !activeRequisitionId) {
            setActiveRequisitionId(res.requisitionId)
            if (res.requisitionNo) setActiveRequisitionNo(res.requisitionNo)
          }
          setLastSavedAt(new Date())
          setLastSavedStatus('DRAFT')
          setAutoSaveStatus('saved')
          setTimeout(() => setAutoSaveStatus('idle'), 3000)
        } else {
          setAutoSaveStatus('error')
        }
      } catch {
        setAutoSaveStatus('error')
      } finally {
        isAutoSavingRef.current = false
      }
    }, 30000) // 30 seconds after last change

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    }
  }, [requisitionItems, notes, lead.id, detailQuotation?.id, lastSavedStatus, activeRequisitionId, activeRequisitionStatus])

  // ── Save / Submit ──
  const saveRequisition = useCallback(async (status: SaveStatus = 'DRAFT', successMessage?: string) => {
    try {
      const res = await saveMaterialRequisition({
        leadId: lead.id,
        requisitionId: activeRequisitionId,
        quotationDraftId: detailQuotation?.id,
        status,
        notes,
        items: requisitionItems,
      })
      if (res.success) {
        if (res.requisitionId) setActiveRequisitionId(res.requisitionId)
        if (res.requisitionNo) setActiveRequisitionNo(res.requisitionNo)
        if (res.status) setActiveRequisitionStatus(res.status)
        setLastSavedAt(new Date())
        setLastSavedStatus(status)
        const msg = successMessage ??
          (status === 'SUBMITTED'
            ? `Requisition batch ${res.requisitionNo || ''} submitted to Procurement successfully!`
            : 'Saved successfully')
        if (status === 'SUBMITTED') {
          toast.success(msg, { description: 'Batch pushed to Procurement. Site and other batches continue in parallel.', duration: 3500 })
        } else {
          toast.success('✨ All changes saved', {
            description: `Batch ${res.requisitionNo || ''} is safely up to date.`,
            duration: 2200,
            className: 'border-emerald-200 bg-emerald-50 text-emerald-950 shadow-lg dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-50',
          })
        }
        if (status === 'SUBMITTED') {
          router.refresh()
        }
        return true
      }
      const err = res.error || 'Failed to save material requisition.'
      toast.error('Not saved', { description: err })
      return false
    } catch (error) {
      const err = error instanceof Error ? error.message : 'Failed to save material requisition.'
      toast.error('Not saved', { description: err })
      return false
    }
  }, [activeRequisitionId, detailQuotation?.id, lead.id, notes, requisitionItems, router])

  // ── Partial Category Push to Purchase ──
  const availableCategoriesForPush = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const item of requisitionItems) {
      const cat = item.workCategory || 'CABINETS_CLOSETS'
      counts[cat] = (counts[cat] || 0) + 1
    }
    return Object.entries(counts).map(([category, count]) => ({
      category,
      label: getWorkCategoryLabel(category as RequisitionWorkCategory),
      count,
    }))
  }, [requisitionItems])

  const handlePushCategory = useCallback(
    async (category: string) => {
      const targetItems = requisitionItems.filter(
        (i) => (i.workCategory || 'CABINETS_CLOSETS') === category
      )
      if (targetItems.length === 0) {
        toast.error('No items found in this category to push.')
        return
      }

      setIsPushingPartial(true)
      try {
        const label = getWorkCategoryLabel(category as RequisitionWorkCategory)
        const res = await pushPartialRequisition({
          leadId: lead.id,
          batchTitle: `Batch: ${label}`,
          quotationDraftId: detailQuotation?.id,
          items: targetItems,
        })

        if (res.success) {
          toast.success(`🚀 ${label} pushed to Purchase pipeline!`, {
            description: `Batch ${res.requisitionNo} is now ready for Procurement. Continue drafting remaining categories!`,
            duration: 4500,
          })

          // Remove pushed category rows from client working state
          setItemsMap((prev) => {
            const updated: ItemsMap = {}
            for (const [key, rows] of Object.entries(prev)) {
              updated[key] = rows.filter(
                (r) => (r.workCategory || 'CABINETS_CLOSETS') !== category
              )
            }
            return updated
          })

          setIsPartialPushModalOpen(false)
          router.refresh()
        } else {
          toast.error('Failed to push category', { description: res.error })
        }
      } catch (e) {
        toast.error('Failed to push category', { description: String(e) })
      } finally {
        setIsPushingPartial(false)
      }
    },
    [detailQuotation?.id, lead.id, requisitionItems, router]
  )

  const handleImportRequisitionFile = useCallback(
    async (
      result: ParsedRequisitionResult,
      options: { mode: 'append' | 'replace'; autoSave: boolean },
    ) => {
      const grouped = new Map<
        string,
        {
          workCategory: RequisitionWorkCategory
          subType: string
          items: RequisitionItemInput[]
        }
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

      const existingSections = options.mode === 'replace' ? [] : [...(sectionsMap[EXTRA_KEY] ?? [])]
      const nextExtraSections: CardSection[] = [...existingSections]
      const nextItemsMap: ItemsMap = { ...itemsMap }

      if (options.mode === 'replace') {
        for (const sec of sectionsMap[EXTRA_KEY] ?? []) {
          delete nextItemsMap[sectionItemKey(EXTRA_KEY, sec.id)]
        }
      }

      for (const group of grouped.values()) {
        const matchingExisting = nextExtraSections.find((s) => {
          if (s.category !== group.workCategory) return false
          if (group.workCategory === 'WALL_PANELING') return s.wallPanelingSubType === group.subType
          if (group.workCategory === 'CABINETS_CLOSETS') return s.cabinetSubType === group.subType
          if (group.workCategory === 'ACCESSORIES') return s.accessoriesSubType === group.subType
          if (group.workCategory === 'APPLIANCES') return s.applianceSubType === group.subType
          if (group.workCategory === 'CEILING' || group.workCategory === 'ELECTRICAL_WORK') {
            return s.ceilingSubType === group.subType
          }
          return true
        })

        if (matchingExisting) {
          const sKey = sectionItemKey(EXTRA_KEY, matchingExisting.id)
          nextItemsMap[sKey] = [...(nextItemsMap[sKey] ?? []), ...group.items]
        } else {
          const newSecId = `sec-import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          const newSec: CardSection = {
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
          }
          nextExtraSections.push(newSec)
          nextItemsMap[sectionItemKey(EXTRA_KEY, newSecId)] = group.items
        }
      }

      const nextSectionsMap: SectionsMap = {
        ...sectionsMap,
        [EXTRA_KEY]: nextExtraSections,
      }

      setSectionsMap(nextSectionsMap)
      setItemsMap(nextItemsMap)
      setViewModePreference('TOTAL')

      if (options.autoSave) {
        const flattened = flattenItems(nextItemsMap)
        const res = await saveMaterialRequisition({
          leadId: lead.id,
          requisitionId: activeRequisitionId,
          quotationDraftId: detailQuotation?.id,
          status: 'DRAFT',
          notes,
          items: flattened,
        })
        if (res.success) {
          if (res.requisitionId) setActiveRequisitionId(res.requisitionId)
          if (res.requisitionNo) setActiveRequisitionNo(res.requisitionNo)
          setLastSavedAt(new Date())
          setLastSavedStatus('DRAFT')
          toast.success(`Imported & saved ${result.rows.length} requisition items!`)
        } else {
          toast.error('Imported into builder, but auto-save failed', { description: res.error })
        }
      } else {
        toast.success(`Imported ${result.rows.length} items into Total Requisition`)
      }
    },
    [activeRequisitionId, detailQuotation?.id, itemsMap, lead.id, notes, sectionsMap],
  )

  const totalRequisitionSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string
        productType: string
        description: string
        unit: string
        qty: number
        workCategory: string
        sources: string[]
      }
    >()

    const allCardKeys = Object.keys(sectionsMap)
    for (const cardKey of allCardKeys) {
      const cardSections = sectionsMap[cardKey] ?? []
      const li = lineItems.find((l) => l.id === cardKey)
      const sourceLabel = cardKey === EXTRA_KEY ? 'Total / Direct Entry' : (li?.description || 'Quotation Item')

      for (const sec of cardSections) {
        const rows = itemsMap[sectionItemKey(cardKey, sec.id)] ?? []
        for (const row of rows) {
          if (!row.materialName && !row.specifications && !(Number(row.finalQuantity) > 0)) continue
          const formatted = formatMaterialItem(row, sec)
          const key = `${row.workCategory}::${formatted.productType}::${formatted.materialDescription.toLowerCase()}::${formatted.unit.toLowerCase()}`
          const qty = Number(row.finalQuantity) || 0
          const existing = map.get(key)
          if (existing) {
            existing.qty += qty
            if (!existing.sources.includes(sourceLabel)) existing.sources.push(sourceLabel)
          } else {
            map.set(key, {
              key,
              productType: formatted.productType,
              description: formatted.materialDescription,
              unit: formatted.unit,
              qty,
              workCategory: row.workCategory,
              sources: [sourceLabel],
            })
          }
        }
      }
    }

    return Array.from(map.values())
  }, [itemsMap, lineItems, sectionsMap])

  const handleSave = useCallback((status: SaveStatus = 'DRAFT') => {
    if (status === 'SUBMITTED') {
      const pending = requisitionItems.filter((item) => item.variantAttributes?.sourceScheduleKey && item.variantAttributes?.sourceQuantityStatus === 'NEEDS_CONFIRMATION')
      if (pending.length) {
        toast.error(`${pending.length} imported schedule ${pending.length === 1 ? 'quantity needs' : 'quantities need'} confirmation. Fill those quantities before submitting.`)
        return
      }
      const groups = new Map<string, { label: string; expected: number; actual: number }>()
      for (const item of requisitionItems) {
        const attrs = item.variantAttributes
        if (!attrs?.sourceScheduleKey || !attrs.sourceQuantityGroup) continue
        const groupKey = `${item.quotationLineItemId || EXTRA_KEY}:${attrs.sourceScheduleKey}:${attrs.sourceQuantityGroup}`
        const group = groups.get(groupKey) ?? {
          label: attrs.sourceQuantityGroup === 'spot-light-allocation' ? 'Panel and spot light split' : 'Power supply split',
          expected: Number(attrs.sourceQuantityGroupTotal || 0),
          actual: 0,
        }
        group.actual += Number(item.netQuantity || 0)
        groups.set(groupKey, group)
      }
      const mismatch = [...groups.values()].find((group) => Math.abs(group.actual - group.expected) > 0.001)
      if (mismatch) {
        toast.error(`${mismatch.label} must total ${mismatch.expected} pcs; current total is ${mismatch.actual} pcs.`)
        return
      }
    }
    startTransition(() => {
      void saveRequisition(status)
    })
  }, [requisitionItems, saveRequisition, startTransition])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        handleSave('DRAFT')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSave])

  const handleDownloadPdf = useCallback(async () => {
    if (totalMaterialRows === 0) {
      toast.error('Add at least one material row before downloading the PDF.')
      return
    }

    setIsPdfGenerating(true)
    try {
      const saved = await saveRequisition('DRAFT', 'Draft saved. Requisition PDF is ready for download.')
      if (!saved) return

      const { default: jsPDF } = await import('jspdf')
      const { default: autoTable } = await import('jspdf-autotable')
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
      const pageW = doc.internal.pageSize.getWidth()
      const pageH = doc.internal.pageSize.getHeight()
      const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      const reqNo = existingRequisition?.requisitionNo || `DRAFT-${lead.id.slice(-6).toUpperCase()}`

      const logoImg = new Image()
      logoImg.src = '/Logo/HeaderLogo.png'
      await new Promise((resolve) => {
        logoImg.onload = resolve
        logoImg.onerror = resolve
      })

      const pdfDoc = doc as unknown as PdfTableDoc
      const marginX = 10
      const topY = 34
      const bottomY = pageH - 18
      let cursorY = topY

      const drawChrome = () => {
        doc.setFillColor(255, 255, 255)
        doc.rect(0, 0, pageW, pageH, 'F')
        doc.addImage(logoImg, 'PNG', marginX, 10, 43.2, 8)
        doc.setDrawColor(31, 54, 61)
        doc.setLineWidth(0.7)
        doc.line(marginX, 23, pageW / 2 - 34, 23)
        doc.line(pageW / 2 + 34, 23, pageW - marginX, 23)
        doc.setTextColor(31, 54, 61)
        doc.setFont('times', 'italic')
        doc.setFontSize(12)
        doc.text('Material Requisition', pageW / 2, 24, { align: 'center' })
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(100, 116, 139)
        doc.text(`Requisition: ${safePdfText(reqNo)} | Generated: ${today}`, pageW - marginX, 13, { align: 'right' })
        doc.setDrawColor(165, 124, 0)
        doc.setLineWidth(0.4)
        doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12)
        doc.setTextColor(71, 85, 105)
        doc.setFont('helvetica', 'bold')
        doc.text('Aesthetic Interior Studio', marginX, pageH - 7)
        doc.setFont('helvetica', 'normal')
        doc.text('183, East Senpara, Begum Rokeya Soroni, 3rd floor, Mirpur 10, Dhaka-1216', marginX + 42, pageH - 7)
        doc.text('www.aestheticinteriorbd.com', pageW - marginX, pageH - 7, { align: 'right' })
      }

      const drawPageFooter = () => {
        const pageNum = pdfDoc.internal.getCurrentPageInfo().pageNumber
        const pageCount = pdfDoc.internal.getNumberOfPages()
        doc.setFontSize(6.5)
        doc.setTextColor(148, 163, 184)
        doc.text(`Page ${pageNum} of ${pageCount}`, pageW / 2, pageH - 3.5, { align: 'center' })
      }

      const ensureSpace = (height: number) => {
        if (cursorY + height <= bottomY) return
        doc.addPage()
        drawChrome()
        cursorY = topY
      }

      const drawSummary = () => {
        drawChrome()
        doc.setFillColor(248, 250, 252)
        doc.setDrawColor(226, 232, 240)
        doc.roundedRect(marginX, cursorY, pageW - marginX * 2, 26, 2, 2, 'FD')
        doc.setTextColor(15, 23, 42)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.text('Project / Client', marginX + 6, cursorY + 7)
        doc.text('Requisition Summary', pageW / 2 + 6, cursorY + 7)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7.4)
        doc.setTextColor(71, 85, 105)
        doc.text(`Client: ${safePdfText(lead.name)}`, marginX + 6, cursorY + 13)
        doc.text(`Phone: ${safePdfText(lead.phone)}`, marginX + 6, cursorY + 18)
        doc.text(`Location: ${safePdfText(lead.location)}`, marginX + 6, cursorY + 23)
        doc.text(`Status: ${lastSavedStatus === 'SUBMITTED' ? 'Submitted' : 'Draft'}`, pageW / 2 + 6, cursorY + 13)
        doc.text(`Approved Quotation: ${safePdfText(formatBdtRounded(detailQuotation?.grandTotal ?? 0))}`, pageW / 2 + 6, cursorY + 18)
        doc.text(`Coverage: ${coveredLineItems}/${lineItems.length} products | Material Rows: ${totalMaterialRows}`, pageW / 2 + 6, cursorY + 23)
        cursorY += 33

        doc.setFillColor(239, 246, 255)
        doc.setDrawColor(191, 219, 254)
        doc.roundedRect(marginX, cursorY, pageW - marginX * 2, 14, 1.5, 1.5, 'FD')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(7)
        doc.setTextColor(30, 64, 175)
        doc.text('PDF hierarchy: Quotation product -> Requisition section type -> Material rows', marginX + 5, cursorY + 5)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(71, 85, 105)
        doc.text(safePdfText(categorySummary || 'No category rows'), marginX + 5, cursorY + 10)
        cursorY += 20
      }

      const drawProductHeader = (title: string, meta: string, amount: number, index: number, isExtra = false) => {
        ensureSpace(18)
        doc.setFillColor(isExtra ? 255 : 243, isExtra ? 251 : 248, isExtra ? 235 : 247)
        doc.setDrawColor(isExtra ? 245 : 191, isExtra ? 158 : 219, isExtra ? 11 : 254)
        doc.roundedRect(marginX, cursorY, pageW - marginX * 2, 15, 2, 2, 'FD')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(isExtra ? 146 : 30, isExtra ? 64 : 64, isExtra ? 14 : 175)
        doc.text(isExtra ? 'EXTRA / GENERAL MATERIALS' : `PRODUCT ${index}`, marginX + 4, cursorY + 5)
        doc.setFontSize(9)
        doc.setTextColor(15, 23, 42)
        doc.text(doc.splitTextToSize(safePdfText(title), 145)[0] ?? safePdfText(title), marginX + 4, cursorY + 10.5)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(71, 85, 105)
        doc.text(safePdfText(meta), pageW - marginX - 4, cursorY + 5, { align: 'right' })
        if (!isExtra) {
          doc.setFont('helvetica', 'bold')
          doc.text(safePdfText(formatBdtRounded(amount)), pageW - marginX - 4, cursorY + 10.5, { align: 'right' })
        }
        cursorY += 19
      }

      const drawSection = (section: CardSection, rows: RequisitionItemInput[]) => {
        if (rows.length === 0) return
        const table = buildSectionPdfTable(section, rows)
        ensureSpace(24)
        doc.setFillColor(table.color[0], table.color[1], table.color[2])
        doc.roundedRect(marginX + 4, cursorY, pageW - marginX * 2 - 8, 9, 1.5, 1.5, 'F')
        doc.setTextColor(255, 255, 255)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(7.4)
        doc.text(`Section type: ${cleanPdfLabel(getSectionTypeLabel(section))}`, marginX + 8, cursorY + 5.8)
        doc.setFont('helvetica', 'normal')
        doc.text(`${rows.length} material ${rows.length === 1 ? 'row' : 'rows'}`, pageW - marginX - 8, cursorY + 5.8, { align: 'right' })
        cursorY += 11

        const tableStartPage = pdfDoc.internal.getCurrentPageInfo().pageNumber

        autoTable(doc, {
          startY: cursorY,
          head: [table.head],
          body: table.body,
          theme: 'grid',
          headStyles: {
            fillColor: table.color,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 6.4,
            cellPadding: 1.7,
          },
          bodyStyles: {
            fontSize: 6.2,
            textColor: [15, 23, 42],
            cellPadding: 1.5,
            lineColor: [226, 232, 240],
            lineWidth: 0.1,
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: table.columnStyles,
          margin: { left: marginX + 4, right: marginX + 4, top: topY, bottom: 18 },
          willDrawPage: () => {
            const currentPage = pdfDoc.internal.getCurrentPageInfo().pageNumber
            if (currentPage !== tableStartPage) {
              drawChrome()
            }
          },
          didDrawPage: () => {
            drawPageFooter()
          },
        })
        cursorY = (pdfDoc.lastAutoTable?.finalY ?? cursorY) + 5
      }

      drawSummary()

      lineItems.forEach((item, itemIndex) => {
        const cardSections = sectionsMap[item.id] ?? []
        const hasRows = cardSections.some((section) => (itemsMap[sectionItemKey(item.id, section.id)] ?? []).length > 0)
        if (!hasRows) return
        const sourceArea = item.areaId ? areaMap.get(item.areaId) : null
        drawProductHeader(
          item.description,
          `${sourceArea ? `${sourceArea.name} | ` : ''}${item.quantity} ${item.unit}`,
          item.amount,
          itemIndex + 1,
        )
        cardSections.forEach((section) => {
          drawSection(section, itemsMap[sectionItemKey(item.id, section.id)] ?? [])
        })
      })

      const extraSections = sectionsMap[EXTRA_KEY] ?? []
      const hasExtraRows = extraSections.some((section) => (itemsMap[sectionItemKey(EXTRA_KEY, section.id)] ?? []).length > 0)
      if (hasExtraRows) {
        drawProductHeader('Unlinked site supplies, hardware, and sundries', `${extraRowCount} general rows`, 0, 0, true)
        extraSections.forEach((section) => {
          drawSection(section, itemsMap[sectionItemKey(EXTRA_KEY, section.id)] ?? [])
        })
      }

      if (notes.trim()) {
        ensureSpace(22)
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8)
        doc.setTextColor(15, 23, 42)
        doc.text('Factory Notes', marginX, cursorY)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(71, 85, 105)
        doc.text(doc.splitTextToSize(safePdfText(notes), pageW - marginX * 2), marginX, cursorY + 5)
      }

      drawPageFooter()
      doc.save(`material-requisition-${safeFilePart(lead.name)}-${safeFilePart(reqNo)}.pdf`)
    } catch (error) {
      console.error(error)
      toast.error('Failed to generate requisition PDF. Please try again.')
    } finally {
      setIsPdfGenerating(false)
    }
  }, [
    areaMap,
    categorySummary,
    coveredLineItems,
    detailQuotation?.grandTotal,
    existingRequisition?.requisitionNo,
    extraRowCount,
    lastSavedStatus,
    lead.id,
    lead.location,
    lead.name,
    lead.phone,
    lineItems,
    itemsMap,
    notes,
    saveRequisition,
    sectionsMap,
    totalMaterialRows,
  ])

  const currentSlideRowsCount = useMemo(() => {
    return currentSlideSections.reduce((sum, s) => sum + getRowsForSection(currentCardKey, s.id).length, 0)
  }, [currentSlideSections, currentCardKey, itemsMap])

  /* ── RENDER ── */
  return (
    <div className="p-4 md:p-6 space-y-4 w-full pb-32">
      {/* ── Global Autocomplete Lists ── */}
      <BoardDatalists baseMaterials={boardFinishCatalog.boards} />

      {/* ── Sticky Workspace Header with Product List Button in Top-Left Corner ── */}
      <header
        className={`sticky top-0 z-40 -mx-4 md:-mx-6 -mt-4 md:-mt-6 mb-4 bg-card/95 backdrop-blur-md border-b border-border/80 px-4 md:px-6 py-2.5 shadow-xs transition-all duration-300 ${
          headerVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Top-Left Corner: Prominent Product List Button + Stepper */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 px-3.5 py-2 text-xs font-black shadow-md hover:shadow-lg transition-all active:scale-95 cursor-pointer"
              title="Open Product Navigator (Left / Right Arrow)"
            >
              <Layers className="w-4 h-4" />
              <span>Product List</span>
              <span className="rounded-md bg-primary-foreground/20 px-1.5 py-0.5 text-[11px] font-black">
                {safeSlideIndex + 1}/{productSlides.length}
              </span>
            </button>

            {/* Quick slide step chevrons & title */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
                disabled={safeSlideIndex === 0}
                className="p-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted disabled:opacity-30 transition-colors cursor-pointer"
                title="Previous Product"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
                disabled={safeSlideIndex === productSlides.length - 1}
                className="p-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted disabled:opacity-30 transition-colors cursor-pointer"
                title="Next Product"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-xs sm:text-sm font-bold text-foreground truncate max-w-[120px] sm:max-w-[220px] ml-1">
                {currentSlide?.title || 'Quotation Product'}
              </span>
            </div>

            {/* Used Materials Shortcut in header */}
            <button
              onClick={() => setIsUsedPaletteOpen(true)}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-300 shadow-2xs hover:bg-amber-500/20 transition-colors cursor-pointer ml-1"
              title="Open Used Materials in this Project"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Used Materials</span>
            </button>
          </div>

          {/* Top-Right: Batch Selector, New Batch button, Push to Purchase, & Collapsible Project Info Drawer Toggle */}
          <div className="flex items-center gap-2">
            {/* Active Batch Badge & Batch Switcher */}
            <div className="flex items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-mono font-bold border ${
                activeRequisitionStatus === 'FULFILLED'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : activeRequisitionStatus === 'IN_PROCUREMENT'
                  ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30'
                  : activeRequisitionStatus === 'SUBMITTED'
                  ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30'
                  : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30'
              }`}>
                <Package className="w-3.5 h-3.5" />
                <span>{activeRequisitionNo}</span>
                <span className="text-[10px] font-sans font-normal opacity-80 uppercase">({activeRequisitionStatus})</span>
              </span>

              {allRequisitions.length > 1 && (
                <select
                  value={activeRequisitionId || ''}
                  onChange={(e) => {
                    const selId = e.target.value
                    if (selId) {
                      router.push(`/crm/boq/builder/${lead.id}?requisitionId=${selId}`)
                    }
                  }}
                  className="hidden sm:inline-block text-xs bg-card border border-border rounded-xl px-2 py-1 text-foreground cursor-pointer"
                  title="Switch Requisition Batch"
                >
                  {allRequisitions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.requisitionNo} ({r.status}) - {r.notes || `${r.itemCount} items`}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => router.push(`/crm/boq/builder/${lead.id}?newBatch=true`)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer"
                title="Create a new concurrent requisition batch or supplemental requisition (Site Work continues in parallel)"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden md:inline">New Batch</span>
              </button>
            </div>

            {/* Project Details & KPIs Drawer Toggle */}
            <button
              onClick={() => setIsTopDrawerOpen((v) => !v)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all cursor-pointer shadow-2xs text-xs font-semibold ${
                isDrawerExpanded
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border/80 bg-card hover:bg-muted text-foreground'
              }`}
              title="Click to expand/collapse project details & coverage KPIs"
            >
              <span className="font-bold truncate max-w-[100px] sm:max-w-[160px]">
                {lead.name}
              </span>
              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300">
                {coveragePct}%
              </span>
              {isDrawerExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* ── Retractable Top Drawer (Metadata & KPIs) ── */}
        {isDrawerExpanded && (
          <div className="mt-3 pt-3 border-t border-border/60 animate-in slide-in-from-top-2 duration-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Link
                    href="/crm/boq/assigned-task"
                    className="inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Assigned Tasks
                  </Link>
                  <span className="text-muted-foreground/50">•</span>
                  <span className="text-xs font-bold text-foreground">Material Requisition Builder</span>
                </div>
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                  <span>Project: <strong className="text-foreground">{lead.name}</strong></span>
                  <span>•</span>
                  <span>Phone: {lead.phone || 'N/A'}</span>
                  <span>•</span>
                  <span>Location: {lead.location || 'N/A'}</span>
                </p>
              </div>

              {/* Quick action buttons in drawer */}
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 transition-colors disabled:opacity-50 cursor-pointer"
                  title="Import requisition from PDF, Excel, or Word file"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Import File
                </button>
                <button
                  onClick={() => setIsPartialPushModalOpen(true)}
                  disabled={isPending || requisitionItems.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 px-3 py-1.5 text-xs font-bold text-purple-800 dark:text-purple-300 transition-colors disabled:opacity-50 cursor-pointer"
                  title="Push a specific category (e.g. Wall Paneling) directly into the Purchase pipeline"
                >
                  <Truck className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  Push to Purchase
                </button>
                <button
                  onClick={() => handleSave('DRAFT')}
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-amber-500" />
                  Save Draft
                </button>
                <button
                  onClick={() => setIsPdfModalOpen(true)}
                  disabled={isPending || totalMaterialRows === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5 text-blue-600" />
                  PDF
                </button>
                <button
                  onClick={() => handleSave('SUBMITTED')}
                  disabled={isPending || totalMaterialRows === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Submit Batch
                </button>
              </div>
            </div>

            {/* KPI Summary Strip */}
            {detailQuotation ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                {/* KPI 1: Coverage */}
                <div className="rounded-lg border border-blue-500/25 bg-blue-500/[0.04] px-3.5 py-2 flex items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-md bg-blue-500/15 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                      <Layers className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-950 dark:text-blue-200">
                          Line Item Coverage
                        </span>
                        <span className="text-[10px] font-bold text-blue-800 dark:text-blue-200 bg-blue-500/15 px-1.5 py-0.5 rounded">
                          {coveragePct}%
                        </span>
                      </div>
                      <div className="w-32 sm:w-44 bg-blue-100 dark:bg-blue-950/50 rounded-full h-1.5 overflow-hidden border border-blue-200/50 dark:border-blue-800/40 mt-1">
                        <div
                          className="h-full transition-all duration-500 bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full"
                          style={{ width: `${coveragePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-blue-950 dark:text-blue-100">
                      {coveredLineItems} <span className="text-xs font-normal text-muted-foreground">/ {lineItems.length}</span>
                    </span>
                    <span className="block text-[10px] text-muted-foreground">
                      {lineItems.length - coveredLineItems} remaining
                    </span>
                  </div>
                </div>

                {/* KPI 2: Material Specs */}
                <div className="rounded-lg border border-purple-500/25 bg-purple-500/[0.04] px-3.5 py-2 flex items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-6 h-6 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                      <Package className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-purple-950 dark:text-purple-200 block">
                        Material Specs
                      </span>
                      <span className="text-[10px] text-purple-700/80 dark:text-purple-300/80 font-medium truncate block">
                        {totalMaterialRows - extraRowCount} linked · {extraRowCount} general
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-purple-950 dark:text-purple-100">
                      {totalMaterialRows} <span className="text-xs font-normal text-muted-foreground">rows</span>
                    </span>
                    <span className="block text-[10px] text-muted-foreground">
                      Active specs
                    </span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </header>

      {/* ── Add Section Modal ── */}
      {isAddSectionModalOpen && (
        <AddSectionModal
          isOpen={isAddSectionModalOpen}
          onClose={() => setIsAddSectionModalOpen(false)}
          productTitle={currentSlide?.title ?? 'Quotation Product'}
          lineItem={currentSlide?.type === 'LINE_ITEM' ? currentSlide.item : undefined}
          onAdd={(cat, wpSub, cabSub, accSub, appSub, ceilSub, includeSchedule) => {
            addSection(
              currentCardKey,
              cat,
              wpSub,
              cabSub,
              accSub,
              appSub,
              ceilSub,
              currentSlide?.type === 'LINE_ITEM' ? currentSlide.item?.id : undefined,
              includeSchedule
            )
          }}
        />
      )}

      {/* ── Requisition PDF Export Modal ── */}
      {isPdfModalOpen && (
        <RequisitionPdfExportModal
          isOpen={isPdfModalOpen}
          onClose={() => setIsPdfModalOpen(false)}
          lead={lead}
          requisitionNo={existingRequisition?.requisitionNo || `REQ-${lead.id.slice(-6).toUpperCase()}`}
          lineItems={lineItems}
          areas={areas}
          sectionsMap={sectionsMap}
          itemsMap={itemsMap}
          notes={notes}
        />
      )}

      {/* ── Import Requisition File Modal (PDF / Excel / Word) ── */}
      {isImportModalOpen && (
        <ImportRequisitionModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImportConfirm={handleImportRequisitionFile}
        />
      )}

      {/* ── Quick Product Entry Review Modal ── */}
      {isReviewModalOpen && (
        <ProductReviewModal
          isOpen={isReviewModalOpen}
          onClose={() => setIsReviewModalOpen(false)}
          productSlides={productSlides}
          sections={sections}
          getSectionsForCard={getSectionsForCard}
          getRowsForSection={getRowsForSection}
          onJumpToSlide={(slideIdx) => {
            goToSlide(slideIdx)
            setViewModePreference('SLIDE')
          }}
        />
      )}

      {/* ── BOQ Requisition Amendment Modal (Portaled to document.body for full-screen coverage) ── */}
      {isAmendmentModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
          style={{ minHeight: '100dvh', width: '100vw' }}
        >
          <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">
                Propose BOQ Requisition Amendment
              </h3>
              <p className="text-xs text-muted-foreground">
                This requisition is already under active procurement. Submit an amendment note detailing what material specifications or quantities have changed so the procurement team can adjust orders.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Change Description / Reason *
              </label>
              <textarea
                rows={4}
                value={amendmentText}
                onChange={(e) => setAmendmentText(e.target.value)}
                placeholder="e.g. Project engineer increased tile requirement from 100 to 120 pcs due to pattern layout change."
                className="w-full rounded-md border border-input bg-background p-2.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-ring"
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsAmendmentModalOpen(false)
                  setAmendmentText('')
                }}
                disabled={isSubmittingAmendment}
                className="rounded-lg border border-input px-3 py-1.5 text-xs font-semibold hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!amendmentText.trim()) return
                  setIsSubmittingAmendment(true)
                  try {
                    const res = await createBoqAmendment(lead.id, amendmentText)
                    if (res.success) {
                      toast.success('Amendment request submitted to Procurement team.')
                      setIsAmendmentModalOpen(false)
                      setAmendmentText('')
                      router.refresh()
                    } else {
                      toast.error(res.error || 'Failed to submit amendment.')
                    }
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Error submitting amendment.')
                  } finally {
                    setIsSubmittingAmendment(false)
                  }
                }}
                disabled={isSubmittingAmendment || !amendmentText.trim()}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isSubmittingAmendment ? 'Submitting...' : 'Submit Amendment'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Left Product Drawer ── */}
      {isDrawerOpen && (
        <QuotationProductsDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          productSlides={productSlides}
          currentSlideId={currentSlide?.id ?? ''}
          onSelectSlide={(slideId) => {
            const targetIdx = productSlides.findIndex((s) => s.id === slideId)
            if (targetIdx !== -1) {
              goToSlide(targetIdx)
              setViewModePreference('SLIDE')
            }
          }}
          sections={sections}
          sectionsMap={sectionsMap}
          itemsMap={itemsMap}
          lineItemsCount={lineItems.length}
          coveredLineItems={coveredLineItems}
          coveragePct={coveragePct}
          getSectionsForCard={getSectionsForCard}
          getRowsForSection={getRowsForSection}
        />
      )}

      {/* ── Used Materials Palette (Project Scope Reuse with Drag & Drop) ── */}
      {isUsedPaletteOpen && (
        <UsedMaterialsPalette
          isOpen={isUsedPaletteOpen}
          onClose={() => setIsUsedPaletteOpen(false)}
          leadId={lead.id}
          itemsMap={itemsMap}
          sectionsMap={sectionsMap}
          productSlides={productSlides}
          activeSection={activeSectionObj}
          currentCardKey={currentCardKey}
          onInsertItem={(item, targetSectionId) => handlePasteItemToSection(item, targetSectionId)}
          onCopyItem={handleCopyMaterial}
        />
      )}

      {/* ── Floating Side Navigation Chevrons (Desktop & Tablet) ── */}
      {viewModePreference === 'SLIDE' && (
        <>
          {safeSlideIndex > 0 && (
            <button
              onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
              className="fixed left-2 xl:left-4 top-1/2 -translate-y-1/2 z-20 hidden md:flex h-11 w-11 xl:h-12 xl:w-12 items-center justify-center rounded-full border border-border/80 bg-background/95 text-foreground shadow-2xl backdrop-blur-md transition-all hover:scale-110 hover:border-primary hover:bg-primary hover:text-primary-foreground active:scale-95 cursor-pointer"
              title={`Previous Quotation: ${productSlides[safeSlideIndex - 1]?.title} (Left Arrow)`}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}
          {safeSlideIndex < productSlides.length - 1 && (
            <button
              onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
              className="fixed right-2 xl:right-4 top-1/2 -translate-y-1/2 z-20 hidden md:flex h-11 w-11 xl:h-12 xl:w-12 items-center justify-center rounded-full border border-border/80 bg-background/95 text-foreground shadow-2xl backdrop-blur-md transition-all hover:scale-110 hover:border-primary hover:bg-primary hover:text-primary-foreground active:scale-95 cursor-pointer"
              title={`Next Quotation: ${productSlides[safeSlideIndex + 1]?.title} (Right Arrow)`}
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}
        </>
      )}

      {/* ── Product Navigation Bar (Slide Stepper & Drawer Trigger) ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card p-3 shadow-xs">
        {/* Left: Product list drawer trigger & Used Materials Palette trigger */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary shadow-2xs hover:bg-primary/20 transition-colors cursor-pointer"
            title="Open Product Navigator"
          >
            <Layers className="w-4 h-4" />
            <span>Product List ({safeSlideIndex + 1}/{productSlides.length})</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          </button>

          <button
            onClick={() => setIsUsedPaletteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-300 shadow-2xs hover:bg-amber-500/20 transition-colors cursor-pointer"
            title="Open Used Materials in this Project (Drag & Drop to reuse)"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Used Materials</span>
          </button>

          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 shadow-2xs hover:bg-emerald-500/20 transition-colors cursor-pointer"
            title="Upload Wall Paneling, Cabinet, Ceiling, or Purchase Requisition (PDF, Excel, Word)"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Import File</span>
          </button>

          <button
            type="button"
            onClick={() => setIsReviewModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-800 dark:text-blue-300 shadow-2xs hover:bg-blue-500/20 transition-colors cursor-pointer"
            title="Review which quotation products have materials entered or are missing"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Review ({coveredLineItems}/{lineItems.length})</span>
          </button>
        </div>

        {/* Center: Slide Stepper Navigation */}
        <div className="flex items-center rounded-xl border border-border/80 bg-muted/40 p-1 shadow-2xs">
          <button
            onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
            disabled={safeSlideIndex === 0}
            className="flex items-center gap-1 px-3 py-1 text-xs font-bold text-foreground rounded-lg hover:bg-background disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
            title="Previous Quotation (Left Arrow)"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <span className="px-3 text-xs font-black text-foreground border-x border-border/60">
            Slide {safeSlideIndex + 1} of {productSlides.length}
          </span>

          <button
            onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
            disabled={safeSlideIndex === productSlides.length - 1}
            className="flex items-center gap-1 px-3 py-1 text-xs font-bold text-foreground rounded-lg hover:bg-background disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
            title="Next Quotation (Right Arrow)"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right: View mode toggle */}
        <div className="flex items-center rounded-lg border border-border/70 bg-card p-0.5 text-xs">
          <button
            onClick={() => setViewModePreference('SLIDE')}
            className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              viewModePreference === 'SLIDE'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Slide View
          </button>
          <button
            onClick={() => setViewModePreference('ALL')}
            className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              viewModePreference === 'ALL'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All Products
          </button>
          <button
            onClick={() => setViewModePreference('TOTAL')}
            className={`px-3 py-1 rounded-md font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
              viewModePreference === 'TOTAL'
                ? 'bg-[#1f363d] text-white shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Total Requisition</span>
            {totalRequisitionSummary.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 font-bold">
                {totalRequisitionSummary.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ── Main Canvas ── */}
      {/* Slide animation keyframes injected once */}
      <style>{`
        @keyframes slideInRight { from { opacity: 0; transform: translateX(48px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes slideInLeft  { from { opacity: 0; transform: translateX(-48px); } to { opacity: 1; transform: translateX(0); } }
        .slide-in-right { animation: slideInRight 0.32s cubic-bezier(0.22,1,0.36,1) both; }
        .slide-in-left  { animation: slideInLeft  0.32s cubic-bezier(0.22,1,0.36,1) both; }
      `}</style>
      {viewModePreference === 'SLIDE' ? (
        <div className="space-y-6">
          {/* Animated slide wrapper — key forces remount on slide change */}
          <div
            key={safeSlideIndex}
            className={slideDirection === 'right' ? 'slide-in-right' : 'slide-in-left'}
          >
          {currentSlide.type === 'LINE_ITEM' && currentSlide.item ? (() => {
            const isCurrentDisabled = currentSlide.quotationStatus === 'DISABLED'
            const isCurrentNew = currentSlide.quotationStatus === 'NEW'
            const currentHistoricalItems = currentSlide.item?.id ? (historicalItemsByLineItemId[currentSlide.item.id] ?? []) : []
            const bannerClass = isCurrentDisabled
              ? 'rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-900/70 p-5 md:p-6 shadow-sm opacity-90'
              : isCurrentNew
              ? 'rounded-2xl border-2 border-emerald-400/80 dark:border-emerald-600/80 bg-gradient-to-br from-emerald-500/[0.10] via-card to-emerald-500/[0.03] p-5 md:p-6 shadow-sm'
              : 'rounded-2xl border-2 border-primary/25 bg-gradient-to-br from-primary/[0.04] via-card to-primary/[0.02] p-5 md:p-6 shadow-sm'

            return (
            <div className="space-y-6">
              {/* Level 1 Hero Banner */}
              <div className={bannerClass}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-primary">
                        Quotation Product
                      </span>
                      {isCurrentDisabled && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-400/50 bg-slate-200 dark:bg-slate-800 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          <Lock className="w-3 h-3" />
                          Disabled in Quotation (View History Only)
                        </span>
                      )}
                      {isCurrentNew && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          <Sparkles className="w-3 h-3" />
                          New in Updated Quotation
                        </span>
                      )}
                      <div className="inline-flex items-center rounded-md border border-border bg-muted/60 overflow-hidden shadow-2xs">
                        <button
                          type="button"
                          onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
                          disabled={safeSlideIndex === 0}
                          className="px-2 py-1 text-muted-foreground hover:text-foreground hover:bg-background/80 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                          title="Previous Quotation (Left Arrow)"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-x border-border/60">
                          Slide {safeSlideIndex + 1} of {productSlides.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
                          disabled={safeSlideIndex === productSlides.length - 1}
                          className="px-2 py-1 text-muted-foreground hover:text-foreground hover:bg-background/80 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                          title="Next Quotation (Right Arrow)"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {currentSlide.sectionName && (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 px-3 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 shadow-2xs">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Floor:</span>
                          <span>{currentSlide.sectionName}</span>
                        </span>
                      )}
                      {currentSlide.areaName && (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-400/40 bg-blue-500/10 px-3 py-1 text-xs font-bold text-blue-700 dark:text-blue-300 shadow-2xs">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600/70 dark:text-blue-400/70">Area:</span>
                          <span>{currentSlide.areaName}</span>
                        </span>
                      )}
                    </div>

                    <h2 className="text-2xl md:text-3xl font-black text-foreground tracking-tight leading-snug">
                      {currentSlide.title}
                    </h2>
                  </div>

                  {/* Right: Quantity / Sqft display (replaces quotation budget in the same design) */}
                  {currentSlide.quantity != null && (
                    <div className="lg:text-right shrink-0 bg-background/60 lg:bg-transparent p-3 lg:p-0 rounded-xl border lg:border-none border-border/60">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                        Quantity / Sqft
                      </span>
                      <span className="text-2xl md:text-3xl font-black text-foreground tracking-tight">
                        {currentSlide.quantity} <span className="text-base md:text-lg font-bold text-muted-foreground">{currentSlide.unit || 'Sqft'}</span>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Disabled Quotation Product History Banner (Read-Only) */}
              {isCurrentDisabled && (
                <DisabledProductHistoryCard
                  disabledNote={currentSlide.disabledNote}
                  historicalItems={currentHistoricalItems}
                />
              )}

              {/* Ceiling Scope Workflow & Direct Vendor Work Order Component */}
              {!isCurrentDisabled && isCurrentSlideCeiling && (
                <CeilingVendorWorkOrderCard
                  leadId={lead.id}
                  lineItemId={currentSlide.item?.id}
                  lineItemTitle={currentSlide.title}
                  lineItemAmount={currentSlide.amount}
                  lineItemQuantity={currentSlide.quantity}
                  lineItemUnit={currentSlide.unit}
                  lineItemMaterials={currentSlide.materials}
                  areaName={currentSlide.areaName}
                  activeWorkOrder={currentSlideCeilingWorkOrder}
                  canManage={canManageCeilingWorkOrder}
                  isBoqLeader={isBoqLeader}
                  isPc={isPc}
                  executionMode={currentExecutionMode}
                  onChangeExecutionMode={(mode) =>
                    setExecutionModes((prev) => ({ ...prev, [currentCardKey]: mode }))
                  }
                  onWorkOrderSaved={reloadVendorAgreements}
                />
              )}

              {/* Level 2 Requisition Sections for this active product (Only when in Requisition mode or if supplementary rows exist) */}
              {(!isCurrentSlideCeiling || currentExecutionMode === 'REQUISITION' || currentSlideSections.length > 0) && (
              <div className="space-y-5">
                {isCurrentSlideCeiling && currentExecutionMode === 'WORK_ORDER' && (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border/60 text-xs">
                    <span className="font-semibold text-muted-foreground">
                      Supplementary Site Materials (Optional with Vendor Work Order)
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Main scope is handled by contractor. Only add items if Aesthetic Interior supplies raw materials directly.
                    </span>
                  </div>
                )}
                {currentSlideSections.length === 0 ? (
                  isCurrentDisabled ? null : (
                  <div className="rounded-2xl border-2 border-dashed border-border/80 bg-card/50 p-8 text-center space-y-3">
                    <Package className="w-8 h-8 mx-auto text-muted-foreground/40" />
                    <div>
                      <h4 className="text-sm font-bold text-foreground">No material sections configured for this quotation item.</h4>
                      <p className="text-xs text-muted-foreground mt-1">
                        Add a section (Core Structural Boards, Fasteners, Hardware, etc.) to start specifying required materials.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsAddSectionModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
                    >
                      <Plus className="w-4 h-4" /> Add First Section
                    </button>
                  </div>
                  )
                ) : (
                  currentSlideSections.map((section) => (
                    <SlideSectionItem
                      key={section.id}
                      section={section}
                      cardKey={currentCardKey}
                      rows={getRowsForSection(currentCardKey, section.id)}
                      currentSlideItemId={currentSlide.item?.id}
                      copiedMaterial={copiedMaterial}
                      copiedRowData={copiedRowData}
                      boqSavedAccessories={boqSavedAccessories}
                      boqSavedAppliances={boqSavedAppliances}
                      updateRow={updateRow}
                      updateVariant={updateVariant}
                      addRow={addRow}
                      removeRow={removeRow}
                      loadPresetForSection={loadPresetForSection}
                      loadCabinetPresetForSection={loadCabinetPresetForSection}
                      loadAccessoryPresetForSection={loadAccessoryPresetForSection}
                      loadAppliancePresetForSection={loadAppliancePresetForSection}
                      loadCeilingPresetForSection={loadCeilingPresetForSection}
                      toggleSectionCollapse={toggleSectionCollapse}
                      removeSection={removeSection}
                      handleSelectSavedAccessory={handleSelectSavedAccessory}
                      handleSaveNewAccessory={handleSaveNewAccessory}
                      handleSelectSavedAppliance={handleSelectSavedAppliance}
                      handlePasteItemToSection={handlePasteItemToSection}
                      handleCopyRowFromSection={handleCopyRowFromSection}
                      boardOptions={boardFinishCatalog.boards}
                      prelaminatedOptions={boardFinishCatalog.prelaminated}
                      hplBrands={boardFinishCatalog.hpl}
                      docuOptions={boardFinishCatalog.docu}
                      onAddNewBoardFinish={handleAddNewBoardFinish}
                      readOnly={isCurrentDisabled}
                    />
                  ))
                )}

                {/* Inline Add Section trigger */}
                {!isCurrentDisabled && (
                <div className="rounded-xl border border-dashed border-border/80 bg-card/60 p-4 text-center">
                  <button
                    onClick={() => setIsAddSectionModalOpen(true)}
                    className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:text-primary/80 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Another Section to {currentSlide.title}
                  </button>
                </div>
                )}
              </div>
              )}
            </div>
            )
          })() : (
            /* Extra & General Materials Slide */
            <div className="space-y-6">
              <div className="rounded-2xl border-2 border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-card to-amber-500/5 p-5 shadow-sm">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Extra & General Materials
                      </span>
                      <div className="inline-flex items-center rounded-md border border-border bg-muted/60 overflow-hidden shadow-2xs">
                        <button
                          type="button"
                          onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
                          disabled={safeSlideIndex === 0}
                          className="px-2 py-1 text-muted-foreground hover:text-foreground hover:bg-background/80 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                          title="Previous Quotation (Left Arrow)"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider border-x border-border/60">
                          Slide {safeSlideIndex + 1} of {productSlides.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
                          disabled={safeSlideIndex === productSlides.length - 1}
                          className="px-2 py-1 text-muted-foreground hover:text-foreground hover:bg-background/80 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                          title="Next Quotation (Right Arrow)"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <h2 className="text-xl md:text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
                      <Sparkles className="w-6 h-6 text-amber-500" />
                      Extra &amp; Total Requisition (Direct Entry)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Enter total requisitions directly or import a Wall Paneling, Cabinet, Ceiling, or Purchase file (PDF / Excel / Word).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsImportModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import PDF / Excel / Word
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewModePreference('TOTAL')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground shadow-xs transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-primary" />
                      View Total Summary
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-5">
                {currentSlideSections.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-amber-500/30 bg-card/50 p-8 text-center space-y-3">
                    <Package className="w-8 h-8 mx-auto text-amber-500/40" />
                    <div>
                      <h4 className="text-sm font-bold text-foreground">No general sections added yet.</h4>
                      <p className="text-xs text-muted-foreground mt-1">
                        Add a Wall Paneling, Closet/Cabinet, Accessories, or Appliance section to specify site supplies.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsAddSectionModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors shadow-sm"
                    >
                      <Plus className="w-4 h-4" /> Add General Section
                    </button>
                  </div>
                ) : (
                  currentSlideSections.map((section) => (
                    <SlideSectionItem
                      key={section.id}
                      section={section}
                      cardKey={EXTRA_KEY}
                      rows={getRowsForSection(EXTRA_KEY, section.id)}
                      currentSlideItemId={undefined}
                      copiedMaterial={copiedMaterial}
                      copiedRowData={copiedRowData}
                      boqSavedAccessories={boqSavedAccessories}
                      boqSavedAppliances={boqSavedAppliances}
                      updateRow={updateRow}
                      updateVariant={updateVariant}
                      addRow={addRow}
                      removeRow={removeRow}
                      loadPresetForSection={loadPresetForSection}
                      loadCabinetPresetForSection={loadCabinetPresetForSection}
                      loadAccessoryPresetForSection={loadAccessoryPresetForSection}
                      loadAppliancePresetForSection={loadAppliancePresetForSection}
                      loadCeilingPresetForSection={loadCeilingPresetForSection}
                      toggleSectionCollapse={toggleSectionCollapse}
                      removeSection={removeSection}
                      handleSelectSavedAccessory={handleSelectSavedAccessory}
                      handleSaveNewAccessory={handleSaveNewAccessory}
                      handleSelectSavedAppliance={handleSelectSavedAppliance}
                      handlePasteItemToSection={handlePasteItemToSection}
                      handleCopyRowFromSection={handleCopyRowFromSection}
                      boardOptions={boardFinishCatalog.boards}
                      prelaminatedOptions={boardFinishCatalog.prelaminated}
                      hplBrands={boardFinishCatalog.hpl}
                      docuOptions={boardFinishCatalog.docu}
                      onAddNewBoardFinish={handleAddNewBoardFinish}
                    />
                  ))
                )}

                <div className="rounded-xl border border-dashed border-border/80 bg-card/60 p-4 text-center">
                  <button
                    onClick={() => setIsAddSectionModalOpen(true)}
                    className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:text-primary/80 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Another Section to Extra & General
                  </button>
                </div>
              </div>
            </div>
          )}{/* end slide content conditional */}
          </div>{/* end animated slide wrapper */}
        </div>
      ) : viewModePreference === 'TOTAL' ? (
        /* Total Requisition Consolidated View + Direct Entry */
        <div className="space-y-6">
          <div className="rounded-2xl border-2 border-[#1f363d]/30 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-primary" />
                  Total Requisition Summary ({totalRequisitionSummary.length} Items)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Combined total materials across all rooms and direct/imported requisitions. Upload a PDF, Excel, or Word file to add or replace totals automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import Requisition File
                </button>
                <button
                  type="button"
                  onClick={() => setIsPdfModalOpen(true)}
                  disabled={totalMaterialRows === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-input bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold text-foreground shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5 text-blue-600" />
                  Export Total PDF
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-border/80 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#1f363d] text-white text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">SL</th>
                      <th className="py-2.5 px-3 w-48">Category / Product Type</th>
                      <th className="py-2.5 px-3">Material Description</th>
                      <th className="py-2.5 px-3 text-center w-28">Total Qty</th>
                      <th className="py-2.5 px-3 w-52">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 bg-card">
                    {totalRequisitionSummary.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-muted-foreground">
                          No requisition items yet. Click <strong>Import Requisition File</strong> above to upload a PDF, Excel, or Word file, or add sections below.
                        </td>
                      </tr>
                    ) : (
                      totalRequisitionSummary.map((row, idx) => (
                        <tr key={row.key} className="hover:bg-muted/30">
                          <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-foreground">
                            {row.productType}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-foreground">
                            {row.description}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-primary whitespace-nowrap">
                            {Math.round(row.qty * 10) / 10} {row.unit}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-muted-foreground">
                            {row.sources.join(', ')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Direct / Imported Total Requisition Editor */}
          <ExtraCard
            sections={getSectionsForCard(EXTRA_KEY)}
            getRowsForSection={(sectionId) => getRowsForSection(EXTRA_KEY, sectionId)}
            onChangeRow={(sectionId, ri, field, val) => updateRow(EXTRA_KEY, sectionId, ri, field, val)}
            onUpdateVariant={(sectionId, ri, field, val) => updateVariant(EXTRA_KEY, sectionId, ri, field, val)}
            onAddRow={(sectionId) => addRow(EXTRA_KEY, sectionId, undefined)}
            onRemoveRow={(sectionId, ri) => removeRow(EXTRA_KEY, sectionId, ri)}
            onLoadPreset={(sectionId, subType) => loadPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadCabinetPreset={(sectionId, subType) => loadCabinetPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadAccessoryPreset={(sectionId, subType) => loadAccessoryPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadAppliancePreset={(sectionId, subType) => loadAppliancePresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onAddSection={(cat, wpSub, cabSub, accSub, appSub, ceilSub, includeSchedule) => addSection(EXTRA_KEY, cat, wpSub, cabSub, accSub, appSub, ceilSub, undefined, includeSchedule)}
            onRemoveSection={(sectionId) => removeSection(EXTRA_KEY, sectionId)}
            onToggleSectionCollapse={(sectionId) => toggleSectionCollapse(EXTRA_KEY, sectionId)}
            boqSavedAccessories={boqSavedAccessories}
            onSelectSavedAccessory={(sectionId, ri, item) => handleSelectSavedAccessory(EXTRA_KEY, sectionId, ri, item)}
            onSaveNewSavedAccessory={handleSaveNewAccessory}
            boqSavedAppliances={boqSavedAppliances}
            onSelectSavedAppliance={(sectionId, ri, item) => handleSelectSavedAppliance(EXTRA_KEY, sectionId, ri, item)}
            onPasteItem={(sectionId, pItem) => handlePasteItemToSection(pItem, sectionId, EXTRA_KEY)}
            onCopyRow={(sectionId, ri) => handleCopyRowFromSection(sectionId, ri, EXTRA_KEY)}
            copiedItem={copiedMaterial}
            copiedRowData={copiedRowData}
          />
        </div>
      ) : (
        /* All Products Vertical View */
        <div className="space-y-8">
          {quotation && lineItems.length > 0 ? (
            <div className="space-y-8">
              {sections.map((section) => {
                const sectionItems = lineItems.filter((li) => li.sectionId === section.id)
                if (sectionItems.length === 0) return null

                return (
                  <div key={section.id} className="space-y-4">
                    <div className="flex items-center gap-2 border-b border-border/70 bg-muted/10 px-2 pb-3 pt-3">
                      <div className="p-1.5 rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                        <Layers className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Quotation group</p>
                        <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">{section.name}</h2>
                      </div>
                      <span className="text-xs font-medium text-muted-foreground ml-auto bg-muted px-2.5 py-0.5 rounded-full border border-border/40">
                        {sectionItems.length} {sectionItems.length !== 1 ? 'line items' : 'line item'}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {sectionItems.map((li) => {
                        const area = li.areaId ? areaMap.get(li.areaId) : undefined
                        return (
                          <QuotationLineItemCard
                            key={li.id}
                            item={li}
                            area={area}
                            sections={getSectionsForCard(li.id)}
                            getRowsForSection={(sectionId) => getRowsForSection(li.id, sectionId)}
                            onChangeRow={(sectionId, ri, field, val) => updateRow(li.id, sectionId, ri, field, val)}
                            onUpdateVariant={(sectionId, ri, field, val) => updateVariant(li.id, sectionId, ri, field, val)}
                            onAddRow={(sectionId) => addRow(li.id, sectionId, li.id)}
                            onRemoveRow={(sectionId, ri) => removeRow(li.id, sectionId, ri)}
                            onLoadPreset={(sectionId, subType) => loadPresetForSection(li.id, sectionId, subType, li.id)}
                            onLoadCabinetPreset={(sectionId, subType) => loadCabinetPresetForSection(li.id, sectionId, subType, li.id)}
                            onLoadAccessoryPreset={(sectionId, subType) => loadAccessoryPresetForSection(li.id, sectionId, subType, li.id)}
                            onLoadAppliancePreset={(sectionId, subType) => loadAppliancePresetForSection(li.id, sectionId, subType, li.id)}
                            onAddSection={(cat, wpSub, cabSub, accSub, appSub, ceilSub, includeSchedule) => addSection(li.id, cat, wpSub, cabSub, accSub, appSub, ceilSub, li.id, includeSchedule)}
                            onRemoveSection={(sectionId) => removeSection(li.id, sectionId)}
                            onToggleSectionCollapse={(sectionId) => toggleSectionCollapse(li.id, sectionId)}
                            boqSavedAccessories={boqSavedAccessories}
                            onSelectSavedAccessory={(sectionId, ri, item) => handleSelectSavedAccessory(li.id, sectionId, ri, item)}
                            onSaveNewSavedAccessory={handleSaveNewAccessory}
                            boqSavedAppliances={boqSavedAppliances}
                            onSelectSavedAppliance={(sectionId, ri, item) => handleSelectSavedAppliance(li.id, sectionId, ri, item)}
                            onPasteItem={(sectionId, pItem) => handlePasteItemToSection(pItem, sectionId, li.id)}
                            onCopyRow={(sectionId, ri) => handleCopyRowFromSection(sectionId, ri, li.id)}
                            copiedItem={copiedMaterial}
                            copiedRowData={copiedRowData}
                            ceilingWorkOrder={vendorAgreements.find((ag) => ag.quotationLineItemId === li.id && ag.workCategory === 'CEILING')}
                            quotationStatus={getProductSyncStatus(li)}
                            disabledNote={disabledItemNotes[li.id] ?? null}
                            historicalItems={historicalItemsByLineItemId[li.id] ?? []}
                          />
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}

          {/* Extra Card in All View */}
          <ExtraCard
            sections={getSectionsForCard(EXTRA_KEY)}
            getRowsForSection={(sectionId) => getRowsForSection(EXTRA_KEY, sectionId)}
            onChangeRow={(sectionId, ri, field, val) => updateRow(EXTRA_KEY, sectionId, ri, field, val)}
            onUpdateVariant={(sectionId, ri, field, val) => updateVariant(EXTRA_KEY, sectionId, ri, field, val)}
            onAddRow={(sectionId) => addRow(EXTRA_KEY, sectionId, undefined)}
            onRemoveRow={(sectionId, ri) => removeRow(EXTRA_KEY, sectionId, ri)}
            onLoadPreset={(sectionId, subType) => loadPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadCabinetPreset={(sectionId, subType) => loadCabinetPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadAccessoryPreset={(sectionId, subType) => loadAccessoryPresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onLoadAppliancePreset={(sectionId, subType) => loadAppliancePresetForSection(EXTRA_KEY, sectionId, subType, undefined)}
            onAddSection={(cat, wpSub, cabSub, accSub, appSub, ceilSub, includeSchedule) => addSection(EXTRA_KEY, cat, wpSub, cabSub, accSub, appSub, ceilSub, undefined, includeSchedule)}
            onRemoveSection={(sectionId) => removeSection(EXTRA_KEY, sectionId)}
            onToggleSectionCollapse={(sectionId) => toggleSectionCollapse(EXTRA_KEY, sectionId)}
            boqSavedAccessories={boqSavedAccessories}
            onSelectSavedAccessory={(sectionId, ri, item) => handleSelectSavedAccessory(EXTRA_KEY, sectionId, ri, item)}
            onSaveNewSavedAccessory={handleSaveNewAccessory}
            boqSavedAppliances={boqSavedAppliances}
            onSelectSavedAppliance={(sectionId, ri, item) => handleSelectSavedAppliance(EXTRA_KEY, sectionId, ri, item)}
            onPasteItem={(sectionId, pItem) => handlePasteItemToSection(pItem, sectionId, EXTRA_KEY)}
            onCopyRow={(sectionId, ri) => handleCopyRowFromSection(sectionId, ri, EXTRA_KEY)}
            copiedItem={copiedMaterial}
            copiedRowData={copiedRowData}
          />
        </div>
      )}

      {/* ── Requisition Notes ── */}
      <div className="rounded-xl border border-border/80 bg-card p-4 shadow-xs space-y-2">
        <label className="text-xs font-bold text-foreground uppercase tracking-wider">
          Requisition Remarks / Special Factory Notes
        </label>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Waterproof BWP grade required for kitchen sink area. Material delivery target Oct 20."
          className="w-full bg-background border border-input rounded-md p-2.5 text-xs text-foreground focus:ring-1 focus:ring-primary shadow-xs"
        />
      </div>

      {/* Spacer so fixed bottom bar never covers content */}
      <div aria-hidden className="h-24 shrink-0" />

      {/* ── Always-visible Bottom Workspace Bar (Contextual Smart Bar) ── */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border/80 bg-background/95 px-4 py-4 shadow-2xl backdrop-blur-md md:px-6">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3">
          {/* Left: Product slide info & Navigator trigger */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-sm font-bold text-primary hover:bg-primary/20 transition-colors shadow-sm"
              title="Open Product List Drawer"
            >
              <Layers className="w-5 h-5" />
              <span className="font-extrabold">{safeSlideIndex + 1}/{productSlides.length}</span>
              <span className="hidden sm:inline truncate max-w-[150px] font-semibold">{currentSlide?.title}</span>
            </button>

            {viewModePreference === 'SLIDE' && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => goToSlide((prev) => Math.max(0, prev - 1))}
                  disabled={safeSlideIndex === 0}
                  className="p-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted disabled:opacity-30 transition-colors"
                  title="Previous Product"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  onClick={() => goToSlide((prev) => Math.min(productSlides.length - 1, prev + 1))}
                  disabled={safeSlideIndex === productSlides.length - 1}
                  className="p-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted disabled:opacity-30 transition-colors"
                  title="Next Product"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>

          {/* Center: Contextual Action Buttons ("Which section it will hit") */}
          <div className="flex flex-wrap items-center gap-2">
            {activeSectionObj ? (
              <>
                {/* Target section badge */}
                <div className="hidden lg:flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-muted/60 border border-border/60 text-sm">
                  <Target className="w-5 h-5 text-primary animate-pulse" />
                  <span className="text-muted-foreground font-medium">Target:</span>
                  <span className="font-bold text-foreground truncate max-w-[200px]">
                    {activeSectionName}
                  </span>
                </div>

                {/* Add Material to active section button */}
                <button
                  onClick={() => {
                    if (activeSectionObj) {
                      addRow(
                        currentCardKey,
                        activeSectionObj.id,
                        currentSlide?.type === 'LINE_ITEM' ? currentSlide.item?.id : undefined
                      )
                      if (activeSectionObj.collapsed) {
                        toggleSectionCollapse(currentCardKey, activeSectionObj.id)
                      }
                      setTimeout(() => {
                        document.getElementById(`section-dom-${activeSectionObj.id}`)?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        })
                      }, 50)
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-sm font-bold shadow-sm transition-colors"
                  title={`Add a material row to ${activeSectionName}`}
                >
                  <Plus className="w-5 h-5" />
                  <span>Add Material</span>
                  <span className="hidden sm:inline font-semibold opacity-90">({activeSectionName})</span>
                </button>

                {/* Add Section button */}
                <button
                  onClick={() => setIsAddSectionModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-card hover:bg-muted px-4 py-2.5 text-sm font-bold text-foreground shadow-2xs transition-colors"
                  title="Add a new section to this product"
                >
                  <Plus className="w-5 h-5 text-primary" />
                  <span>Add Section</span>
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsAddSectionModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-1.5 text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Section to this Product</span>
              </button>
            )}

            {/* Used Materials trigger in Bottom Bar */}
            <button
              onClick={() => setIsUsedPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-4 py-2.5 text-sm font-bold text-amber-800 dark:text-amber-300 transition-colors shadow-2xs cursor-pointer"
              title="Open Used Materials in this Project (Drag & drop to reuse)"
            >
              <Sparkles className="w-5 h-5 text-amber-500" />
              <span className="hidden sm:inline">Used Materials</span>
            </button>
          </div>

          {/* Right: Push to Purchase / Save / Submit / PDF */}
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={() => setIsPartialPushModalOpen(true)}
              disabled={isPending || requisitionItems.length === 0}
              className="inline-flex items-center justify-center rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 px-3.5 py-2.5 text-sm font-bold text-purple-800 dark:text-purple-300 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
              title="Push partial / category (e.g. Wall Paneling) directly into Purchase pipeline while continuing other categories"
            >
              <Truck className="mr-1.5 h-4 w-4 text-purple-600 dark:text-purple-400" />
              <span className="hidden md:inline">Push</span> to Purchase
            </button>
            <button
              onClick={() => handleSave('DRAFT')}
              className="inline-flex items-center justify-center rounded-xl border border-input bg-card px-4 py-2.5 text-sm font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-50"
            >
              <Save className="mr-2 h-5 w-5 text-amber-500" />
              <span className="hidden sm:inline">Save</span> Draft
              <span className="ml-2 hidden xl:inline rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                Ctrl+S
              </span>
            </button>
            <button
              onClick={() => setIsPdfModalOpen(true)}
              disabled={isPending || totalMaterialRows === 0}
              className="inline-flex items-center justify-center rounded-xl border border-input bg-card px-4 py-2.5 text-sm font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-50"
            >
              <Receipt className="mr-2 h-5 w-5 text-blue-600" />
              PDF
            </button>
            <button
              onClick={() => handleSave('SUBMITTED')}
              disabled={isPending || totalMaterialRows === 0}
              className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <Send className="mr-2 h-5 w-5" />
              <span className="hidden sm:inline">Submit Batch</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Push Partial / Category to Purchase Modal ── */}
      {isPartialPushModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Truck className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                  Push Partial to Purchase Pipeline
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Decouple and push specific categories directly into the Purchase pipeline.
                  Procurement can immediately buy materials while you simultaneously draft other categories (or while Site Work is already active).
                </p>
              </div>
              <button
                onClick={() => setIsPartialPushModalOpen(false)}
                className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {availableCategoriesForPush.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No material items currently added to push.
                </div>
              ) : (
                availableCategoriesForPush.map(({ category, label, count }) => (
                  <div
                    key={category}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 transition-colors"
                  >
                    <div>
                      <div className="text-sm font-bold text-foreground">{label}</div>
                      <div className="text-xs text-muted-foreground font-mono">{count} items configured</div>
                    </div>
                    <button
                      onClick={() => handlePushCategory(category)}
                      disabled={isPushingPartial}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isPushingPartial ? 'Pushing...' : 'Push to Purchase 🚀'}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setIsPartialPushModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-input hover:bg-muted transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

