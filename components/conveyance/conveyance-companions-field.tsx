'use client'

import { useState } from 'react'
import { Plus, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

export type ConveyanceCompanionValue = {
  id?: string
  userId: string | null
  name: string
}

export type ConveyanceMemberOption = {
  id: string
  fullName: string
}

type ConveyanceCompanionsFieldProps = {
  value: ConveyanceCompanionValue[]
  onChange: (next: ConveyanceCompanionValue[]) => void
  members: ConveyanceMemberOption[]
  excludeUserId?: string
  disabled?: boolean
}

export function ConveyanceCompanionsField({
  value,
  onChange,
  members,
  excludeUserId,
  disabled = false,
}: ConveyanceCompanionsFieldProps) {
  const [selectedUserId, setSelectedUserId] = useState('')
  const [manualName, setManualName] = useState('')

  const selectedIds = new Set(value.map((item) => item.userId).filter(Boolean))
  const availableMembers = members.filter(
    (member) => member.id !== excludeUserId && !selectedIds.has(member.id),
  )

  const addMember = (memberId: string) => {
    const member = members.find((item) => item.id === memberId)
    if (!member || selectedIds.has(member.id)) return
    onChange([...value, { userId: member.id, name: member.fullName }])
    setSelectedUserId('')
  }

  const addManual = () => {
    const trimmed = manualName.trim()
    if (!trimmed) return
    const exists = value.some(
      (item) => !item.userId && item.name.trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (exists) {
      setManualName('')
      return
    }
    onChange([...value, { userId: null, name: trimmed.slice(0, 120) }])
    setManualName('')
  }

  const removeAt = (index: number) => {
    onChange(value.filter((_, itemIndex) => itemIndex !== index))
  }

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-white/70 p-3 dark:border-zinc-700 dark:bg-zinc-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
          <Users className="h-3.5 w-3.5" />
          Accompanying Persons{' '}
          <span className="font-normal normal-case tracking-normal text-slate-400">
            (Optional · For record only, does not affect member&apos;s account)
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <select
          value={selectedUserId}
          disabled={disabled || availableMembers.length === 0}
          onChange={(event) => {
            const nextId = event.target.value
            setSelectedUserId(nextId)
            if (nextId) addMember(nextId)
          }}
          className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="">
            {availableMembers.length === 0
              ? 'No more software members available'
              : 'Select software member…'}
          </option>
          {availableMembers.map((member) => (
            <option key={member.id} value={member.id}>
              {member.fullName}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <Input
            type="text"
            maxLength={120}
            disabled={disabled}
            value={manualName}
            onChange={(event) => setManualName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addManual()
              }
            }}
            placeholder="Or type person name manually…"
            className="h-9 bg-white text-sm dark:bg-zinc-900"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !manualName.trim()}
            onClick={addManual}
            className="h-9 shrink-0"
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add
          </Button>
        </div>
      </div>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {value.map((companion, index) => (
            <Badge
              key={`${companion.userId ?? 'manual'}-${companion.name}-${index}`}
              variant="secondary"
              className="gap-1.5 py-1 pl-2.5 pr-1.5 text-xs font-medium"
            >
              <span>{companion.name}</span>
              <span className="text-[10px] text-muted-foreground">
                {companion.userId ? 'Member' : 'Manual'}
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => removeAt(index)}
                  aria-label={`Remove ${companion.name}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}
