'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import {
  HardHat,
  MapPin,
  Phone,
  Search,
  RefreshCw,
  Loader2,
  UserCheck,
  UserPlus,
  Building2,
  Zap,
  Check,
  Users,
  Truck,
  ShoppingCart,
  Calendar,
  AlertTriangle,
} from 'lucide-react'
import { CrmPageHeader } from '@/components/crm/shared/page-header'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/sonner'

type TeamUser = {
  id: string
  fullName: string
  email: string
  phone: string | null
  activeProjectsCount?: number
}

type SiteWorkProject = {
  id: string
  name: string
  location: string | null
  phone: string | null
  stage: string
  subStatus: string | null
  agreementType: string | null
  agreementValue: number | null
  agreementSqft: number | null
  budget: number | null
  created_at: string
  updated_at: string
  isSiteWorkActive: boolean
  siteWorkStartedAt: string | null
  assignedProjectCoordinator: { id: string; fullName: string } | null
  assignedSrCrm: { id: string; fullName: string } | null
  assignedSiteEngineers: TeamUser[]
  assignedElectricEngineers: TeamUser[]
  assignedElectricians: TeamUser[]
  deliveriesSummary: {
    total: number
    issues: number
    latestDate: string | null
  }
  linkedTempProjects?: Array<{
    id: string
    projectName: string
    clientName: string
    linkedAt: string | null
  }>
  purchasedSummary: {
    totalPOs: number
    totalAmount: number
  }
}

type SummaryStats = {
  totalProjects: number
  activeSiteWorkCount: number
  inExecutionCount: number
  unassignedElectricEngineerCount: number
}

function formatCurrency(val: number | null | undefined) {
  if (!val) return '৳ 0'
  return `৳ ${Number(val).toLocaleString('en-BD')}`
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default function AdminSiteWorkListPage() {
  const [projects, setProjects] = useState<SiteWorkProject[]>([])
  const [electricEngineers, setElectricEngineers] = useState<TeamUser[]>([])
  const [summary, setSummary] = useState<SummaryStats>({
    totalProjects: 0,
    activeSiteWorkCount: 0,
    inExecutionCount: 0,
    unassignedElectricEngineerCount: 0,
  })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<
    'ALL' | 'ACTIVE' | 'SITE_EXECUTION' | 'NEEDS_EE'
  >('ALL')

  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<SiteWorkProject | null>(null)
  const [selectedEEIds, setSelectedEEIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const fetchSiteWorkList = useCallback(async () => {
    try {
      setRefreshing(true)
      const res = await fetch('/api/admin/site-work-list', { cache: 'no-store' })
      const json = await res.json()
      if (!json.success) {
        throw new Error(json.error || 'Failed to load Site Work List')
      }
      setProjects(json.data.projects || [])
      setElectricEngineers(json.data.electricEngineers || [])
      if (json.data.summary) {
        setSummary(json.data.summary)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load Site Work List')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchSiteWorkList()
  }, [fetchSiteWorkList])

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.location && p.location.toLowerCase().includes(q)) ||
        (p.phone && p.phone.includes(q)) ||
        (p.assignedProjectCoordinator &&
          p.assignedProjectCoordinator.fullName.toLowerCase().includes(q)) ||
        p.assignedSiteEngineers.some((se) => se.fullName.toLowerCase().includes(q)) ||
        p.assignedElectricEngineers.some((ee) => ee.fullName.toLowerCase().includes(q)) ||
        p.assignedElectricians.some((el) => el.fullName.toLowerCase().includes(q))

      if (!matchesSearch) return false

      if (filterMode === 'ACTIVE') return p.isSiteWorkActive
      if (filterMode === 'SITE_EXECUTION') return p.stage === 'SITE_EXECUTION'
      if (filterMode === 'NEEDS_EE') return p.assignedElectricEngineers.length === 0
      return true
    })
  }, [projects, search, filterMode])

  const handleOpenAssignEE = (project: SiteWorkProject) => {
    setSelectedProject(project)
    setSelectedEEIds(project.assignedElectricEngineers.map((e) => e.id))
    setAssignModalOpen(true)
  }

  const toggleEESelection = (userId: string) => {
    setSelectedEEIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    )
  }

  const handleSaveEE = async () => {
    if (!selectedProject) return
    setSaving(true)
    try {
      const res = await fetch(`/api/lead/${selectedProject.id}/electric-engineers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedEEIds }),
      })
      const json = await res.json()
      if (!json.success) {
        throw new Error(json.error || 'Failed to update Electric Engineers')
      }
      toast.success(json.message || 'Electric Engineers updated successfully')
      setAssignModalOpen(false)
      await fetchSiteWorkList()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update Electric Engineers')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col min-h-screen">
      <CrmPageHeader
        title="Site Work List"
        subtitle="Started site-work leads visible to Project Coordinators, with execution team & Electric Engineer coverage."
      />

      <div className="flex-1 w-full p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Admin</span>
            <span>/</span>
            <span>Production</span>
            <span>/</span>
            <span className="text-foreground font-medium">Site Work List</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchSiteWorkList}
            disabled={refreshing}
            className="text-xs gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card
            onClick={() => setFilterMode('ALL')}
            className={`p-4 border-border transition cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500/50'
                : 'bg-card hover:border-blue-500/40'
            }`}
          >
            <div className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">
              Total Site Work
            </div>
            <div className="text-2xl font-bold mt-1 text-foreground">
              {summary.totalProjects}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Started PC site projects
            </div>
          </Card>

          <Card
            onClick={() => setFilterMode('ACTIVE')}
            className={`p-4 border-border transition cursor-pointer ${
              filterMode === 'ACTIVE'
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500/50'
                : 'bg-card hover:border-emerald-500/40'
            }`}
          >
            <div className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">
              Active Site Work
            </div>
            <div className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
              {summary.activeSiteWorkCount}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Site work active flag
            </div>
          </Card>

          <Card
            onClick={() => setFilterMode('SITE_EXECUTION')}
            className={`p-4 border-border transition cursor-pointer ${
              filterMode === 'SITE_EXECUTION'
                ? 'bg-purple-50/70 dark:bg-purple-950/30 border-purple-500/50'
                : 'bg-card hover:border-purple-500/40'
            }`}
          >
            <div className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">
              In Site Execution
            </div>
            <div className="text-2xl font-bold mt-1 text-purple-600 dark:text-purple-400">
              {summary.inExecutionCount}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Execution stage
            </div>
          </Card>

          <Card
            onClick={() => setFilterMode('NEEDS_EE')}
            className={`p-4 border-border transition cursor-pointer ${
              filterMode === 'NEEDS_EE'
                ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-500/50'
                : 'bg-card hover:border-amber-500/40'
            }`}
          >
            <div className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">
              Needs Electric Engineer
            </div>
            <div className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
              {summary.unassignedElectricEngineerCount}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              Unassigned sites
            </div>
          </Card>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-card p-3 rounded-xl border">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search by project, address, PC, site engineer, electric engineer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            {(
              [
                { key: 'ALL', label: `All (${projects.length})` },
                { key: 'ACTIVE', label: `Active (${summary.activeSiteWorkCount})` },
                { key: 'SITE_EXECUTION', label: `Execution (${summary.inExecutionCount})` },
                {
                  key: 'NEEDS_EE',
                  label: `Needs Electric Eng (${summary.unassignedElectricEngineerCount})`,
                },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.key}
                variant={filterMode === tab.key ? 'secondary' : 'ghost'}
                size="sm"
                className="text-xs h-8"
                onClick={() => setFilterMode(tab.key)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Project List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Loading site work projects...</p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <Card className="p-12 text-center border-dashed">
            <Building2 className="w-12 h-12 mx-auto text-muted-foreground/40 mb-3" />
            <h3 className="text-base font-semibold text-foreground">
              No site work projects found
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              {search
                ? 'No projects matched your search or filter.'
                : 'No projects have started site work yet.'}
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProjects.map((p) => {
              const hasEE = p.assignedElectricEngineers.length > 0
              return (
                <Card
                  key={p.id}
                  className="flex flex-col justify-between border-border hover:border-primary/40 transition-all shadow-xs"
                >
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/10">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <h3 className="font-bold text-base text-foreground truncate">
                          {p.name}
                        </h3>
                        {p.location && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{p.location}</span>
                          </div>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[10px] shrink-0 uppercase font-semibold tracking-wider bg-background"
                      >
                        {p.stage.replace(/_/g, ' ')}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground pt-1.5">
                      {p.phone && (
                        <span className="flex items-center gap-1 font-mono">
                          <Phone className="w-3 h-3" />
                          {p.phone}
                        </span>
                      )}
                      {p.agreementValue ? (
                        <span className="font-medium text-foreground">
                          {formatCurrency(p.agreementValue)}
                        </span>
                      ) : null}
                      {p.siteWorkStartedAt && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Started {formatDate(p.siteWorkStartedAt)}
                        </span>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      {/* Electric Engineers */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5 text-amber-500" />
                            Electric Engineer
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenAssignEE(p)}
                            className="h-6 px-2 text-[11px] font-medium gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            {hasEE ? 'Manage' : 'Assign'}
                          </Button>
                        </div>

                        {hasEE ? (
                          <div className="flex flex-wrap gap-1.5">
                            {p.assignedElectricEngineers.map((ee) => (
                              <Badge
                                key={ee.id}
                                variant="secondary"
                                className="text-[11px] py-0.5 px-2 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 border border-amber-300/70 dark:border-amber-800 flex items-center gap-1"
                              >
                                <UserCheck className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span>{ee.fullName}</span>
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 p-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>No Electric Engineer assigned</span>
                          </div>
                        )}
                      </div>

                      {/* Coordinator, Site Engineer, Electricians, Deliveries */}
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg border border-border/60 bg-background/60 p-2 space-y-0.5">
                          <div className="text-muted-foreground flex items-center gap-1">
                            <Users className="w-3 h-3 text-indigo-500" />
                            <span>Project Coordinator</span>
                          </div>
                          <div className="font-medium text-foreground truncate">
                            {p.assignedProjectCoordinator?.fullName ?? 'Unassigned'}
                          </div>
                        </div>

                        <div className="rounded-lg border border-border/60 bg-background/60 p-2 space-y-0.5">
                          <div className="text-muted-foreground flex items-center gap-1">
                            <HardHat className="w-3 h-3 text-blue-500" />
                            <span>Site Engineer</span>
                          </div>
                          <div className="font-medium text-foreground truncate">
                            {p.assignedSiteEngineers.length > 0
                              ? p.assignedSiteEngineers.map((se) => se.fullName).join(', ')
                              : 'Unassigned'}
                          </div>
                        </div>

                        <div className="rounded-lg border border-border/60 bg-background/60 p-2 space-y-0.5">
                          <div className="text-muted-foreground flex items-center gap-1">
                            <Zap className="w-3 h-3 text-yellow-500" />
                            <span>Electricians</span>
                          </div>
                          <div className="font-medium text-foreground truncate">
                            {p.assignedElectricians.length > 0
                              ? p.assignedElectricians.map((el) => el.fullName).join(', ')
                              : 'Unassigned'}
                          </div>
                        </div>

                        <div className="rounded-lg border border-border/60 bg-background/60 p-2 space-y-0.5">
                          <div className="text-muted-foreground flex items-center gap-1">
                            <Truck className="w-3 h-3 text-emerald-500" />
                            <span>Deliveries / POs</span>
                          </div>
                          <div className="font-medium text-foreground flex items-center gap-2">
                            <span>{p.deliveriesSummary.total} deliveries</span>
                            <span className="text-muted-foreground">•</span>
                            <span className="flex items-center gap-0.5">
                              <ShoppingCart className="w-3 h-3 text-muted-foreground" />
                              {p.purchasedSummary.totalPOs}
                            </span>
                          </div>
                        </div>
                      </div>

                      {p.linkedTempProjects && p.linkedTempProjects.length > 0 && (
                        <div className="rounded-lg border border-blue-200/80 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 p-2 space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                            Connected Accounts Projects ({p.linkedTempProjects.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {p.linkedTempProjects.map((tp) => (
                              <Badge
                                key={tp.id}
                                variant="secondary"
                                className="text-[10px] py-0 px-1.5 bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200"
                              >
                                {tp.projectName} ({tp.clientName})
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Footer Actions */}
                    <div className="pt-2 border-t border-border/50 flex items-center gap-2">
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs gap-1.5 flex-1"
                      >
                        <Link href={`/electric-engineer/requisition?leadId=${p.id}`}>
                          <Zap className="w-3.5 h-3.5 text-yellow-500" />
                          Electrical Requisition
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>

      {/* Assign Electric Engineer Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Zap className="w-5 h-5 text-amber-500" />
              Assign Electric Engineer
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select Electric Engineers for{' '}
              <strong className="text-foreground">{selectedProject?.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {electricEngineers.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground border rounded-lg">
                No active users found in the ELECTRIC_ENGINEER department.
              </div>
            ) : (
              <div className="space-y-1 max-h-60 overflow-y-auto border rounded-lg p-2 divide-y">
                {electricEngineers.map((ee) => {
                  const isSelected = selectedEEIds.includes(ee.id)
                  return (
                    <div
                      key={ee.id}
                      onClick={() => toggleEESelection(ee.id)}
                      className={`flex items-center justify-between p-2 rounded cursor-pointer transition text-xs ${
                        isSelected
                          ? 'bg-amber-50/90 dark:bg-amber-950/40'
                          : 'hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center transition ${
                            isSelected
                              ? 'bg-amber-500 border-amber-500 text-black'
                              : 'border-input'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                        <div>
                          <div className="font-semibold text-foreground">{ee.fullName}</div>
                          <div className="text-[11px] text-muted-foreground">{ee.email}</div>
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        {ee.activeProjectsCount ? `${ee.activeProjectsCount} sites` : 'Available'}
                      </Badge>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter className="flex sm:justify-between items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAssignModalOpen(false)}
              disabled={saving}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveEE}
              disabled={saving}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Assignments'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
