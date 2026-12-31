'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'
import { Edit2, Loader2, Plus, Search, Trash2, Wrench } from 'lucide-react'

export type DefaultMaterialScope = 'WALL_PANELING' | 'CABINETS' | 'HARDWARE'

export interface BoqDefaultMaterialItem {
  id: string
  scope: DefaultMaterialScope | string
  subType: string
  name: string
  category: string
  spec: string
  defaultUnit: string
  description: string
  serialNo: number
  isActive: boolean
}

const SCOPE_CONFIG: Record<
  DefaultMaterialScope,
  {
    label: string
    description: string
    subTypes: { key: string; label: string; description: string }[]
  }
> = {
  WALL_PANELING: {
    label: 'Wall Paneling',
    description: 'Default materials for Wall Paneling sub-sections (Boards & Finishes are managed in Shared Boards & Finishes).',
    subTypes: [
      { key: 'DECORATIVE_PANEL', label: 'Decorative Panels', description: 'Charcoal, PU Stone, WPC Louvers, T-Bit profiles, UV sheets' },
      { key: 'SCREW_FASTENER', label: 'Hardware (Screws & Fasteners)', description: 'Star screws, gypsum screws, masking tape, poly' },
      { key: 'NAIL_PIN', label: 'Nails & Pins', description: 'Tarkata, steel nails, brad pins, royal bolts' },
      { key: 'ADHESIVE', label: 'Adhesives & Glues', description: 'Solution gum, Aika, Lichu gum, super glue' },
    ],
  },
  CABINETS: {
    label: 'Cabinets & Closets',
    description: 'Default hardware and deliverables for Cabinets (Carcass & Shutter boards/HPL/Prelam are in Shared Boards & Finishes).',
    subTypes: [
      { key: 'CABINET_HARDWARE', label: 'Hardware & Hinges', description: 'Soft-close hinges, telescopic channels, handles, PVC edge banding' },
      { key: 'CABINET_DELIVERABLE', label: 'Deliverables & Services', description: 'Factory fabrication, edge banding, site installation' },
    ],
  },
  HARDWARE: {
    label: 'Hardware',
    description: 'General hardware items & fittings used across projects.',
    subTypes: [
      { key: 'GENERAL_HARDWARE', label: 'General Hardware', description: 'Door closers, shelf pins, brackets, locks & general fittings' },
    ],
  },
}

export function BoqDefaultMaterialsSettings({
  scope,
}: {
  scope: DefaultMaterialScope
}) {
  const config = SCOPE_CONFIG[scope]
  const [activeSubType, setActiveSubType] = useState<string>(config.subTypes[0].key)
  const [items, setItems] = useState<BoqDefaultMaterialItem[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<BoqDefaultMaterialItem | null>(null)
  const [deletingItem, setDeletingItem] = useState<BoqDefaultMaterialItem | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    name: '',
    category: '',
    spec: '',
    defaultUnit: 'Pcs',
    description: '',
  })

  useEffect(() => {
    setActiveSubType(config.subTypes[0].key)
  }, [scope, config.subTypes])

  const loadItems = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/boq/default-materials?scope=${scope}`)
      const data = await res.json()
      if (data.success && Array.isArray(data.items)) {
        setItems(data.items)
      } else {
        toast.error(data.error || 'Failed to load default materials')
      }
    } catch {
      toast.error('Failed to load default materials')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadItems()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope])

  const subTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const st of config.subTypes) counts[st.key] = 0
    for (const item of items) {
      if (item.scope === scope) {
        counts[item.subType] = (counts[item.subType] || 0) + 1
      }
    }
    return counts
  }, [items, scope, config.subTypes])

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return items.filter(
      (i) =>
        i.scope === scope &&
        i.subType === activeSubType &&
        (!q ||
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.spec.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)),
    )
  }, [items, scope, activeSubType, searchQuery])

  const openAdd = () => {
    setEditingItem(null)
    setFormData({
      name: '',
      category: '',
      spec: '',
      defaultUnit: 'Pcs',
      description: '',
    })
    setIsFormOpen(true)
  }

  const openEdit = (item: BoqDefaultMaterialItem) => {
    setEditingItem(item)
    setFormData({
      name: item.name,
      category: item.category || '',
      spec: item.spec || '',
      defaultUnit: item.defaultUnit || 'Pcs',
      description: item.description || '',
    })
    setIsFormOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim()) {
      toast.error('Material name is required')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/boq/default-materials', {
        method: editingItem ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingItem
            ? { id: editingItem.id, ...formData }
            : { scope, subType: activeSubType, ...formData },
        ),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save item')
      }
      toast.success(editingItem ? 'Default material updated' : 'Default material added')
      setIsFormOpen(false)
      await loadItems()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deletingItem) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/boq/default-materials?id=${deletingItem.id}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete')
      }
      toast.success('Default material deleted')
      setDeletingItem(null)
      await loadItems()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete')
    } finally {
      setSubmitting(false)
    }
  }

  const activeSubTypeMeta = config.subTypes.find((s) => s.key === activeSubType) || config.subTypes[0]

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Wrench className="h-4 w-4 text-primary" />
                {config.label} Default Lists
              </CardTitle>
              <CardDescription className="text-xs mt-1">{config.description}</CardDescription>
            </div>
            <Button onClick={openAdd} size="sm" className="gap-1.5 shrink-0">
              <Plus className="h-4 w-4" />
              Add {activeSubTypeMeta.label.replace(/\s*\(.*?\)/g, '')}
            </Button>
          </div>

          {/* Sub-type tabs */}
          <div className="flex flex-wrap gap-2 pt-3">
            {config.subTypes.map((st) => {
              const active = activeSubType === st.key
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setActiveSubType(st.key)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1f363d] text-white border-[#1f363d]'
                      : 'bg-background text-muted-foreground border-border hover:bg-muted'
                  }`}
                >
                  <span>{st.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-muted text-foreground'
                    }`}
                  >
                    {subTypeCounts[st.key] ?? 0}
                  </span>
                </button>
              )
            })}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{activeSubTypeMeta.description}</p>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search items..."
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center text-muted-foreground gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading default list...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
              No items in this list yet. Click &quot;Add&quot; above to create one.
            </div>
          ) : (
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground border-b">
                  <tr>
                    <th className="py-2.5 px-3 w-12 text-center">#</th>
                    <th className="py-2.5 px-3">Material Name</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Default Spec / Sizes</th>
                    <th className="py-2.5 px-3 text-center">Unit</th>
                    <th className="py-2.5 px-3 text-right w-28">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 bg-card">
                  {filteredItems.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-foreground">{item.name}</div>
                        {item.description && (
                          <div className="text-[11px] text-muted-foreground">{item.description}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {item.category ? (
                          <Badge variant="secondary" className="text-[10px]">
                            {item.category}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground">{item.spec || '—'}</td>
                      <td className="py-2.5 px-3 text-center font-semibold">{item.defaultUnit || 'Pcs'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => openEdit(item)}
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                            onClick={() => setDeletingItem(item)}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Default Material' : 'Add Default Material'}</DialogTitle>
            <DialogDescription>
              {config.label} → {activeSubTypeMeta.label}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="text-xs font-semibold">Material Name *</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. WPC Louver, Star Screw, Solution Gum"
                className="mt-1"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold">Category</label>
                <Input
                  value={formData.category}
                  onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
                  placeholder="e.g. Panel, Screw, Gum"
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Default Unit</label>
                <Input
                  value={formData.defaultUnit}
                  onChange={(e) => setFormData((p) => ({ ...p, defaultUnit: e.target.value }))}
                  placeholder="Pcs, Kg, Pack, RFT"
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold">Default Sizes / Spec</label>
              <Input
                value={formData.spec}
                onChange={(e) => setFormData((p) => ({ ...p, spec: e.target.value }))}
                placeholder='e.g. 1.5", 2", 8mm'
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold">Description / Notes</label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                placeholder="Optional short description"
                className="mt-1"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {editingItem ? 'Save Changes' : 'Add Material'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deletingItem)} onOpenChange={(open) => !open && setDeletingItem(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Default Material?</DialogTitle>
            <DialogDescription>
              Remove <strong>{deletingItem?.name}</strong> from {activeSubTypeMeta.label}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingItem(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={submitting}>
              {submitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
