'use client'

import { useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { toast } from '@/components/ui/sonner'
import type {
  ParsedRequisitionResult,
  ParsedRequisitionRow,
  RequisitionImportFileType,
} from '@/lib/requisition-file-importer'

const FILE_TYPE_OPTIONS: { value: RequisitionImportFileType; label: string; hint: string }[] = [
  { value: 'AUTO', label: 'Auto-Detect Type', hint: 'Automatically classify Boards, Decorative, Hardware, Gum, etc.' },
  { value: 'WALL_PANELING', label: 'Wall Paneling', hint: 'Boards, PU Stone, Charcoal, T-Bit, Screws, Nails & Gum' },
  { value: 'CABINETS_CLOSETS', label: 'Cabinets & Closets', hint: 'Carcass Boards, Shutter HPL/Pre-lam, Hinges & Hardware' },
  { value: 'CEILING_ELECTRICAL', label: 'Ceiling & Electrical', hint: 'T-5 Linear Lights, Spotlights, Drivers, Switches & Cables' },
  { value: 'ACCESSORIES', label: 'Accessories & Hardware', hint: 'Kitchen Baskets, Pantry Units, Organizers & Fittings' },
  { value: 'APPLIANCES', label: 'Appliances', hint: 'Hobs, Chimneys, Ovens, Microwaves, Sinks & Purifiers' },
  { value: 'EXTRA', label: 'General / Other', hint: 'General site supplies, civil & miscellaneous materials' },
]

type SectionOption = {
  key: string
  workCategory: ParsedRequisitionRow['workCategory']
  subType: string
  label: string
}

const SECTION_OPTIONS: SectionOption[] = [
  { key: 'WALL_PANELING::CORE_BOARDS', workCategory: 'WALL_PANELING', subType: 'CORE_BOARDS', label: 'Wall Paneling — Core Boards' },
  { key: 'WALL_PANELING::LOUVERS_PROFILES', workCategory: 'WALL_PANELING', subType: 'LOUVERS_PROFILES', label: 'Wall Paneling — Decorative Panels' },
  { key: 'WALL_PANELING::SCREWS_FASTENERS', workCategory: 'WALL_PANELING', subType: 'SCREWS_FASTENERS', label: 'Wall Paneling — Hardware (Screws)' },
  { key: 'WALL_PANELING::NAILS_PINS', workCategory: 'WALL_PANELING', subType: 'NAILS_PINS', label: 'Wall Paneling — Nails & Pins' },
  { key: 'WALL_PANELING::ADHESIVES', workCategory: 'WALL_PANELING', subType: 'ADHESIVES', label: 'Wall Paneling — Adhesives & Glues' },
  { key: 'CABINETS_CLOSETS::CORE_BOARDS', workCategory: 'CABINETS_CLOSETS', subType: 'CORE_BOARDS', label: 'Cabinets — Carcass Core Boards' },
  { key: 'CABINETS_CLOSETS::HPL_PASTING', workCategory: 'CABINETS_CLOSETS', subType: 'HPL_PASTING', label: 'Cabinets — Shutter Finishes (HPL)' },
  { key: 'CABINETS_CLOSETS::HARDWARE_ACCESSORIES', workCategory: 'CABINETS_CLOSETS', subType: 'HARDWARE_ACCESSORIES', label: 'Cabinets — Hardware & Hinges' },
  { key: 'CEILING::CEILING_LIGHTING', workCategory: 'CEILING', subType: 'CEILING_LIGHTING', label: 'Ceiling Lighting & Linear Profiles' },
  { key: 'ELECTRICAL_WORK::ELECTRICAL_DEVICES', workCategory: 'ELECTRICAL_WORK', subType: 'ELECTRICAL_DEVICES', label: 'Electrical Devices & Drivers' },
  { key: 'ACCESSORIES::HARDWARE_FITTINGS', workCategory: 'ACCESSORIES', subType: 'HARDWARE_FITTINGS', label: 'Accessories — Hardware & Fittings' },
  { key: 'APPLIANCES::CORE_APPLIANCES', workCategory: 'APPLIANCES', subType: 'CORE_APPLIANCES', label: 'Kitchen & Home Appliances' },
  { key: 'FURNITURE::GENERAL', workCategory: 'FURNITURE', subType: 'GENERAL', label: 'General & Other Supplies' },
]

const LAMINATE_TYPE_OPTIONS = [
  { value: 'PRELAMINATED', label: 'Pre-lam' },
  { value: 'HPL', label: 'HPL' },
  { value: 'DUCO', label: 'Duco' },
  { value: '', label: 'Raw' },
]

export function ImportRequisitionModal({
  isOpen,
  onClose,
  onImportConfirm,
}: {
  isOpen: boolean
  onClose: () => void
  onImportConfirm: (
    result: ParsedRequisitionResult,
    options: { mode: 'append' | 'replace'; autoSave: boolean },
  ) => void | Promise<void>
}) {
  const [fileTypeHint, setFileTypeHint] = useState<RequisitionImportFileType>('AUTO')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isParsing, setIsParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [parsedMeta, setParsedMeta] = useState<Omit<ParsedRequisitionResult, 'rows'> | null>(null)
  const [editableRows, setEditableRows] = useState<ParsedRequisitionRow[]>([])
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append')
  const [autoSave, setAutoSave] = useState(true)
  const [isImporting, setIsImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const groupedSections = useMemo(() => {
    const groups = new Map<
      string,
      {
        sectionKey: string
        label: string
        workCategory: ParsedRequisitionRow['workCategory']
        subType: string
        items: { row: ParsedRequisitionRow; index: number }[]
      }
    >()

    editableRows.forEach((row, index) => {
      const sectionKey = `${row.workCategory}::${row.subType}`
      if (!groups.has(sectionKey)) {
        const opt = SECTION_OPTIONS.find((o) => o.key === sectionKey)
        groups.set(sectionKey, {
          sectionKey,
          label: opt?.label || row.subTypeLabel,
          workCategory: row.workCategory,
          subType: row.subType,
          items: [],
        })
      }
      groups.get(sectionKey)!.items.push({ row, index })
    })

    return Array.from(groups.values())
  }, [editableRows])

  if (!isOpen) return null

  const handleFileParse = async (file: File, hint: RequisitionImportFileType) => {
    setSelectedFile(file)
    setParseError(null)
    setParsedMeta(null)
    setEditableRows([])
    setIsParsing(true)

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('fileTypeHint', hint)

      const res = await fetch('/api/boq/import-requisition-parse', {
        method: 'POST',
        body: formData,
      })
      const json = await res.json()

      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to parse requisition file.')
      }

      const data = json.data as ParsedRequisitionResult
      setParsedMeta({
        projectName: data.projectName,
        address: data.address,
        date: data.date,
        detectedFileType: data.detectedFileType,
        stats: data.stats,
      })
      setEditableRows(data.rows)
      toast.success(`Parsed ${data.rows.length} requisition items from ${file.name}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse file.'
      setParseError(msg)
      toast.error(msg)
    } finally {
      setIsParsing(false)
    }
  }

  const updateRowSection = (rowIndex: number, sectionKey: string) => {
    const opt = SECTION_OPTIONS.find((o) => o.key === sectionKey)
    if (!opt) return

    setEditableRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIndex) return r
        const attrs = { ...(r.item.variantAttributes || {}) }
        delete attrs.wpSubType
        delete attrs.cabinetSubType
        delete attrs.accessoriesSubType
        delete attrs.applianceSubType
        delete attrs.ceilingSubType

        if (opt.workCategory === 'WALL_PANELING') attrs.wpSubType = opt.subType
        else if (opt.workCategory === 'CABINETS_CLOSETS') attrs.cabinetSubType = opt.subType
        else if (opt.workCategory === 'ACCESSORIES') attrs.accessoriesSubType = opt.subType
        else if (opt.workCategory === 'APPLIANCES') attrs.applianceSubType = opt.subType
        else if (opt.workCategory === 'CEILING' || opt.workCategory === 'ELECTRICAL_WORK') {
          attrs.ceilingSubType = opt.subType
        }

        if (opt.subType === 'LOUVERS_PROFILES' && !attrs.material) {
          attrs.material = r.productGroup || r.item.materialName || 'Decorative Panel'
          attrs.codeVariant = attrs.codeVariant ?? r.description
        }

        return {
          ...r,
          workCategory: opt.workCategory,
          subType: opt.subType,
          subTypeLabel: opt.label,
          item: {
            ...r.item,
            workCategory: opt.workCategory,
            variantAttributes: attrs,
          },
        }
      }),
    )
  }

  const updateRowAttr = (rowIndex: number, attrKey: string, val: string) => {
    setEditableRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIndex) return r
        const attrs = { ...(r.item.variantAttributes || {}), [attrKey]: val }
        let materialName = r.item.materialName
        if (attrKey === 'baseMaterial') materialName = val
        if (attrKey === 'material') materialName = val
        if (attrKey === 'fastenerType' || attrKey === 'nailType' || attrKey === 'adhesiveType') {
          materialName = val
        }
        return {
          ...r,
          item: {
            ...r.item,
            materialName,
            variantAttributes: attrs,
          },
        }
      }),
    )
  }

  const updateRowField = (
    rowIndex: number,
    field: 'materialName' | 'specifications' | 'unit' | 'qty' | 'remarks',
    val: string,
  ) => {
    setEditableRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIndex) return r
        if (field === 'qty') {
          const num = parseFloat(val) || 0
          return {
            ...r,
            qty: num,
            item: { ...r.item, netQuantity: num, finalQuantity: num },
          }
        }
        if (field === 'unit') {
          return { ...r, unit: val, item: { ...r.item, unit: val } }
        }
        if (field === 'remarks') {
          return { ...r, remark: val, item: { ...r.item, remarks: val } }
        }
        return { ...r, item: { ...r.item, [field]: val } }
      }),
    )
  }

  const removeRow = (rowIndex: number) => {
    setEditableRows((prev) => prev.filter((_, i) => i !== rowIndex))
  }

  const handleConfirm = async () => {
    if (!parsedMeta || editableRows.length === 0) return
    setIsImporting(true)
    try {
      const sectionCounts: Record<string, number> = {}
      for (const r of editableRows) {
        sectionCounts[r.subTypeLabel] = (sectionCounts[r.subTypeLabel] || 0) + 1
      }
      await onImportConfirm(
        {
          ...parsedMeta,
          rows: editableRows,
          stats: {
            totalRows: editableRows.length,
            sectionCounts,
          },
        },
        { mode: importMode, autoSave },
      )
      onClose()
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-6xl rounded-2xl border border-border/80 bg-card shadow-2xl flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4 bg-[#1f363d] text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/10">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                Import Requisition File
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#a57c00] text-white font-semibold">
                  PDF · Excel · Word
                </span>
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                Review &amp; adjust detected sections and segmented columns before saving to Total Requisition.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1: File Type Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              1. Requisition File Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {FILE_TYPE_OPTIONS.map((opt) => {
                const active = fileTypeHint === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setFileTypeHint(opt.value)
                      if (selectedFile) {
                        void handleFileParse(selectedFile, opt.value)
                      }
                    }}
                    className={`text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                      active
                        ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                        : 'border-border/80 bg-background hover:bg-muted/40'
                    }`}
                  >
                    <div className="text-xs font-bold text-foreground flex items-center justify-between gap-1">
                      <span className="truncate">{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{opt.hint}</p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Step 2: File Upload Dropzone */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              2. Upload File (.pdf, .xlsx, .xls, .csv, .docx)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv,.docx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFileParse(f, fileTypeHint)
              }}
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed border-border/80 hover:border-primary/60 bg-muted/20 hover:bg-primary/5 transition-colors p-4 text-center cursor-pointer"
            >
              {isParsing ? (
                <div className="flex items-center justify-center gap-2 text-primary py-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <p className="text-xs font-semibold">Reading &amp; segmenting requisition columns...</p>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <FileText className="w-5 h-5 text-rose-500" />
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-bold text-foreground">
                      {selectedFile ? `Selected: ${selectedFile.name}` : 'Click to choose a PDF, Excel, or Word requisition file'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Automatically splits Boards (Thickness / Front / Back / Type), Decorative (Thickness / Accent / Code), Hardware, &amp; Gum
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {parseError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Step 3: Segmented & Editable Section-by-Section Preview */}
          {parsedMeta && editableRows.length > 0 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Detected <strong>{editableRows.length} items</strong> across{' '}
                    <strong>{groupedSections.length} sections</strong>
                    {parsedMeta.projectName ? ` • Project: ${parsedMeta.projectName}` : ''}
                    {parsedMeta.date ? ` • Date: ${parsedMeta.date}` : ''}
                  </span>
                </div>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                  You can change any row&apos;s section or edit segmented fields below before importing.
                </span>
              </div>

              {groupedSections.map((group) => {
                const isBoard = group.subType === 'CORE_BOARDS' || group.subType === 'HPL_PASTING'
                const isDecorative = group.subType === 'LOUVERS_PROFILES'
                const isHardware = group.subType === 'SCREWS_FASTENERS' || group.subType === 'NAILS_PINS'

                return (
                  <div key={group.sectionKey} className="rounded-xl border border-border/80 overflow-hidden shadow-2xs">
                    <div className="bg-[#1f363d] text-white px-4 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider">{group.label}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 font-semibold">
                          {group.items.length} {group.items.length === 1 ? 'row' : 'rows'}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/70">
                          <tr>
                            <th className="py-2 px-2 w-8 text-center">#</th>
                            <th className="py-2 px-2 w-44">Section</th>
                            {isBoard ? (
                              <>
                                <th className="py-2 px-2 w-20">Thickness</th>
                                <th className="py-2 px-2 w-40">Base Material</th>
                                <th className="py-2 px-2 min-w-[170px]">Front Laminate &amp; Type</th>
                                <th className="py-2 px-2 min-w-[170px]">Back Laminate &amp; Type</th>
                              </>
                            ) : isDecorative ? (
                              <>
                                <th className="py-2 px-2 w-36">Panel / Material</th>
                                <th className="py-2 px-2 w-20">Thickness</th>
                                <th className="py-2 px-2 w-36">Accent / Finish</th>
                                <th className="py-2 px-2 min-w-[130px]">Code / Variant</th>
                              </>
                            ) : isHardware ? (
                              <>
                                <th className="py-2 px-2 min-w-[180px]">Item / Fastener</th>
                                <th className="py-2 px-2 w-28">Length / Spec</th>
                              </>
                            ) : (
                              <>
                                <th className="py-2 px-2 min-w-[180px]">Material Name</th>
                                <th className="py-2 px-2 min-w-[140px]">Specification</th>
                              </>
                            )}
                            <th className="py-2 px-2 w-20 text-center">Qty</th>
                            <th className="py-2 px-2 w-20 text-center">Unit</th>
                            <th className="py-2 px-2 w-10 text-center"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60 bg-card">
                          {group.items.map(({ row, index }, localIdx) => {
                            const attrs = (row.item.variantAttributes || {}) as Record<string, unknown>
                            const isCabinet = row.workCategory === 'CABINETS_CLOSETS'
                            const frontKey = isCabinet ? 'frontLaminateCode' : 'laminateTopSurface'
                            const backKey = isCabinet ? 'backLaminateCode' : 'surfaceCodeFinish'
                            const frontTypeKey = isCabinet ? 'frontLaminateType' : 'boardLaminateType'
                            const backTypeKey = isCabinet ? 'backLaminateType' : 'boardBackLaminateType'

                            return (
                              <tr key={index} className="hover:bg-muted/20">
                                <td className="py-1.5 px-2 text-center font-mono text-muted-foreground">
                                  {String(localIdx + 1).padStart(2, '0')}
                                </td>
                                <td className="py-1.5 px-2">
                                  <select
                                    value={`${row.workCategory}::${row.subType}`}
                                    onChange={(e) => updateRowSection(index, e.target.value)}
                                    className="w-full rounded border border-border bg-background px-1.5 py-1 text-[11px] font-medium"
                                  >
                                    {SECTION_OPTIONS.map((opt) => (
                                      <option key={opt.key} value={opt.key}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </td>

                                {isBoard ? (
                                  <>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.coreThickness || '')}
                                        onChange={(e) => updateRowAttr(index, 'coreThickness', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-semibold"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.baseMaterial || row.item.materialName || '')}
                                        onChange={(e) => updateRowAttr(index, 'baseMaterial', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="text"
                                          value={String(attrs[frontKey] || '')}
                                          placeholder="Raw Board"
                                          onChange={(e) => updateRowAttr(index, frontKey, e.target.value)}
                                          className="flex-1 min-w-0 rounded border border-border bg-background px-2 py-1 text-xs font-semibold"
                                        />
                                        <select
                                          value={String(attrs[frontTypeKey] || '')}
                                          onChange={(e) => updateRowAttr(index, frontTypeKey, e.target.value)}
                                          className="w-20 rounded border border-border bg-background px-1 py-1 text-[11px] font-semibold"
                                        >
                                          {LAMINATE_TYPE_OPTIONS.map((t) => (
                                            <option key={t.value} value={t.value}>
                                              {t.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="text"
                                          value={String(attrs[backKey] || '')}
                                          placeholder="Raw Board"
                                          onChange={(e) => updateRowAttr(index, backKey, e.target.value)}
                                          className="flex-1 min-w-0 rounded border border-border bg-background px-2 py-1 text-xs"
                                        />
                                        <select
                                          value={String(attrs[backTypeKey] || '')}
                                          onChange={(e) => updateRowAttr(index, backTypeKey, e.target.value)}
                                          className="w-20 rounded border border-border bg-background px-1 py-1 text-[11px] font-semibold"
                                        >
                                          {LAMINATE_TYPE_OPTIONS.map((t) => (
                                            <option key={t.value} value={t.value}>
                                              {t.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </td>
                                  </>
                                ) : isDecorative ? (
                                  <>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.material || row.item.materialName || '')}
                                        onChange={(e) => updateRowAttr(index, 'material', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-semibold"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.thickness || '')}
                                        placeholder="—"
                                        onChange={(e) => updateRowAttr(index, 'thickness', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.accentFinish || '')}
                                        placeholder="—"
                                        onChange={(e) => updateRowAttr(index, 'accentFinish', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(attrs.codeVariant || '')}
                                        placeholder="—"
                                        onChange={(e) => updateRowAttr(index, 'codeVariant', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                  </>
                                ) : isHardware ? (
                                  <>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={row.item.materialName || ''}
                                        onChange={(e) => {
                                          updateRowField(index, 'materialName', e.target.value)
                                          updateRowAttr(
                                            index,
                                            row.subType === 'NAILS_PINS' ? 'nailType' : 'fastenerType',
                                            e.target.value,
                                          )
                                        }}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-semibold"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={String(
                                          (row.subType === 'NAILS_PINS' ? attrs.lengthSpec : attrs.lengthInches) ||
                                            row.item.specifications ||
                                            '',
                                        )}
                                        onChange={(e) => {
                                          updateRowField(index, 'specifications', e.target.value)
                                          updateRowAttr(
                                            index,
                                            row.subType === 'NAILS_PINS' ? 'lengthSpec' : 'lengthInches',
                                            e.target.value,
                                          )
                                        }}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={row.item.materialName || ''}
                                        onChange={(e) => updateRowField(index, 'materialName', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs font-semibold"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <input
                                        type="text"
                                        value={row.item.specifications || ''}
                                        onChange={(e) => updateRowField(index, 'specifications', e.target.value)}
                                        className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                                      />
                                    </td>
                                  </>
                                )}

                                <td className="py-1.5 px-2">
                                  <input
                                    type="number"
                                    value={row.qty}
                                    onChange={(e) => updateRowField(index, 'qty', e.target.value)}
                                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs text-center font-bold text-primary"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    value={row.unit}
                                    onChange={(e) => updateRowField(index, 'unit', e.target.value)}
                                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs text-center"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeRow(index)}
                                    title="Remove row"
                                    className="p-1 rounded text-muted-foreground hover:text-red-600 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 px-5 py-3.5 bg-muted/20">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-muted-foreground">Import mode:</span>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'append' | 'replace')}
                className="rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold"
              >
                <option value="append">Append to Total Requisition</option>
                <option value="replace">Replace Total Requisition</option>
              </select>
            </div>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-muted-foreground hover:text-foreground">
              <input
                type="checkbox"
                checked={autoSave}
                onChange={(e) => setAutoSave(e.target.checked)}
                className="rounded border-border"
              />
              Auto-save Draft after import
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsedMeta || editableRows.length === 0 || isImporting}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f363d] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#16272c] disabled:opacity-50 cursor-pointer"
            >
              {isImporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Import {editableRows.length > 0 ? `${editableRows.length} Items ` : ''}to Total Requisition
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
