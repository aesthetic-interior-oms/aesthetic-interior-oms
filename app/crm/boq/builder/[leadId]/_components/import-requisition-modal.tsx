'use client'

import { useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { toast } from '@/components/ui/sonner'
import type {
  ParsedRequisitionResult,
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
  const [parsedResult, setParsedResult] = useState<ParsedRequisitionResult | null>(null)
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append')
  const [autoSave, setAutoSave] = useState(true)
  const [isImporting, setIsImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  if (!isOpen) return null

  const handleFileParse = async (file: File, hint: RequisitionImportFileType) => {
    setSelectedFile(file)
    setParseError(null)
    setParsedResult(null)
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

      setParsedResult(json.data as ParsedRequisitionResult)
      toast.success(`Parsed ${json.data.stats.totalRows} requisition items from ${file.name}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse file.'
      setParseError(msg)
      toast.error(msg)
    } finally {
      setIsParsing(false)
    }
  }

  const handleConfirm = async () => {
    if (!parsedResult || parsedResult.rows.length === 0) return
    setIsImporting(true)
    try {
      await onImportConfirm(parsedResult, { mode: importMode, autoSave })
      onClose()
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-4xl rounded-2xl border border-border/80 bg-card shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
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
                Upload a Wall Paneling, Cabinet, Ceiling, or Purchase Requisition file to auto-fill &amp; save Total Requisition.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Step 1: File Type Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              1. Requisition File Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    <div className="text-xs font-bold text-foreground flex items-center justify-between">
                      <span>{opt.label}</span>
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
              className="rounded-xl border-2 border-dashed border-border/80 hover:border-primary/60 bg-muted/20 hover:bg-primary/5 transition-colors p-6 text-center cursor-pointer"
            >
              {isParsing ? (
                <div className="flex flex-col items-center gap-2 text-primary">
                  <Loader2 className="w-7 h-7 animate-spin" />
                  <p className="text-xs font-semibold">Reading &amp; classifying requisition rows...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <FileText className="w-6 h-6 text-rose-500" />
                    <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
                  </div>
                  <p className="text-xs font-bold text-foreground">
                    {selectedFile ? `Selected: ${selectedFile.name}` : 'Click to choose a PDF, Excel, or Word requisition file'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Supports tables with Sr.no, Product Details, Description, Qty / Unit, and Remarks
                  </p>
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

          {/* Step 3: Parsed Preview */}
          {parsedResult && (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Detected <strong>{parsedResult.stats.totalRows} items</strong>
                    {parsedResult.projectName ? ` • Project: ${parsedResult.projectName}` : ''}
                    {parsedResult.date ? ` • Date: ${parsedResult.date}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(parsedResult.stats.sectionCounts).map(([label, count]) => (
                    <span
                      key={label}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                    >
                      {label}: {count}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/80 overflow-hidden">
                <div className="overflow-x-auto max-h-[260px]">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#1f363d] text-white text-[10px] uppercase sticky top-0">
                      <tr>
                        <th className="py-2 px-3 w-10 text-center">#</th>
                        <th className="py-2 px-3">Detected Section</th>
                        <th className="py-2 px-3">Material / Description</th>
                        <th className="py-2 px-3 text-center w-24">Qty &amp; Unit</th>
                        <th className="py-2 px-3">Remark</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 bg-card">
                      {parsedResult.rows.map((r, i) => (
                        <tr key={i} className="hover:bg-muted/30">
                          <td className="py-2 px-3 text-center font-mono text-muted-foreground">
                            {String(i + 1).padStart(2, '0')}
                          </td>
                          <td className="py-2 px-3">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-foreground">
                              {r.subTypeLabel}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-medium text-foreground">
                            {r.description}
                          </td>
                          <td className="py-2 px-3 text-center font-bold text-primary whitespace-nowrap">
                            {r.qty} {r.unit}
                          </td>
                          <td className="py-2 px-3 text-muted-foreground">
                            {r.remark || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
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
              className="px-4 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsedResult || parsedResult.rows.length === 0 || isImporting}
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
                  Import to Total Requisition
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
