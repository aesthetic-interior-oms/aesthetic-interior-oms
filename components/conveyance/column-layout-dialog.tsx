'use client'

import React, { useState } from 'react'
import { BookmarkPlus, Check, Columns3, Loader2, RotateCcw, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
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
import { Input } from '@/components/ui/input'
import {
  CONVEYANCE_COLUMNS,
  type ConveyanceColumnKey,
  type ConveyanceColumnLayoutConfig,
  type SavedColumnLayout,
} from '@/lib/conveyance-columns'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  visibleColumns: ConveyanceColumnKey[]
  onChangeVisibleColumns: (next: ConveyanceColumnKey[]) => void
  softwareDefaultColumns: ConveyanceColumnKey[]
  layoutConfig: ConveyanceColumnLayoutConfig
  onSaveLayoutConfig: (next: ConveyanceColumnLayoutConfig) => Promise<boolean>
}

const makeId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `lay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

export function ColumnLayoutDialog({
  open,
  onOpenChange,
  visibleColumns,
  onChangeVisibleColumns,
  softwareDefaultColumns,
  layoutConfig,
  onSaveLayoutConfig,
}: Props) {
  const [newLayoutName, setNewLayoutName] = useState('')
  const [setAsDefaultOnSave, setSetAsDefaultOnSave] = useState(true)
  const [saving, setSaving] = useState(false)

  const visibleSet = new Set(visibleColumns)

  const toggleColumn = (key: ConveyanceColumnKey) => {
    if (visibleSet.has(key)) {
      if (visibleColumns.length <= 1) {
        toast.error('At least one column must remain visible.')
        return
      }
      onChangeVisibleColumns(visibleColumns.filter((c) => c !== key))
    } else {
      const nextSet = new Set([...visibleColumns, key])
      onChangeVisibleColumns(
        CONVEYANCE_COLUMNS.map((c) => c.key).filter((k) => nextSet.has(k)),
      )
    }
  }

  const handleSelectAll = () => {
    onChangeVisibleColumns(CONVEYANCE_COLUMNS.map((c) => c.key))
  }

  const handleResetSoftwareDefault = async () => {
    onChangeVisibleColumns(softwareDefaultColumns)
    if (layoutConfig.defaultLayoutId !== null || layoutConfig.defaultColumns !== null) {
      setSaving(true)
      try {
        const ok = await onSaveLayoutConfig({
          ...layoutConfig,
          defaultLayoutId: null,
          defaultColumns: null,
        })
        if (ok) toast.success('Reset to software default columns.')
      } finally {
        setSaving(false)
      }
    } else {
      toast.success('Reset to software default columns.')
    }
  }

  const handleSaveCurrentAsDefault = async () => {
    setSaving(true)
    try {
      const ok = await onSaveLayoutConfig({
        ...layoutConfig,
        defaultLayoutId: null,
        defaultColumns: [...visibleColumns],
      })
      if (ok) toast.success('Saved current columns as your default layout.')
    } finally {
      setSaving(false)
    }
  }

  const handleCreateLayout = async () => {
    const name = newLayoutName.trim()
    if (!name) {
      toast.error('Please enter a layout name.')
      return
    }
    const id = makeId()
    const newLayout: SavedColumnLayout = {
      id,
      name,
      columns: [...visibleColumns],
    }
    const nextConfig: ConveyanceColumnLayoutConfig = {
      savedLayouts: [...layoutConfig.savedLayouts, newLayout],
      defaultLayoutId: setAsDefaultOnSave ? id : layoutConfig.defaultLayoutId,
      defaultColumns: setAsDefaultOnSave ? [...visibleColumns] : layoutConfig.defaultColumns,
    }
    setSaving(true)
    try {
      const ok = await onSaveLayoutConfig(nextConfig)
      if (ok) {
        toast.success(
          setAsDefaultOnSave
            ? `Saved layout "${name}" and set as your default.`
            : `Saved layout "${name}".`,
        )
        setNewLayoutName('')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleApplyLayout = (layout: SavedColumnLayout) => {
    onChangeVisibleColumns(layout.columns)
    toast.success(`Applied layout "${layout.name}".`)
  }

  const handleSetLayoutAsDefault = async (layout: SavedColumnLayout) => {
    onChangeVisibleColumns(layout.columns)
    setSaving(true)
    try {
      const ok = await onSaveLayoutConfig({
        ...layoutConfig,
        defaultLayoutId: layout.id,
        defaultColumns: [...layout.columns],
      })
      if (ok) toast.success(`"${layout.name}" is now your default layout.`)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteLayout = async (layout: SavedColumnLayout) => {
    const isDefault = layoutConfig.defaultLayoutId === layout.id
    setSaving(true)
    try {
      const ok = await onSaveLayoutConfig({
        savedLayouts: layoutConfig.savedLayouts.filter((l) => l.id !== layout.id),
        defaultLayoutId: isDefault ? null : layoutConfig.defaultLayoutId,
        defaultColumns: isDefault ? null : layoutConfig.defaultColumns,
      })
      if (ok) toast.success(`Deleted layout "${layout.name}".`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Columns3 className="h-5 w-5 text-primary" />
            <span>Table Columns &amp; Saved Layouts</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Choose which columns are visible in the table, or create and save your own default column layouts.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {/* Column Checkboxes */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-foreground">
                Visible Columns ({visibleColumns.length}/{CONVEYANCE_COLUMNS.length})
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={handleSelectAll}
                  disabled={saving}
                >
                  Show All
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => void handleResetSoftwareDefault()}
                  disabled={saving}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Software Default</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CONVEYANCE_COLUMNS.map((col) => {
                const checked = visibleSet.has(col.key)
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-2 cursor-pointer transition-colors ${
                      checked
                        ? 'border-primary/40 bg-primary/5 text-foreground font-medium'
                        : 'bg-background text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                      disabled={saving}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-primary cursor-pointer"
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                )
              })}
            </div>

            <div className="flex justify-end pt-1 border-t">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => void handleSaveCurrentAsDefault()}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Star className="h-3 w-3 text-amber-500" />
                )}
                <span>Save Current Columns as My Default</span>
              </Button>
            </div>
          </div>

          {/* Create & Save Named Layout */}
          <div className="rounded-lg border p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <BookmarkPlus className="h-4 w-4 text-primary" />
              <span>Create &amp; Save New Layout</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={newLayoutName}
                onChange={(e) => setNewLayoutName(e.target.value)}
                placeholder="Layout name (e.g., Accounts Audit View)"
                maxLength={60}
                className="h-8 text-xs flex-1"
                disabled={saving}
              />
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 text-xs shrink-0"
                onClick={() => void handleCreateLayout()}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
                <span>Save Layout</span>
              </Button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={setAsDefaultOnSave}
                onChange={(e) => setSetAsDefaultOnSave(e.target.checked)}
                disabled={saving}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-primary cursor-pointer"
              />
              <span>Set this saved layout as my default</span>
            </label>
          </div>

          {/* Saved Layouts List */}
          <div className="rounded-lg border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">My Saved Layouts</span>
              <Badge variant="outline" className="text-[10px] font-mono">
                {layoutConfig.savedLayouts.length} saved
              </Badge>
            </div>

            {layoutConfig.savedLayouts.length === 0 ? (
              <p className="text-[11px] text-muted-foreground italic">
                No custom layouts saved yet. Toggle your columns above and save a layout to reuse it anytime.
              </p>
            ) : (
              <div className="space-y-1.5">
                {layoutConfig.savedLayouts.map((layout) => {
                  const isDefault = layoutConfig.defaultLayoutId === layout.id
                  return (
                    <div
                      key={layout.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-foreground truncate">
                            {layout.name}
                          </span>
                          {isDefault && (
                            <Badge variant="secondary" className="text-[10px] gap-0.5 py-0">
                              <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                              Default
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {layout.columns.length} columns
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[11px] gap-1"
                          onClick={() => handleApplyLayout(layout)}
                          disabled={saving}
                        >
                          <Check className="h-3 w-3" />
                          <span>Apply</span>
                        </Button>
                        {!isDefault && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] gap-1"
                            onClick={() => void handleSetLayoutAsDefault(layout)}
                            disabled={saving}
                            title="Set as my default layout"
                          >
                            <Star className="h-3 w-3" />
                            <span>Set Default</span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                          onClick={() => void handleDeleteLayout(layout)}
                          disabled={saving}
                          title="Delete layout"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
