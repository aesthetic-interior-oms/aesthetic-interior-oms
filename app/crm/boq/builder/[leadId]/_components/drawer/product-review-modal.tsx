'use client'

import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Search,
  X,
} from 'lucide-react'
import type { RequisitionItemInput } from '@/lib/boq-service'
import type { QuotationSection } from '@/lib/quotation-types'
import type { CardSection, ProductSlide } from '../types/boq-builder-types'

function getShortSectionName(sec: CardSection): string {
  if (sec.wallPanelingSubType) {
    switch (sec.wallPanelingSubType) {
      case 'CORE_BOARDS': return 'Boards'
      case 'LOUVERS_PROFILES': return 'Decorative'
      case 'SCREWS_FASTENERS': return 'Screws'
      case 'NAILS_PINS': return 'Nails/Pins'
      case 'ADHESIVES': return 'Adhesives'
    }
  }
  if (sec.cabinetSubType) {
    switch (sec.cabinetSubType) {
      case 'BOARD_SPEC':
      case 'CORE_BOARD_SPEC':
        return 'Carcass'
      case 'HPL_PASTING':
        return 'Shutter'
      default:
        return 'Cabinet'
    }
  }
  if (sec.ceilingSubType === 'CEILING_LIGHTING') return 'Lighting'
  if (sec.ceilingSubType === 'ELECTRICAL_DEVICES') return 'Electrical'
  if (sec.category === 'ACCESSORIES') return 'Accessories'
  if (sec.category === 'APPLIANCES') return 'Appliances'
  return sec.category.replace(/_/g, ' ')
}

export function ProductReviewModal({
  isOpen,
  onClose,
  productSlides,
  sections,
  getSectionsForCard,
  getRowsForSection,
  onJumpToSlide,
}: {
  isOpen: boolean
  onClose: () => void
  productSlides: ProductSlide[]
  sections: QuotationSection[]
  getSectionsForCard: (cardKey: string) => CardSection[]
  getRowsForSection: (cardKey: string, sectionId: string) => RequisitionItemInput[]
  onJumpToSlide: (slideIndex: number) => void
}) {
  const [filter, setFilter] = useState<'ALL' | 'MISSING' | 'ENTERED'>('ALL')
  const [search, setSearch] = useState('')

  const productEntries = useMemo(() => {
    const entries: Array<{
      slideIndex: number
      slide: ProductSlide
      rowCount: number
      sectionBadges: { label: string; count: number }[]
      isDisabled: boolean
    }> = []

    productSlides.forEach((slide, slideIndex) => {
      if (slide.type !== 'LINE_ITEM') return
      const cardSections = getSectionsForCard(slide.id)
      let rowCount = 0
      const sectionBadges: { label: string; count: number }[] = []

      for (const sec of cardSections) {
        const validRows = getRowsForSection(slide.id, sec.id).filter(
          (r) =>
            (r.materialName || '').trim() !== '' ||
            (r.specifications || '').trim() !== '' ||
            Number(r.finalQuantity) > 0,
        )
        if (validRows.length > 0) {
          rowCount += validRows.length
          sectionBadges.push({ label: getShortSectionName(sec), count: validRows.length })
        }
      }

      entries.push({
        slideIndex,
        slide,
        rowCount,
        sectionBadges,
        isDisabled: slide.quotationStatus === 'DISABLED',
      })
    })

    return entries
  }, [productSlides, getSectionsForCard, getRowsForSection])

  const stats = useMemo(() => {
    const active = productEntries.filter((e) => !e.isDisabled)
    const entered = active.filter((e) => e.rowCount > 0).length
    const missing = active.filter((e) => e.rowCount === 0).length
    return { total: active.length, entered, missing }
  }, [productEntries])

  const filteredEntries = useMemo(() => {
    const q = search.toLowerCase().trim()
    return productEntries.filter((e) => {
      if (filter === 'MISSING' && (e.rowCount > 0 || e.isDisabled)) return false
      if (filter === 'ENTERED' && e.rowCount === 0) return false
      if (!q) return true
      return (
        e.slide.title.toLowerCase().includes(q) ||
        (e.slide.sectionName || '').toLowerCase().includes(q) ||
        (e.slide.areaName || '').toLowerCase().includes(q)
      )
    })
  }, [productEntries, filter, search])

  const groupedByFloor = useMemo(() => {
    const floorOrder = new Map<string, number>()
    sections.forEach((s, idx) => floorOrder.set(s.id, idx))

    const map = new Map<string, { floorName: string; order: number; items: typeof filteredEntries }>()
    for (const entry of filteredEntries) {
      const floorName = entry.slide.sectionName || 'General Floor'
      const floorId = entry.slide.floorId || floorName
      if (!map.has(floorId)) {
        map.set(floorId, {
          floorName,
          order: floorOrder.get(floorId) ?? 999,
          items: [],
        })
      }
      map.get(floorId)!.items.push(entry)
    }

    return Array.from(map.values()).sort((a, b) => a.order - b.order)
  }, [filteredEntries, sections])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-5xl rounded-2xl border border-border/80 bg-card shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4 bg-[#1f363d] text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/10">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                Quick Product Entry Review
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/15 font-semibold">
                  {stats.entered}/{stats.total} Entered
                </span>
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                Instantly check which quotation products have materials entered and which ones are still missing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3 bg-muted/30">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                filter === 'ALL' ? 'bg-[#1f363d] text-white' : 'bg-background text-muted-foreground border border-border hover:bg-muted'
              }`}
            >
              All ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setFilter('MISSING')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                filter === 'MISSING' ? 'bg-rose-600 text-white' : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 hover:bg-rose-500/20'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Missing ({stats.missing})
            </button>
            <button
              type="button"
              onClick={() => setFilter('ENTERED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                filter === 'ENTERED' ? 'bg-emerald-600 text-white' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Entered ({stats.entered})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product, floor, area..."
              className="w-full rounded-xl border border-border bg-background pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {groupedByFloor.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              {filter === 'MISSING'
                ? 'All active quotation products have materials entered!'
                : 'No products match your filter.'}
            </div>
          ) : (
            groupedByFloor.map((floor) => (
              <div key={floor.floorName} className="rounded-xl border border-border/80 overflow-hidden">
                <div className="bg-muted/60 px-4 py-2 border-b border-border/70 flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-foreground">
                    {floor.floorName}
                  </span>
                  <span className="text-[11px] text-muted-foreground font-semibold">
                    {floor.items.filter((i) => i.rowCount > 0).length}/{floor.items.length} entered
                  </span>
                </div>
                <div className="divide-y divide-border/50 bg-card">
                  {floor.items.map((entry) => (
                    <div
                      key={entry.slide.id}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/20"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                            {entry.slide.areaName || 'General Area'}
                          </span>
                          <span className="text-xs font-bold text-foreground truncate">
                            {entry.slide.title}
                          </span>
                          {entry.isDisabled ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-600">
                              Disabled
                            </span>
                          ) : entry.rowCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              {entry.rowCount} {entry.rowCount === 1 ? 'material' : 'materials'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              <AlertTriangle className="w-3 h-3" />
                              Missing
                            </span>
                          )}
                        </div>
                        {entry.sectionBadges.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {entry.sectionBadges.map((b) => (
                              <span
                                key={b.label}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold"
                              >
                                {b.label}: {b.count}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onJumpToSlide(entry.slideIndex)
                          onClose()
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-primary hover:text-primary-foreground text-xs font-bold transition-colors shrink-0 cursor-pointer"
                      >
                        Go to Product
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
