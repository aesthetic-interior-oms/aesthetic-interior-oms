'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  FilePenLine,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { EnrichedConveyanceAuditLog } from '@/lib/conveyance-audit-details'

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

function formatTimeOnly(isoDate: string): string {
  return new Date(isoDate).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

const categoryBadgeClass: Record<EnrichedConveyanceAuditLog['category'], string> = {
  STATUS: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
  EDIT: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300 dark:border-blue-800',
  DELETE: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800',
  SETTINGS: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-800',
}

function CategoryIcon({ category }: { category: EnrichedConveyanceAuditLog['category'] }) {
  if (category === 'STATUS') return <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
  if (category === 'DELETE') return <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
  if (category === 'SETTINGS') return <Settings className="h-4 w-4 text-amber-600 dark:text-amber-400" />
  return <FilePenLine className="h-4 w-4 text-blue-600 dark:text-blue-400" />
}

export function ConveyanceAuditLogsPanel() {
  const [logs, setLogs] = useState<EnrichedConveyanceAuditLog[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [retentionDays, setRetentionDays] = useState(90)
  const [loading, setLoading] = useState(true)
  const [cleaning, setCleaning] = useState(false)
  const [actionFilter, setActionFilter] = useState('ALL')
  const [query, setQuery] = useState('')
  const [purgeDays, setPurgeDays] = useState('60')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        action: actionFilter,
        limit: '300',
      })
      const response = await fetch(`/api/conveyance/audit?${params}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not load audit logs.')
      }
      setLogs(Array.isArray(data.logs) ? data.logs : [])
      setTotalCount(typeof data.totalCount === 'number' ? data.totalCount : 0)
      if (typeof data.retentionDays === 'number') setRetentionDays(data.retentionDays)
      if (typeof data.autoPrunedCount === 'number' && data.autoPrunedCount > 0) {
        toast.info(`Auto-cleaned ${data.autoPrunedCount} old logs (older than ${data.retentionDays} days).`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load audit logs.')
    } finally {
      setLoading(false)
    }
  }, [actionFilter])

  useEffect(() => {
    void load()
  }, [load])

  const handleManualPurge = async () => {
    const days = Number(purgeDays)
    if (!Number.isFinite(days) || days < 7) return
    if (
      !window.confirm(
        `Delete all conveyance activity logs older than ${days} days? (Saved settings & accounts will be preserved.)`,
      )
    ) {
      return
    }
    setCleaning(true)
    try {
      const response = await fetch(`/api/conveyance/audit?olderThanDays=${days}`, {
        method: 'DELETE',
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not clean old logs.')
      }
      toast.success(`Deleted ${data.deletedCount} logs older than ${days} days.`)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not clean old logs.')
    } finally {
      setCleaning(false)
    }
  }

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sorted = [...logs].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    if (!q) return sorted
    return sorted.filter(
      (log) =>
        log.title.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.actor.fullName.toLowerCase().includes(q) ||
        (log.voucherNo ?? '').toLowerCase().includes(q) ||
        (log.clientName ?? '').toLowerCase().includes(q) ||
        log.changes.some(
          (c) =>
            c.field.toLowerCase().includes(q) ||
            c.from.toLowerCase().includes(q) ||
            c.to.toLowerCase().includes(q),
        ),
    )
  }, [logs, query])

  const groupedByDay = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: EnrichedConveyanceAuditLog[] }> = []
    const map = new Map<string, EnrichedConveyanceAuditLog[]>()

    for (const log of filteredLogs) {
      const key = getDayKey(log.createdAt)
      const list = map.get(key)
      if (list) {
        list.push(log)
      } else {
        const next = [log]
        map.set(key, next)
        groups.push({ dayKey: key, label: getDividerLabel(key), items: next })
      }
    }
    return groups
  }, [filteredLogs])

  return (
    <div className="w-full max-w-none space-y-5 px-3 py-4 sm:space-y-6 sm:px-5 sm:py-5 lg:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Conveyance Activity &amp; Audit Logs
            </h1>
            <Badge variant="outline" className="text-xs font-mono">
              {totalCount} total
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Detailed timeline of every approval, rejection, payment, edit, and deletion. Logs older than {retentionDays} days are automatically cleaned up.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span className="text-muted-foreground hidden sm:inline">Clean older than:</span>
            <select
              className="bg-transparent text-xs font-medium text-foreground outline-none"
              value={purgeDays}
              onChange={(e) => setPurgeDays(e.target.value)}
              disabled={cleaning}
            >
              <option value="30">30 days</option>
              <option value="60">60 days</option>
              <option value="90">90 days</option>
            </select>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px] text-rose-600 hover:text-rose-700 hover:bg-rose-50"
              onClick={() => void handleManualPurge()}
              disabled={cleaning || loading}
            >
              {cleaning ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Clean Now'}
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="h-9 gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-3.5">
          <div className="relative min-w-56 flex-1">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search actor, voucher, project, payment method, change..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            className="h-8 rounded-md border bg-background px-3 text-xs text-foreground"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="ALL">All Actions</option>
            <option value="STATUS_CHANGED">Approvals, Rejections &amp; Payments</option>
            <option value="EDITED">Edits</option>
            <option value="CORRECTED">Resubmissions</option>
            <option value="DELETED">Deletions</option>
            <option value="SETTINGS">Settings &amp; Master Lists</option>
          </select>
          <span className="text-xs font-mono text-muted-foreground">
            Showing {filteredLogs.length} entries
          </span>
        </CardContent>
      </Card>

      {/* Time-Sorted Grouped Logs */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-14 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading activity logs...</span>
          </CardContent>
        </Card>
      ) : groupedByDay.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-muted-foreground">
            No activity logs match the current filters.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {groupedByDay.map((group) => (
            <section key={group.dayKey} className="space-y-2.5">
              {/* Date Divider */}
              <div className="sticky top-0 z-10 flex items-center gap-3 bg-background/95 py-1.5 backdrop-blur">
                <div className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs font-semibold text-foreground shadow-2xs">
                  <Clock3 className="h-3.5 w-3.5 text-primary" />
                  <span>{group.label}</span>
                </div>
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11px] font-mono text-muted-foreground">
                  {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                </span>
              </div>

              {/* Events for this day */}
              <div className="space-y-2">
                {group.items.map((log) => (
                  <Card key={log.id} className="overflow-hidden">
                    <CardHeader className="py-3 px-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="mt-0.5 shrink-0">
                            <CategoryIcon category={log.category} />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <CardTitle className="text-xs sm:text-sm font-semibold text-foreground">
                                {log.title}
                              </CardTitle>
                              <Badge
                                variant="outline"
                                className={`text-[10px] py-0 ${categoryBadgeClass[log.category]}`}
                              >
                                {log.action}
                              </Badge>
                              {log.voucherNo && (
                                <Badge variant="secondary" className="text-[10px] font-mono py-0">
                                  № {log.voucherNo}
                                </Badge>
                              )}
                            </div>
                            <CardDescription className="text-xs text-foreground/85 leading-relaxed">
                              {log.summary}
                            </CardDescription>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground shrink-0">
                          <span>{formatTimeOnly(log.createdAt)}</span>
                        </div>
                      </div>
                    </CardHeader>

                    {(log.changes.length > 0 || log.afterData || log.beforeData) && (
                      <CardContent className="pt-0 pb-3 px-4 space-y-2">
                        {log.changes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {log.changes.map((c, idx) => (
                              <div
                                key={`${c.field}-${idx}`}
                                className="inline-flex flex-wrap items-center gap-1 rounded-md border bg-muted/30 px-2 py-1 text-[11px]"
                              >
                                <span className="font-semibold text-muted-foreground">{c.field}:</span>
                                <span className="text-muted-foreground line-through decoration-muted-foreground/60">
                                  {c.from}
                                </span>
                                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                                <span className="font-medium text-foreground">{c.to}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <details className="text-[11px]">
                          <summary className="cursor-pointer text-muted-foreground hover:text-foreground select-none">
                            View raw snapshot
                          </summary>
                          <div className="mt-2 grid gap-2 md:grid-cols-2">
                            <pre className="max-h-48 overflow-auto rounded border bg-muted/40 p-2 font-mono text-[10px]">
                              {JSON.stringify(log.beforeData, null, 2)}
                            </pre>
                            <pre className="max-h-48 overflow-auto rounded border bg-muted/40 p-2 font-mono text-[10px]">
                              {log.afterData ? JSON.stringify(log.afterData, null, 2) : 'Record deleted'}
                            </pre>
                          </div>
                        </details>
                      </CardContent>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
