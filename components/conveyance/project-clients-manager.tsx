'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Building2,
  Check,
  Edit2,
  Loader2,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { ConveyanceProjectClientItem } from '@/lib/conveyance-project-clients'

const makeId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `pc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

export function ConveyanceProjectClientsManager() {
  const [items, setItems] = useState<ConveyanceProjectClientItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [canManage, setCanManage] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Add new entry form
  const [newProjectName, setNewProjectName] = useState('')
  const [newClientName, setNewClientName] = useState('')

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editProjectName, setEditProjectName] = useState('')
  const [editClientName, setEditClientName] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/conveyance/project-clients', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load project & client list')
      }
      setItems(Array.isArray(data.items) ? data.items : [])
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

    const now = new Date().toISOString()
    const nextItem: ConveyanceProjectClientItem = {
      id: makeId(),
      projectName,
      clientName,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }

    const ok = await persistItems([nextItem, ...items], 'Added to Project & Client List.')
    if (ok) {
      setNewProjectName('')
      setNewClientName('')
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
    if (!q) return items
    return items.filter(
      (i) =>
        i.projectName.toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q),
    )
  }, [items, searchQuery])

  const activeCount = useMemo(() => items.filter((i) => i.isActive).length, [items])

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 px-4 py-6 sm:px-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Conveyance: Project &amp; Client List
            </h1>
            <Badge variant="outline" className="text-xs font-semibold">
              Accounts Master List
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Create and manage the master list of project names and client names used across conveyance requests and reports.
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
              Add a new project name and client name to the shared conveyance list.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleAdd(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-5 space-y-1 text-xs font-medium text-muted-foreground">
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

              <label className="sm:col-span-5 space-y-1 text-xs font-medium text-muted-foreground">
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
                {activeCount} active · {items.length - activeCount} inactive
              </CardDescription>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project or client name..."
                className="h-8 pl-8 text-xs"
              />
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
                : 'No entries match your search.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-slate-100 dark:bg-zinc-900 text-left font-semibold text-slate-700 dark:text-zinc-200">
                  <tr>
                    <th className="border-b p-2.5 w-12 text-center">#</th>
                    <th className="border-b p-2.5">Project Name</th>
                    <th className="border-b p-2.5">Client Name</th>
                    <th className="border-b p-2.5 w-28">Status</th>
                    {canManage && <th className="border-b p-2.5 text-right w-44">Actions</th>}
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
          )}
        </CardContent>
      </Card>
    </div>
  )
}
