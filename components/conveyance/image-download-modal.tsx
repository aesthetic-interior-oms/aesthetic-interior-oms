'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Download, ExternalLink, Image as ImageIcon, Loader2, User } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export type ImageDownloadItem = {
  id: string
  voucherNo: string | null
  requesterName: string
  clientName: string
  clientLocation: string
  amount: number
  approvedAmount: number | null
  status: string
  createdAt: string
  imageUrl: string
  downloadUrl: string
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: ImageDownloadItem[]
  downloadingZip: boolean
  onDownloadZip: (selectedIds: string[]) => Promise<void>
  formatMoney: (amount: number) => string
}

function getDayKey(isoDate: string): string {
  const d = new Date(isoDate)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getDividerLabel(dayKey: string): string {
  const now = new Date()
  const todayKey = getDayKey(now.toISOString())
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const yesterdayKey = getDayKey(yesterday.toISOString())

  if (dayKey === todayKey) return 'Today'
  if (dayKey === yesterdayKey) return 'Yesterday'

  const [y, m, d] = dayKey.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function ImageDownloadModal({
  open,
  onOpenChange,
  items,
  downloadingZip,
  onDownloadZip,
  formatMoney,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  useEffect(() => {
    if (open) {
      setSelectedIds(items.map((item) => item.id))
    }
  }, [open, items])

  const sortedItems = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [items],
  )

  const grouped = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: ImageDownloadItem[] }> = []
    const map = new Map<string, ImageDownloadItem[]>()
    for (const item of sortedItems) {
      const key = getDayKey(item.createdAt)
      const list = map.get(key)
      if (list) {
        list.push(item)
      } else {
        const next = [item]
        map.set(key, next)
        groups.push({ dayKey: key, label: getDividerLabel(key), items: next })
      }
    }
    return groups
  }, [sortedItems])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const allSelected = items.length > 0 && selectedIds.length === items.length

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(items.map((item) => item.id))
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !downloadingZip && onOpenChange(v)}>
      <DialogContent className="sm:max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <ImageIcon className="h-5 w-5 text-primary" />
            <span>Conveyance Attached Images ({items.length})</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Images are grouped by date (Today, Yesterday, and earlier dates). Download a single image, select specific images, or download all at once.
          </DialogDescription>
        </DialogHeader>

        {/* Selection Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              disabled={downloadingZip || items.length === 0}
              className="h-4 w-4 rounded border-slate-300 accent-primary cursor-pointer"
            />
            <span>
              {allSelected ? 'Deselect All' : 'Select All'} ({selectedIds.length}/{items.length} selected)
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={downloadingZip || selectedIds.length === 0}
              onClick={() => void onDownloadZip(selectedIds)}
            >
              {downloadingZip ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Download Selected ({selectedIds.length})</span>
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs font-semibold"
              disabled={downloadingZip || items.length === 0}
              onClick={() => void onDownloadZip(items.map((i) => i.id))}
            >
              {downloadingZip ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Download All ({items.length})</span>
            </Button>
          </div>
        </div>

        {/* Date-Grouped Image Grid */}
        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {grouped.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No attached images found.
            </div>
          ) : (
            grouped.map((group) => (
              <section key={group.dayKey} className="space-y-2.5">
                <div className="sticky top-0 z-10 flex items-center gap-2.5 bg-background/95 py-1 backdrop-blur">
                  <div className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs font-semibold text-foreground">
                    <CalendarDays className="h-3.5 w-3.5 text-primary" />
                    <span>{group.label}</span>
                  </div>
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {group.items.length} {group.items.length === 1 ? 'image' : 'images'}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => {
                    const checked = selectedSet.has(item.id)
                    const voucherLabel = item.voucherNo
                      ? `№ ${item.voucherNo}`
                      : `№ CHQ-${item.id.slice(-6).toUpperCase()}`
                    const displayAmount = item.approvedAmount ?? item.amount

                    return (
                      <div
                        key={item.id}
                        className={`rounded-lg border overflow-hidden transition-colors flex flex-col ${
                          checked
                            ? 'border-primary bg-primary/5 dark:bg-primary/10'
                            : 'bg-card hover:bg-muted/20'
                        }`}
                      >
                        {/* Top Label + Checkbox */}
                        <div className="flex items-center justify-between gap-2 border-b px-3 py-2 bg-muted/30">
                          <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleOne(item.id)}
                              disabled={downloadingZip}
                              className="h-4 w-4 rounded border-slate-300 accent-primary cursor-pointer shrink-0"
                            />
                            <span className="font-mono text-[11px] font-bold text-foreground truncate">
                              {voucherLabel}
                            </span>
                          </label>
                          <Badge variant="outline" className="text-[10px] py-0 shrink-0">
                            {item.status}
                          </Badge>
                        </div>

                        {/* Image Thumbnail */}
                        <a
                          href={item.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="relative block h-40 w-full bg-slate-100 dark:bg-zinc-900 overflow-hidden group"
                          title="Open full image in new tab"
                        >
                          <img
                            src={item.imageUrl}
                            alt={`${voucherLabel} - ${item.requesterName}`}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-black/65 px-2 py-0.5 text-[10px] text-white">
                            <ExternalLink className="h-2.5 w-2.5" />
                            <span>View</span>
                          </span>
                        </a>

                        {/* Conveyance Details */}
                        <div className="p-3 space-y-1.5 text-xs flex-1 flex flex-col justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-foreground inline-flex items-center gap-1 truncate">
                                <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                <span className="truncate">{item.requesterName}</span>
                              </span>
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                                {formatMoney(displayAmount)}
                              </span>
                            </div>
                            <div className="text-[11px] text-foreground font-medium truncate" title={item.clientName}>
                              {item.clientName}
                            </div>
                            <div className="text-[10px] text-muted-foreground truncate" title={item.clientLocation}>
                              {item.clientLocation}
                            </div>
                          </div>

                          <div className="pt-2 border-t flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {new Date(item.createdAt).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                              })}
                            </span>
                            <a
                              href={item.downloadUrl}
                              download
                              className="inline-flex items-center gap-1 rounded border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                            >
                              <Download className="h-3 w-3" />
                              <span>Download Image</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={downloadingZip}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
