'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  Hammer,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { BoqAssignedTaskItem } from '@/lib/boq-service'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'

type BoqStaffMember = {
  id: string
  fullName: string
  email: string
}

type StatusTab = 'all' | 'unassigned' | 'not_started' | 'working' | 'completed'

type Props = {
  initialTasks: BoqAssignedTaskItem[]
  canAssignBoq: boolean
  currentUserId: string | null
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function isActivelyWorking(task: BoqAssignedTaskItem): boolean {
  return (
    task.subStatus === 'BOQ_WORKING' ||
    task.subStatus === 'BOQ_CORRECTION' ||
    task.requisitionStatus === 'DRAFT'
  )
}

function isCompletedOrSubmitted(task: BoqAssignedTaskItem): boolean {
  return (
    task.subStatus === 'BOQ_COMPLETED' ||
    ['SUBMITTED', 'IN_PROCUREMENT', 'FULFILLED'].includes(task.requisitionStatus)
  )
}

function formatDateShort(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getRequisitionBadgeClass(status: string): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'bg-muted text-muted-foreground border-border'
    case 'DRAFT':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
    case 'REJECTED':
      return 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
    case 'IN_PROCUREMENT':
      return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
    case 'CANCELLED':
      return 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700'
    default:
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
  }
}

function getBoqWorkState(task: BoqAssignedTaskItem): {
  label: string
  tone: 'working' | 'assigned' | 'completed' | 'correction' | 'unassigned'
} {
  if (!task.boqAssignee) {
    return { label: 'Unassigned', tone: 'unassigned' }
  }
  if (task.subStatus === 'BOQ_CORRECTION' || task.requisitionStatus === 'REJECTED') {
    return { label: 'Needs Correction', tone: 'correction' }
  }
  if (isCompletedOrSubmitted(task)) {
    return { label: 'Completed', tone: 'completed' }
  }
  if (isActivelyWorking(task)) {
    return { label: 'Working', tone: 'working' }
  }
  return { label: 'Assigned', tone: 'assigned' }
}

export function BoqAssignedTasksBoard({
  initialTasks,
  canAssignBoq,
  currentUserId,
}: Props) {
  const router = useRouter()
  const [tasks, setTasks] = useState<BoqAssignedTaskItem[]>(initialTasks)
  const [staff, setStaff] = useState<BoqStaffMember[]>([])
  const [staffLoading, setStaffLoading] = useState(false)
  const [selectedAssignees, setSelectedAssignees] = useState<Record<string, string>>({})
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null)
  const [assignErrors, setAssignErrors] = useState<Record<string, string>>({})
  const [refreshing, setRefreshing] = useState(false)

  // Filters
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<StatusTab>('all')
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL')

  useEffect(() => {
    setTasks(initialTasks)
    setSelectedAssignees((prev) => {
      const next: Record<string, string> = { ...prev }
      for (const task of initialTasks) {
        if (!(task.id in next)) {
          next[task.id] = task.boqAssignee?.id ?? ''
        }
      }
      return next
    })
  }, [initialTasks])

  const loadBoqStaff = useCallback(async () => {
    if (!canAssignBoq) return
    setStaffLoading(true)
    try {
      const res = await fetch('/api/department/available/BOQ', { cache: 'no-store' })
      const data = await res.json()
      if (res.ok && data.success) {
        setStaff(data.users ?? [])
      }
    } catch {
      // Silently keep empty list; inline error shown only on assign failure
    } finally {
      setStaffLoading(false)
    }
  }, [canAssignBoq])

  useEffect(() => {
    void loadBoqStaff()
  }, [loadBoqStaff])

  const handleRefresh = () => {
    setRefreshing(true)
    router.refresh()
    void loadBoqStaff()
    setTimeout(() => setRefreshing(false), 600)
  }

  const handleAssignBoq = async (task: BoqAssignedTaskItem) => {
    const userId = selectedAssignees[task.id]
    if (!userId) return
    setSavingLeadId(task.id)
    setAssignErrors((prev) => ({ ...prev, [task.id]: '' }))

    try {
      const res = await fetch(`/api/lead/${task.id}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, department: 'BOQ' }),
      })
      const payload = await res.json()
      if (!res.ok || !payload.success) {
        throw new Error(payload.error ?? 'Failed to assign BOQ member')
      }

      const assignedStaff = staff.find((s) => s.id === userId) ?? payload.data?.user ?? null
      setTasks((prev) =>
        prev.map((item) =>
          item.id === task.id
            ? {
                ...item,
                boqAssignee: assignedStaff
                  ? {
                      id: assignedStaff.id,
                      fullName: assignedStaff.fullName,
                      email: assignedStaff.email ?? '',
                    }
                  : item.boqAssignee,
                boqAssignedAt: new Date().toISOString(),
                subStatus:
                  item.subStatus === 'BOQ_WORKING' || item.subStatus === 'BOQ_COMPLETED'
                    ? item.subStatus
                    : 'BOQ_ASSIGNED',
              }
            : item,
        ),
      )

      toast.success(
        task.boqAssignee
          ? `Reassigned to ${assignedStaff?.fullName ?? 'BOQ member'}.`
          : `Assigned to ${assignedStaff?.fullName ?? 'BOQ member'}.`,
      )
      router.refresh()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to assign BOQ member'
      setAssignErrors((prev) => ({ ...prev, [task.id]: message }))
      toast.error(message)
    } finally {
      setSavingLeadId(null)
    }
  }

  // Summary metrics
  const stats = useMemo(() => {
    const total = tasks.length
    const unassigned = tasks.filter((t) => !t.boqAssignee).length
    const working = tasks.filter((t) => isActivelyWorking(t)).length
    const completed = tasks.filter((t) => isCompletedOrSubmitted(t)).length
    const notStarted = tasks.filter((t) => t.requisitionStatus === 'NOT_STARTED').length
    return { total, unassigned, working, completed, notStarted }
  }, [tasks])

  // Team workload summary ("Who is working")
  const teamWorkload = useMemo(() => {
    const map = new Map<
      string,
      {
        user: { id: string; fullName: string; email: string }
        total: number
        working: number
        completed: number
      }
    >()

    for (const task of tasks) {
      if (!task.boqAssignee) continue
      const existing = map.get(task.boqAssignee.id) ?? {
        user: task.boqAssignee,
        total: 0,
        working: 0,
        completed: 0,
      }
      existing.total += 1
      if (isActivelyWorking(task)) existing.working += 1
      if (isCompletedOrSubmitted(task)) existing.completed += 1
      map.set(task.boqAssignee.id, existing)
    }

    // Include BOQ staff with 0 tasks when canAssignBoq so leaders see full team capacity
    if (canAssignBoq) {
      for (const member of staff) {
        if (!map.has(member.id)) {
          map.set(member.id, {
            user: member,
            total: 0,
            working: 0,
            completed: 0,
          })
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.working - a.working || b.total - a.total)
  }, [tasks, staff, canAssignBoq])

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase()
    return tasks.filter((task) => {
      if (activeTab === 'unassigned' && task.boqAssignee) return false
      if (activeTab === 'not_started' && task.requisitionStatus !== 'NOT_STARTED') return false
      if (activeTab === 'working' && !isActivelyWorking(task)) return false
      if (activeTab === 'completed' && !isCompletedOrSubmitted(task)) return false

      if (assigneeFilter === 'UNASSIGNED' && task.boqAssignee) return false
      if (
        assigneeFilter !== 'ALL' &&
        assigneeFilter !== 'UNASSIGNED' &&
        task.boqAssignee?.id !== assigneeFilter
      ) {
        return false
      }

      if (!query) return true
      return (
        task.name.toLowerCase().includes(query) ||
        task.phone.toLowerCase().includes(query) ||
        task.location.toLowerCase().includes(query) ||
        (task.boqAssignee?.fullName.toLowerCase().includes(query) ?? false) ||
        task.stage.toLowerCase().includes(query)
      )
    })
  }, [tasks, activeTab, assigneeFilter, search])

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-primary" />
            BOQ Assigned Tasks
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {canAssignBoq
              ? 'Assign BOQ members, monitor who is actively working on each project, and track Material Requisition progress.'
              : 'Projects assigned to you for BOQ work. Create or update Material Requisition Charts from approved Detail Quotations.'}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing}
          className="self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Total Projects
              </p>
              <p className="text-2xl font-bold mt-1">{stats.total}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        {canAssignBoq ? (
          <Card
            className={`border shadow-sm cursor-pointer transition-colors ${
              activeTab === 'unassigned' ? 'ring-2 ring-amber-500/60' : 'hover:bg-muted/30'
            }`}
            onClick={() => setActiveTab(activeTab === 'unassigned' ? 'all' : 'unassigned')}
          >
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Unassigned
                </p>
                <p className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
                  {stats.unassigned}
                </p>
              </div>
              <div className="h-10 w-10 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <UserPlus className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card
            className={`border shadow-sm cursor-pointer transition-colors ${
              activeTab === 'not_started' ? 'ring-2 ring-primary/60' : 'hover:bg-muted/30'
            }`}
            onClick={() => setActiveTab(activeTab === 'not_started' ? 'all' : 'not_started')}
          >
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Not Started
                </p>
                <p className="text-2xl font-bold mt-1">{stats.notStarted}</p>
              </div>
              <div className="h-10 w-10 rounded-lg bg-muted text-muted-foreground flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        )}

        <Card
          className={`border shadow-sm cursor-pointer transition-colors ${
            activeTab === 'working' ? 'ring-2 ring-blue-500/60' : 'hover:bg-muted/30'
          }`}
          onClick={() => setActiveTab(activeTab === 'working' ? 'all' : 'working')}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Currently Working
              </p>
              <p className="text-2xl font-bold mt-1 text-blue-600 dark:text-blue-400">
                {stats.working}
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Hammer className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={`border shadow-sm cursor-pointer transition-colors ${
            activeTab === 'completed' ? 'ring-2 ring-emerald-500/60' : 'hover:bg-muted/30'
          }`}
          onClick={() => setActiveTab(activeTab === 'completed' ? 'all' : 'completed')}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Submitted / Done
              </p>
              <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {stats.completed}
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <FileCheck2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Who Is Working Strip */}
      {(canAssignBoq || teamWorkload.length > 1) && (teamWorkload.length > 0 || stats.unassigned > 0) && (
        <Card className="border shadow-sm">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold text-foreground">
                  Who Is Working
                </h2>
                <span className="text-xs text-muted-foreground">
                  Click a member to filter their projects
                </span>
              </div>
              {assigneeFilter !== 'ALL' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setAssigneeFilter('ALL')}
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Clear filter
                </Button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {stats.unassigned > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setAssigneeFilter(assigneeFilter === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED')
                  }
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left transition-all ${
                    assigneeFilter === 'UNASSIGNED'
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-1 ring-amber-500'
                      : 'border-border bg-background hover:bg-muted/50'
                  }`}
                >
                  <span className="h-6 w-6 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 text-[11px] font-bold flex items-center justify-center">
                    ?
                  </span>
                  <div className="leading-tight">
                    <div className="text-xs font-semibold text-foreground">Unassigned</div>
                    <div className="text-[11px] text-amber-600 dark:text-amber-400">
                      {stats.unassigned} pending
                    </div>
                  </div>
                </button>
              )}

              {teamWorkload.map(({ user, total, working, completed }) => {
                const isSelected = assigneeFilter === user.id
                const isMe = currentUserId === user.id
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => setAssigneeFilter(isSelected ? 'ALL' : user.id)}
                    className={`inline-flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-left transition-all ${
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border bg-background hover:bg-muted/50'
                    }`}
                  >
                    <span className="relative h-7 w-7 rounded-full bg-primary/10 text-primary text-[11px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(user.fullName)}
                      {working > 0 && (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background"
                          title="Actively working"
                        />
                      )}
                    </span>
                    <div className="leading-tight">
                      <div className="text-xs font-semibold text-foreground flex items-center gap-1">
                        <span>{user.fullName}</span>
                        {isMe && (
                          <span className="text-[10px] font-medium text-primary">(You)</span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {working > 0 ? (
                          <span className="text-blue-600 dark:text-blue-400 font-medium">
                            {working} working
                          </span>
                        ) : (
                          <span>0 working</span>
                        )}
                        {' · '}
                        <span>{total} total</span>
                        {completed > 0 ? ` · ${completed} done` : ''}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search, Tabs & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-muted/40 p-1 rounded-lg border">
          {(
            [
              { key: 'all', label: `All (${stats.total})` },
              ...(canAssignBoq
                ? [{ key: 'unassigned' as const, label: `Unassigned (${stats.unassigned})` }]
                : []),
              { key: 'not_started', label: `Not Started (${stats.notStarted})` },
              { key: 'working', label: `Working (${stats.working})` },
              { key: 'completed', label: `Submitted / Done (${stats.completed})` },
            ] as Array<{ key: StatusTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search project, phone, location..."
              className="pl-9 h-9 text-sm"
            />
          </div>

          {canAssignBoq && (
            <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
              <SelectTrigger className="h-9 w-full sm:w-48 text-xs">
                <SelectValue placeholder="Filter by BOQ member" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">
                  All BOQ Members
                </SelectItem>
                <SelectItem value="UNASSIGNED" className="text-xs">
                  Unassigned Only
                </SelectItem>
                {teamWorkload.map(({ user }) => (
                  <SelectItem key={user.id} value={user.id} className="text-xs">
                    {user.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* Task List */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Projects ({filteredTasks.length}
            {filteredTasks.length !== tasks.length ? ` of ${tasks.length}` : ''})
          </span>
        </div>

        <div className="divide-y">
          {filteredTasks.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Building2 className="w-12 h-12 text-muted-foreground mx-auto" />
              <h3 className="text-base font-semibold text-foreground">
                {tasks.length === 0 ? 'No Assigned Tasks Found' : 'No Matching Projects'}
              </h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {tasks.length === 0
                  ? 'No projects are currently assigned for BOQ work. Projects appear here once quotation approval or agreement confirmation is completed.'
                  : 'Try adjusting your search query, status tab, or BOQ member filter.'}
              </p>
              {tasks.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch('')
                    setActiveTab('all')
                    setAssigneeFilter('ALL')
                  }}
                >
                  Reset Filters
                </Button>
              )}
            </div>
          ) : (
            filteredTasks.map((task) => {
              const workState = getBoqWorkState(task)
              const currentBoqId = task.boqAssignee?.id ?? ''
              const selectedUserId = selectedAssignees[task.id] ?? currentBoqId
              const hasPendingChange = Boolean(selectedUserId && selectedUserId !== currentBoqId)
              const isSaving = savingLeadId === task.id

              return (
                <div
                  key={task.id}
                  className="p-5 hover:bg-muted/20 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                >
                  {/* Left: Project Info */}
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-bold text-foreground hover:text-primary transition-colors">
                        <Link href={`/crm/boq/builder/${task.id}`}>{task.name}</Link>
                      </h3>

                      <Badge variant="secondary" className="text-[11px] font-medium">
                        {task.stage.replace(/_/g, ' ')}
                      </Badge>

                      {/* Working Status Badge */}
                      {workState.tone === 'working' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400 animate-pulse" />
                          {workState.label}
                        </span>
                      )}
                      {workState.tone === 'assigned' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <UserCheck className="w-3 h-3" />
                          {workState.label}
                        </span>
                      )}
                      {workState.tone === 'completed' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          {workState.label}
                        </span>
                      )}
                      {workState.tone === 'correction' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                          <AlertCircle className="w-3 h-3" />
                          {workState.label}
                        </span>
                      )}
                      {workState.tone === 'unassigned' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <AlertCircle className="w-3 h-3" />
                          {workState.label}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {task.phone}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {task.location}
                      </span>
                      <span className="flex items-center gap-1 font-semibold text-foreground">
                        Quotation: ৳{task.quotationTotal.toLocaleString('en-IN')}
                      </span>
                      {task.updatedAt && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Updated {formatDateShort(task.updatedAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Middle: Who Is Working + BOQ Assignment */}
                  <div className="lg:w-72 shrink-0 space-y-2 border-t lg:border-t-0 pt-3 lg:pt-0">
                    <div className="flex items-center gap-2.5">
                      {task.boqAssignee ? (
                        <>
                          <span className="relative h-8 w-8 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(task.boqAssignee.fullName)}
                            {workState.tone === 'working' && (
                              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-foreground truncate">
                              {task.boqAssignee.fullName}
                              {currentUserId === task.boqAssignee.id ? ' (You)' : ''}
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {task.requisitionCreatedBy &&
                              task.requisitionCreatedBy.id !== task.boqAssignee.id
                                ? `Requisition by ${task.requisitionCreatedBy.fullName}`
                                : task.boqAssignedAt
                                  ? `Assigned ${formatDateShort(task.boqAssignedAt)}`
                                  : task.boqAssignee.email}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <span className="h-8 w-8 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs font-bold flex items-center justify-center shrink-0">
                            ?
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                              No BOQ Member Assigned
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {task.requisitionCreatedBy
                                ? `Requisition started by ${task.requisitionCreatedBy.fullName}`
                                : 'Select a member to assign'}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {canAssignBoq && (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Select
                            value={selectedUserId}
                            onValueChange={(value) => {
                              setSelectedAssignees((prev) => ({ ...prev, [task.id]: value }))
                              setAssignErrors((prev) => ({ ...prev, [task.id]: '' }))
                            }}
                            disabled={!task.canAssign || staffLoading || isSaving}
                          >
                            <SelectTrigger className="h-8 text-xs flex-1 bg-background">
                              <SelectValue
                                placeholder={
                                  staffLoading ? 'Loading BOQ staff...' : 'Assign BOQ member'
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {staff.map((member) => (
                                <SelectItem key={member.id} value={member.id} className="text-xs">
                                  {member.fullName}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          {hasPendingChange && (
                            <Button
                              size="sm"
                              className="h-8 px-2.5 text-xs shrink-0"
                              disabled={isSaving}
                              onClick={() => void handleAssignBoq(task)}
                            >
                              {isSaving ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span className="ml-1">Save</span>
                            </Button>
                          )}
                        </div>

                        {!task.canAssign && (
                          <p className="text-[11px] text-muted-foreground">
                            Assignment unlocks after quotation approval or agreement confirmation.
                          </p>
                        )}
                        {assignErrors[task.id] && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">
                            {assignErrors[task.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Requisition Status & CTA */}
                  <div className="flex items-center justify-between lg:justify-end gap-4 border-t lg:border-t-0 pt-3 lg:pt-0 shrink-0">
                    <div className="lg:text-right">
                      <div className="flex items-center lg:justify-end gap-1.5">
                        <span className="text-xs text-muted-foreground">Requisition:</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold ${getRequisitionBadgeClass(
                            String(task.requisitionStatus),
                          )}`}
                        >
                          {String(task.requisitionStatus) === 'NOT_STARTED'
                            ? 'Not Started'
                            : task.requisitionStatus.replace(/_/g, ' ')}
                        </span>
                        {task.totalRequisitions > 1 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                            {task.totalRequisitions} Batches
                          </span>
                        )}
                      </div>
                      {task.requisitionItemCount > 0 && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {task.requisitionItemCount} items added
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/crm/boq/total-requisition/${task.id}`}
                        className="inline-flex items-center justify-center rounded-lg border border-[#1f363d]/30 bg-[#1f363d]/5 hover:bg-[#1f363d]/10 px-3.5 py-2 text-sm font-semibold text-foreground shadow-2xs transition-colors whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-4 h-4 mr-1.5 text-emerald-600" />
                        Total Requisition
                      </Link>
                      <Link
                        href={`/crm/boq/builder/${task.id}`}
                        className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90 transition-colors whitespace-nowrap"
                      >
                        {String(task.requisitionStatus) === 'NOT_STARTED'
                          ? 'Create Requisition'
                          : 'Edit Requisition'}
                        <ArrowRight className="w-4 h-4 ml-1.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
