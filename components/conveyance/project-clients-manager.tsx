'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Building2,
  Check,
  Edit2,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  Unlink,
  User,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type {
  ConveyanceProjectClientItem,
  PermanentSiteWorkProjectOption,
} from '@/lib/conveyance-project-clients'

const makeId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `pc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

export function ConveyanceProjectClientsManager() {
  const [items, setItems] = useState<ConveyanceProjectClientItem[]>([])
  const [siteWorkProjects, setSiteWorkProjects] = useState<PermanentSiteWorkProjectOption[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [canManage, setCanManage] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [linkFilter, setLinkFilter] = useState<'ALL' | 'UNLINKED' | 'LINKED'>('ALL')

  // Add new entry form
  const [newProjectName, setNewProjectName] = useState('')
  const [newClientName, setNewClientName] = useState('')
  const [newLinkedLeadId, setNewLinkedLeadId] = useState('')

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editProjectName, setEditProjectName] = useState('')
  const [editClientName, setEditClientName] = useState('')

  // Link-to-Site-Work modal state
  const [linkModalItem, setLinkModalItem] = useState<ConveyanceProjectClientItem | null>(null)
  const [siteWorkSearch, setSiteWorkSearch] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/conveyance/project-clients', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load project & client list')
      }
      setItems(Array.isArray(data.items) ? data.items : [])
      setSiteWorkProjects(Array.isArray(data.siteWorkProjects) ? data.siteWorkProjects : [])
      setCanManage(Boolean(data.canManage))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load project & client list')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const persistItems = async (nextItems: ConveyanceProjectClientItem[], successMessage: string) => {
    setSaving(true)
    try {
      const response = await fetch('/api/conveyance/project-clients', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: nextItems }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not save project & client list')
      }
      setItems(Array.isArray(data.items) ? data.items : nextItems)
      toast.success(successMessage)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save project & client list')
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const projectName = newProjectName.trim()
    const clientName = newClientName.trim()
    if (!projectName) {
      toast.error('Please enter a Project Name.')
      return
    }
    if (!clientName) {
      toast.error('Please enter a Client Name.')
      return
    }

    const duplicate = items.some(
      (i) =>
        i.projectName.toLowerCase() === projectName.toLowerCase() &&
        i.clientName.toLowerCase() === clientName.toLowerCase(),
    )
    if (duplicate) {
      toast.error('This Project Name and Client Name pair is already in the list.')
      return
    }

    const linkedLead = newLinkedLeadId
      ? siteWorkProjects.find((p) => p.id === newLinkedLeadId) ?? null
      : null

    const now = new Date().toISOString()
    const nextItem: ConveyanceProjectClientItem = {
      id: makeId(),
      projectName,
      clientName,
      isActive: true,
      linkedLeadId: linkedLead?.id ?? null,
      linkedLeadName: linkedLead?.name ?? null,
      linkedLeadLocation: linkedLead?.location ?? null,
      linkedAt: linkedLead ? now : null,
      createdAt: now,
      updatedAt: now,
    }

    const ok = await persistItems([nextItem, ...items], 'Added to Project & Client List.')
    if (ok) {
      setNewProjectName('')
      setNewClientName('')
      setNewLinkedLeadId('')
    }
  }

  const startEdit = (item: ConveyanceProjectClientItem) => {
    setEditingId(item.id)
    setEditProjectName(item.projectName)
    setEditClientName(item.clientName)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditProjectName('')
    setEditClientName('')
  }

  const saveEdit = async (id: string) => {
    const projectName = editProjectName.trim()
    const clientName = editClientName.trim()
    if (!projectName || !clientName) {
      toast.error('Both Project Name and Client Name are required.')
      return
    }
    const now = new Date().toISOString()
    const nextItems = items.map((item) =>
      item.id === id ? { ...item, projectName, clientName, updatedAt: now } : item,
    )
    const ok = await persistItems(nextItems, 'Updated Project & Client entry.')
    if (ok) cancelEdit()
  }

  const handleLinkToSiteWork = async (
    item: ConveyanceProjectClientItem,
    siteWork: PermanentSiteWorkProjectOption,
  ) => {
    const now = new Date().toISOString()
    const nextItems = items.map((row) =>
      row.id === item.id
        ? {
            ...row,
            linkedLeadId: siteWork.id,
            linkedLeadName: siteWork.name,
            linkedLeadLocation: siteWork.location,
            linkedAt: now,
            updatedAt: now,
          }
        : row,
    )
    const ok = await persistItems(
      nextItems,
      `Connected "${item.projectName}" to Site Work project "${siteWork.name}".`,
    )
    if (ok) {
      setLinkModalItem(null)
      setSiteWorkSearch('')
    }
  }

  const handleUnlinkSiteWork = async (item: ConveyanceProjectClientItem) => {
    const now = new Date().toISOString()
    const nextItems = items.map((row) =>
      row.id === item.id
        ? {
            ...row,
            linkedLeadId: null,
            linkedLeadName: null,
            linkedLeadLocation: null,
            linkedAt: null,
            linkedByName: null,
            updatedAt: now,
          }
        : row,
    )
    await persistItems(nextItems, `Unlinked "${item.projectName}" from Site Work.`)
  }

  const toggleActive = async (item: ConveyanceProjectClientItem) => {
    const now = new Date().toISOString()
    const nextItems = items.map((row) =>
      row.id === item.id ? { ...row, isActive: !row.isActive, updatedAt: now } : row,
    )
    await persistItems(
      nextItems,
      item.isActive ? 'Marked entry as inactive.' : 'Marked entry as active.',
    )
  }

  const handleDelete = async (item: ConveyanceProjectClientItem) => {
    const nextItems = items.filter((row) => row.id !== item.id)
    await persistItems(nextItems, `Removed "${item.projectName}".`)
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((i) => {
      if (linkFilter === 'LINKED' && !i.linkedLeadId) return false
      if (linkFilter === 'UNLINKED' && i.linkedLeadId) return false
      if (!q) return true
      return (
        i.projectName.toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q) ||
        (i.linkedLeadName ?? '').toLowerCase().includes(q) ||
        (i.linkedLeadLocation ?? '').toLowerCase().includes(q)
      )
    })
  }, [items, searchQuery, linkFilter])

  const filteredSiteWorkProjects = useMemo(() => {
    const q = siteWorkSearch.trim().toLowerCase()
    if (!q) return siteWorkProjects
    return siteWorkProjects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q),
    )
  }, [siteWorkProjects, siteWorkSearch])

  const activeCount = useMemo(() => items.filter((i) => i.isActive).length, [items])
  const linkedCount = useMemo(() => items.filter((i) => Boolean(i.linkedLeadId)).length, [items])

  return (
    <div className="w-full max-w-none space-y-5 px-3 py-4 sm:space-y-6 sm:px-5 sm:py-5 lg:px-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4 border-b pb-4 sm:pb-5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl lg:text-3xl">
              Conveyance: Project &amp; Client List
            </h1>
            <Badge variant="outline" className="text-xs font-semibold">
              Accounts Master List
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Create temporary project &amp; client entries and connect them to permanent Site Work projects (used by PC, Admin, and Electrical Engineer) so all work and conveyance records stay linked.
          </p>
        </div>

        <Link href="/crm/accounts/conveyance">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Conveyance Bills</span>
          </Button>
        </Link>
      </div>

      {/* Add Form */}
      {canManage && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              <span>Add Project &amp; Client</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Add a temporary project name &amp; client name, and optionally connect it to a permanent Site Work project right away or later.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleAdd(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-4 space-y-1 text-xs font-medium text-muted-foreground">
                <span>Project Name *</span>
                <div className="relative">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                  <Input
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="e.g., Gulshan Duplex Interior"
                    maxLength={250}
                    disabled={saving}
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </label>

              <label className="sm:col-span-3 space-y-1 text-xs font-medium text-muted-foreground">
                <span>Client Name *</span>
                <div className="relative">
                  <User className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                  <Input
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    placeholder="e.g., Mr. Rahman"
                    maxLength={250}
                    disabled={saving}
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              </label>

              <label className="sm:col-span-3 space-y-1 text-xs font-medium text-muted-foreground">
                <span>Permanent Site Work (Optional)</span>
                <select
                  className="h-9 w-full rounded-md border bg-background px-2.5 text-xs text-foreground"
                  value={newLinkedLeadId}
                  onChange={(e) => setNewLinkedLeadId(e.target.value)}
                  disabled={saving}
                >
                  <option value="">Temporary only (Link later)</option>
                  {siteWorkProjects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.name} — {proj.location}
                    </option>
                  ))}
                </select>
              </label>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="h-9 w-full gap-1.5 text-xs font-semibold"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Add to List</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* List Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-semibold">
                Saved Project &amp; Client List ({items.length})
              </CardTitle>
              <CardDescription className="text-xs">
                {activeCount} active · {linkedCount} connected to permanent Site Work · {items.length - linkedCount} temporary
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-[11px]">
                {(
                  [
                    { key: 'ALL', label: `All (${items.length})` },
                    { key: 'UNLINKED', label: `Temporary (${items.length - linkedCount})` },
                    { key: 'LINKED', label: `Connected (${linkedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setLinkFilter(tab.key)}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      linkFilter === tab.key
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search project, client, Site Work..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading list...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-xs text-muted-foreground">
              {items.length === 0
                ? 'No projects or clients added yet. Use the form above to add your first entry.'
                : 'No entries match your search or filter.'}
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {filteredItems.map((item, idx) => {
                  const isEditing = editingId === item.id
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border bg-card p-3 space-y-2.5 text-xs shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2 border-b pb-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                              #{idx + 1}
                            </span>
                            {isEditing ? (
                              <Input
                                value={editProjectName}
                                onChange={(e) => setEditProjectName(e.target.value)}
                                className="h-8 text-xs"
                                maxLength={250}
                                disabled={saving}
                              />
                            ) : (
                              <span className="font-semibold text-foreground break-words">
                                {item.projectName}
                              </span>
                            )}
                          </div>
                          {isEditing ? (
                            <Input
                              value={editClientName}
                              onChange={(e) => setEditClientName(e.target.value)}
                              className="h-8 text-xs"
                              maxLength={250}
                              disabled={saving}
                            />
                          ) : (
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                              <User className="h-3 w-3 shrink-0" />
                              <span className="break-words">{item.clientName}</span>
                            </div>
                          )}
                        </div>
                        <Badge
                          variant={item.isActive ? 'default' : 'secondary'}
                          className={`text-[10px] shrink-0 ${
                            item.isActive
                              ? 'bg-emerald-600 hover:bg-emerald-600 text-white'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {item.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Permanent Site Work
                        </div>
                        {item.linkedLeadId && item.linkedLeadName ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-[10px] gap-1">
                                <Link2 className="h-2.5 w-2.5" />
                                <span>{item.linkedLeadName}</span>
                              </Badge>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSiteWorkSearch('')
                                    setLinkModalItem(item)
                                  }}
                                  className="text-[11px] text-primary hover:underline"
                                >
                                  Change
                                </button>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => void handleUnlinkSiteWork(item)}
                                  className="text-[11px] text-muted-foreground hover:text-rose-600 inline-flex items-center gap-0.5"
                                  title="Unlink from Site Work"
                                >
                                  <Unlink className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            {item.linkedLeadLocation && (
                              <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                                <MapPin className="h-2.5 w-2.5 shrink-0" />
                                <span className="break-words">{item.linkedLeadLocation}</span>
                              </div>
                            )}
                          </div>
                        ) : canManage ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2 text-[11px] text-primary border-primary/30 hover:bg-primary/5"
                            onClick={() => {
                              setSiteWorkSearch('')
                              setLinkModalItem(item)
                            }}
                            disabled={saving}
                          >
                            <Link2 className="h-3 w-3" />
                            <span>Link to Site Work</span>
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">Temporary only</span>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t">
                          {isEditing ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2.5 gap-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => void saveEdit(item.id)}
                                disabled={saving}
                              >
                                <Check className="h-3 w-3" />
                                <span>Save</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={cancelEdit}
                                disabled={saving}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => void toggleActive(item)}
                                disabled={saving}
                              >
                                {item.isActive ? 'Deactivate' : 'Activate'}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 gap-1 text-[11px]"
                                onClick={() => startEdit(item)}
                                disabled={saving}
                              >
                                <Edit2 className="h-3 w-3" />
                                <span>Edit</span>
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 gap-1 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                                onClick={() => void handleDelete(item)}
                                disabled={saving}
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Desktop / Tablet Full-Width Table */}
              <div className="hidden md:block overflow-x-auto rounded-md border">
                <table className="w-full min-w-[780px] border-collapse text-xs">
                <thead className="bg-slate-100 dark:bg-zinc-900 text-left font-semibold text-slate-700 dark:text-zinc-200">
                  <tr>
                    <th className="border-b p-2.5 w-12 text-center">#</th>
                    <th className="border-b p-2.5">Temporary Project Name</th>
                    <th className="border-b p-2.5">Client Name</th>
                    <th className="border-b p-2.5">Permanent Site Work Connection</th>
                    <th className="border-b p-2.5 w-24">Status</th>
                    {canManage && <th className="border-b p-2.5 text-right w-48">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredItems.map((item, idx) => {
                    const isEditing = editingId === item.id
                    return (
                      <tr key={item.id} className="hover:bg-muted/30">
                        <td className="p-2.5 text-center font-mono text-muted-foreground">
                          {idx + 1}
                        </td>
                        <td className="p-2.5 font-medium text-foreground">
                          {isEditing ? (
                            <Input
                              value={editProjectName}
                              onChange={(e) => setEditProjectName(e.target.value)}
                              className="h-8 text-xs"
                              maxLength={250}
                              disabled={saving}
                            />
                          ) : (
                            item.projectName
                          )}
                        </td>
                        <td className="p-2.5 text-foreground">
                          {isEditing ? (
                            <Input
                              value={editClientName}
                              onChange={(e) => setEditClientName(e.target.value)}
                              className="h-8 text-xs"
                              maxLength={250}
                              disabled={saving}
                            />
                          ) : (
                            item.clientName
                          )}
                        </td>
                        <td className="p-2.5">
                          {item.linkedLeadId && item.linkedLeadName ? (
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-[10px] gap-1">
                                  <Link2 className="h-2.5 w-2.5" />
                                  <span>{item.linkedLeadName}</span>
                                </Badge>
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSiteWorkSearch('')
                                      setLinkModalItem(item)
                                    }}
                                    className="text-[10px] text-primary hover:underline"
                                  >
                                    Change
                                  </button>
                                )}
                                {canManage && (
                                  <button
                                    type="button"
                                    onClick={() => void handleUnlinkSiteWork(item)}
                                    className="text-[10px] text-muted-foreground hover:text-rose-600 inline-flex items-center gap-0.5"
                                    title="Unlink from Site Work"
                                  >
                                    <Unlink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                              {item.linkedLeadLocation && (
                                <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                                  <MapPin className="h-2.5 w-2.5 shrink-0" />
                                  <span className="truncate max-w-[220px]">{item.linkedLeadLocation}</span>
                                </div>
                              )}
                            </div>
                          ) : canManage ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1 px-2 text-[11px] text-primary border-primary/30 hover:bg-primary/5"
                              onClick={() => {
                                setSiteWorkSearch('')
                                setLinkModalItem(item)
                              }}
                              disabled={saving}
                            >
                              <Link2 className="h-3 w-3" />
                              <span>Link to Site Work</span>
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Temporary only</span>
                          )}
                        </td>
                        <td className="p-2.5">
                          <Badge
                            variant={item.isActive ? 'default' : 'secondary'}
                            className={`text-[10px] ${
                              item.isActive
                                ? 'bg-emerald-600 hover:bg-emerald-600 text-white'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {item.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        {canManage && (
                          <td className="p-2.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {isEditing ? (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 px-2 gap-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                    onClick={() => void saveEdit(item.id)}
                                    disabled={saving}
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Save</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0"
                                    onClick={cancelEdit}
                                    disabled={saving}
                                    title="Cancel"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-[11px]"
                                    onClick={() => void toggleActive(item)}
                                    disabled={saving}
                                  >
                                    {item.isActive ? 'Deactivate' : 'Activate'}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0"
                                    onClick={() => startEdit(item)}
                                    disabled={saving}
                                    title="Edit entry"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                    onClick={() => void handleDelete(item)}
                                    disabled={saving}
                                    title="Delete entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Link to Permanent Site Work Modal */}
      <Dialog
        open={Boolean(linkModalItem)}
        onOpenChange={(open) => {
          if (!open && !saving) setLinkModalItem(null)
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Link2 className="h-4 w-4 text-primary" />
              <span>Connect to Permanent Site Work Project</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select the permanent Site Work project to link with{' '}
              <strong className="text-foreground">{linkModalItem?.projectName}</strong> (
              {linkModalItem?.clientName}).
            </DialogDescription>
          </DialogHeader>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={siteWorkSearch}
              onChange={(e) => setSiteWorkSearch(e.target.value)}
              placeholder="Search permanent Site Work project by name, location, phone..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[200px] max-h-[360px] pr-1">
            {filteredSiteWorkProjects.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No matching permanent Site Work projects found.
              </div>
            ) : (
              filteredSiteWorkProjects.map((proj) => {
                const isCurrent = linkModalItem?.linkedLeadId === proj.id
                return (
                  <button
                    key={proj.id}
                    type="button"
                    disabled={saving}
                    onClick={() => linkModalItem && void handleLinkToSiteWork(linkModalItem, proj)}
                    className={`w-full text-left rounded-md border p-2.5 transition-colors flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'border-primary bg-primary/5'
                        : 'hover:bg-muted/50 bg-background'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-foreground truncate">
                        {proj.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{proj.location}</span>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] shrink-0">
                      {isCurrent ? 'Connected' : proj.stage.replace(/_/g, ' ')}
                    </Badge>
                  </button>
                )
              })
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLinkModalItem(null)}
              disabled={saving}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
