'use client'

import { useMemo, useState } from 'react'
import { Check, ChevronDown, Loader2, Search } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import type { ConveyanceProjectClientItem } from '@/lib/conveyance-project-clients'
import { cn } from '@/lib/utils'

type SelectorField = 'project' | 'client'

type Props = {
  items: ConveyanceProjectClientItem[]
  loading?: boolean
  projectName: string
  clientName: string
  onSelect: (projectName: string, clientName: string) => void
  disabled?: boolean
}

function normalizeText(value: string) {
  return value.trim().toLowerCase()
}

function ProjectClientPopover({
  field,
  items,
  loading,
  projectName,
  clientName,
  onSelect,
  disabled,
}: Props & { field: SelectorField }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const filteredItems = useMemo(() => {
    const q = normalizeText(query)
    if (!q) return items
    return items.filter(
      (item) =>
        normalizeText(item.projectName).includes(q) ||
        normalizeText(item.clientName).includes(q),
    )
  }, [items, query])

  const selectedValue = field === 'project' ? projectName : clientName
  const placeholder =
    field === 'project' ? 'Select project name' : 'Select client name'

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) setQuery('')
  }

  const handlePick = (item: ConveyanceProjectClientItem) => {
    onSelect(item.projectName, item.clientName)
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={
            field === 'project' ? 'Select Project Name' : 'Select Client Name'
          }
          className={cn(
            'w-full flex items-center justify-between gap-2 bg-transparent border-0 border-b-2 border-dotted border-slate-400 dark:border-zinc-600 rounded-none px-2 py-1 text-left transition-colors focus:outline-none focus:border-slate-800 dark:focus:border-zinc-200 disabled:opacity-60 disabled:cursor-not-allowed',
            field === 'project'
              ? 'font-serif font-bold text-base'
              : 'font-serif font-medium text-sm',
            selectedValue
              ? 'text-slate-900 dark:text-zinc-100'
              : 'font-sans text-xs font-normal text-slate-400 dark:text-zinc-500',
          )}
        >
          <span className="truncate">{selectedValue || placeholder}</span>
          {loading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-zinc-800">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search project or client..."
            className="h-7 border-0 bg-transparent p-0 text-xs shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading project & client list...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              {items.length === 0
                ? 'No active project & client entries available.'
                : 'No matching project or client found.'}
            </div>
          ) : (
            filteredItems.map((item) => {
              const isSelected =
                normalizeText(item.projectName) === normalizeText(projectName) &&
                normalizeText(item.clientName) === normalizeText(clientName)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePick(item)}
                  className={cn(
                    'flex w-full items-start justify-between gap-2 rounded-sm px-2.5 py-2 text-left text-xs transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800',
                    isSelected && 'bg-slate-100 dark:bg-zinc-800/80',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                      {field === 'project' ? item.projectName : item.clientName}
                    </div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                      {field === 'project'
                        ? `Client: ${item.clientName}`
                        : `Project: ${item.projectName}`}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                </button>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function ConveyanceProjectClientFields({
  items,
  loading,
  projectName,
  clientName,
  onSelect,
  disabled,
}: Props) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm">
        <span className="font-serif font-bold text-slate-700 dark:text-zinc-300 min-w-[130px] uppercase text-xs tracking-wider">
          Project Name:
        </span>
        <div className="flex-1 relative">
          <ProjectClientPopover
            field="project"
            items={items}
            loading={loading}
            projectName={projectName}
            clientName={clientName}
            onSelect={onSelect}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm">
        <span className="font-serif font-bold text-slate-700 dark:text-zinc-300 min-w-[140px] uppercase text-xs tracking-wider">
          Client Name:
        </span>
        <div className="flex-1 relative">
          <ProjectClientPopover
            field="client"
            items={items}
            loading={loading}
            projectName={projectName}
            clientName={clientName}
            onSelect={onSelect}
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  )
}
