'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Smartphone,
  RefreshCw,
  Search,
  Bell,
  BellOff,
  Clock,
  Wifi,
  WifiOff,
  UserCheck,
  AlertCircle,
  Activity,
  Building2,
  Filter,
  Layers,
  ChevronDown,
  ChevronUp,
  Tag,
} from 'lucide-react'

import { CrmPageHeader } from '@/components/crm/shared/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type DeviceToken = {
  id: string
  platform: string
  createdAt: string
  updatedAt: string
}

type MobileUser = {
  id: string
  fullName: string
  email: string
  phone: string
  roles: string[]
  departments: string[]
  primaryDepartment: string
  mobileStatus: 'ONLINE' | 'ACTIVE_TODAY' | 'OFFLINE' | 'NEVER'
  hasMobileRecord: boolean
  hasPushToken: boolean
  deviceTokensCount: number
  platform: string | null
  appVersion: string | null
  deviceModel: string | null
  lastMobileLoginAt: string | null
  lastMobileActiveAt: string | null
  deviceTokens: DeviceToken[]
}

type VersionBreakdownItem = {
  version: string
  count: number
  isLatest: boolean
}

type ApiResponse = {
  success: boolean
  stats: {
    totalUsers: number
    totalMobileUsers: number
    mobileOnlineNowCount: number
    activeTodayCount: number
    pushEnabledCount: number
    neverLoggedInCount: number
  }
  versionStats?: {
    latestVersion: string | null
    outdatedCount: number
    breakdown: VersionBreakdownItem[]
  }
  users: MobileUser[]
  refreshedAt: string
  error?: string
}

function timeAgo(d: string | null): string {
  if (!d) return 'Never'
  const diff = Date.now() - new Date(d).getTime()
  const s = Math.floor(diff / 1000)
  if (s < 45) return 'Just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const days = Math.floor(h / 24)
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days}d ago`
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function fullDate(d: string | null): string {
  if (!d) return ''
  return new Date(d).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  })
}

export default function MobileUsersPage() {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<ApiResponse | null>(null)
  const [search, setSearch] = useState('')
  const [selectedDept, setSelectedDept] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'ACTIVE_TODAY' | 'OFFLINE' | 'NEVER'>('ALL')
  const [platformFilter, setPlatformFilter] = useState<'ALL' | 'android' | 'ios'>('ALL')
  const [versionFilter, setVersionFilter] = useState<string>('ALL')
  const [viewMode, setViewMode] = useState<'DEPT' | 'VERSION' | 'FLAT'>('DEPT')
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const toggle = (dept: string) => setCollapsed(p => ({ ...p, [dept]: !p[dept] }))

  const load = useCallback(async (manual = false) => {
    manual ? setRefreshing(true) : setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/mobile-users', { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to load')
      // Reshape: only keep mobile-relevant stats
      setData({
        success: true,
        stats: {
          totalUsers: json.stats.totalUsers,
          totalMobileUsers: json.stats.totalMobileUsers,
          mobileOnlineNowCount: json.stats.mobileOnlineNowCount ?? 0,
          activeTodayCount: json.stats.activeTodayCount,
          pushEnabledCount: json.stats.pushEnabledCount,
          neverLoggedInCount: json.stats.neverLoggedInCount ?? json.stats.inactiveTodayCount ?? 0,
        },
        versionStats: json.versionStats,
        users: json.users,
        refreshedAt: json.refreshedAt,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error loading mobile data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void load()
    if (!autoRefresh) return
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(true) }, 30_000)
    return () => clearInterval(id)
  }, [load, autoRefresh])

  const deptList = useMemo(() => {
    if (!data?.users) return []
    const map = new Map<string, { total: number; online: number; mobile: number }>()
    data.users.forEach(u => {
      const depts = u.departments.length > 0 ? u.departments : ['Unassigned']
      depts.forEach(d => {
        const c = map.get(d) || { total: 0, online: 0, mobile: 0 }
        c.total += 1
        if (u.mobileStatus === 'ONLINE') c.online += 1
        if (u.hasMobileRecord) c.mobile += 1
        map.set(d, c)
      })
    })
    return [...map.entries()].map(([name, s]) => ({ name, ...s })).sort((a, b) => b.mobile - a.mobile)
  }, [data?.users])

  const filtered = useMemo(() => {
    if (!data?.users) return []
    return data.users.filter(u => {
      if (selectedDept !== 'ALL') {
        const depts = u.departments.length > 0 ? u.departments : ['Unassigned']
        if (!depts.includes(selectedDept)) return false
      }
      if (statusFilter !== 'ALL' && u.mobileStatus !== statusFilter) return false
      if (platformFilter !== 'ALL') {
        const p = (u.platform || '').toLowerCase()
        if (platformFilter === 'android' && !p.includes('android')) return false
        if (platformFilter === 'ios' && !p.includes('ios')) return false
      }
      if (versionFilter !== 'ALL') {
        const latestVersion = data?.versionStats?.latestVersion ?? null
        if (versionFilter === 'OUTDATED') {
          if (!u.hasMobileRecord) return false
          if (latestVersion && u.appVersion === latestVersion) return false
        } else if (versionFilter === 'Unknown') {
          if (!u.hasMobileRecord || Boolean(u.appVersion?.trim())) return false
        } else if ((u.appVersion?.trim() || '') !== versionFilter) {
          return false
        }
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        return u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.roles.some(r => r.toLowerCase().includes(q)) ||
          u.departments.some(d => d.toLowerCase().includes(q)) ||
          (u.deviceModel || '').toLowerCase().includes(q) ||
          (u.appVersion || '').toLowerCase().includes(q)
      }
      return true
    })
  }, [data?.users, data?.versionStats?.latestVersion, selectedDept, statusFilter, platformFilter, versionFilter, search])

  const grouped = useMemo(() => {
    const g: Record<string, MobileUser[]> = {}
    filtered.forEach(u => {
      const key = selectedDept !== 'ALL' ? selectedDept : (u.departments[0] || 'Unassigned')
      if (!g[key]) g[key] = []
      g[key].push(u)
    })
    return g
  }, [filtered, selectedDept])

  const groupedByVersion = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; isLatest: boolean; isNotInstalled: boolean; isUnknown: boolean; users: MobileUser[] }>()
    const latestVer = data?.versionStats?.latestVersion ?? null

    filtered.forEach(u => {
      const ver = u.appVersion?.trim() || ''
      let key: string
      let label: string
      let isLatest = false
      let isNotInstalled = false
      let isUnknown = false

      if (!u.hasMobileRecord) {
        key = '__NOT_INSTALLED__'
        label = 'Not Installed'
        isNotInstalled = true
      } else if (!ver) {
        key = '__UNKNOWN__'
        label = 'Old APK (No Version Reported)'
        isUnknown = true
      } else {
        key = ver
        label = `v${ver}`
        isLatest = latestVer !== null && ver === latestVer
      }

      const existing = groups.get(key)
      if (existing) {
        existing.users.push(u)
      } else {
        groups.set(key, { key, label, isLatest, isNotInstalled, isUnknown, users: [u] })
      }
    })

    // Order: Latest first, then known versions (using API breakdown order), then Unknown, then Not Installed
    const breakdownOrder = new Map<string, number>()
    data?.versionStats?.breakdown.forEach((b, idx) => breakdownOrder.set(b.version, idx))

    return [...groups.values()].sort((a, b) => {
      if (a.isNotInstalled !== b.isNotInstalled) return a.isNotInstalled ? 1 : -1
      if (a.isUnknown !== b.isUnknown) return a.isUnknown ? 1 : -1
      if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1
      const oa = breakdownOrder.get(a.key) ?? 999
      const ob = breakdownOrder.get(b.key) ?? 999
      if (oa !== ob) return oa - ob
      return b.key.localeCompare(a.key)
    })
  }, [filtered, data?.versionStats])

  const renderRow = (u: MobileUser) => {
    const initials = u.fullName.split(' ').slice(0, 2).map(n => n[0]?.toUpperCase()).join('')
    return (
      <tr key={u.id} className="hover:bg-muted/40 transition-colors">
        {/* User */}
        <td className="py-3 px-4">
          <div className="flex items-center gap-3">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 font-semibold text-xs">
              {initials || <UserCheck className="h-4 w-4" />}
              {u.mobileStatus === 'ONLINE' && (
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background animate-pulse" />
              )}
            </div>
            <div>
              <div className="font-semibold text-foreground text-xs sm:text-sm">{u.fullName}</div>
              <div className="text-[11px] text-muted-foreground">{u.email} • {u.phone}</div>
            </div>
          </div>
        </td>
        {/* Dept & Role */}
        <td className="py-3 px-3">
          <div className="flex flex-wrap gap-1 max-w-[180px]">
            {u.departments.map(d => (
              <Badge key={d} variant="secondary" className="text-[10px] px-1.5 py-0">{d}</Badge>
            ))}
            {u.roles.map(r => (
              <Badge key={r} variant="outline" className="text-[10px] px-1.5 py-0 font-normal">{r}</Badge>
            ))}
          </div>
        </td>
        {/* Mobile Status */}
        <td className="py-3 px-3">
          {u.mobileStatus === 'ONLINE' ? (
            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1.5 text-[11px]">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Online Now
            </Badge>
          ) : u.mobileStatus === 'ACTIVE_TODAY' ? (
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 gap-1 text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Active Today
            </Badge>
          ) : u.mobileStatus === 'OFFLINE' ? (
            <Badge variant="outline" className="text-muted-foreground gap-1 text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Offline
            </Badge>
          ) : (
            <Badge variant="ghost" className="text-muted-foreground/60 text-[11px]">Not Installed</Badge>
          )}
        </td>
        {/* Platform & Version */}
        <td className="py-3 px-3">
          {u.platform || u.appVersion || u.hasMobileRecord ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {u.platform && (
                <Badge variant="secondary" className="text-[10px] uppercase font-mono px-1.5 py-0">{u.platform}</Badge>
              )}
              {u.appVersion ? (
                data?.versionStats?.latestVersion && u.appVersion === data.versionStats.latestVersion ? (
                  <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-mono px-1.5 py-0">
                    v{u.appVersion}
                  </Badge>
                ) : (
                  <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[10px] font-mono px-1.5 py-0" title="Older app version">
                    v{u.appVersion}
                  </Badge>
                )
              ) : u.hasMobileRecord ? (
                <Badge variant="outline" className="text-muted-foreground/70 text-[10px] px-1.5 py-0">
                  No version
                </Badge>
              ) : null}
              {u.deviceModel && <span className="text-[10px] text-muted-foreground/70 max-w-[120px] truncate" title={u.deviceModel}>({u.deviceModel})</span>}
            </div>
          ) : <span className="text-muted-foreground/50 text-xs">—</span>}
        </td>
        {/* Last Active */}
        <td className="py-3 px-3">
          {u.lastMobileActiveAt ? (
            <div>
              <div className="font-medium text-foreground text-xs">{timeAgo(u.lastMobileActiveAt)}</div>
              <div className="text-[10px] text-muted-foreground">{fullDate(u.lastMobileActiveAt)}</div>
            </div>
          ) : <span className="text-muted-foreground/50 text-xs">Never</span>}
        </td>
        {/* Last Login */}
        <td className="py-3 px-3">
          {u.lastMobileLoginAt ? (
            <div>
              <div className="text-foreground text-xs">{timeAgo(u.lastMobileLoginAt)}</div>
              <div className="text-[10px] text-muted-foreground">{fullDate(u.lastMobileLoginAt)}</div>
            </div>
          ) : <span className="text-muted-foreground/50 text-xs">—</span>}
        </td>
        {/* Push */}
        <td className="py-3 px-4 text-center">
          {u.hasPushToken ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[11px] font-medium" title={`${u.deviceTokensCount} token(s)`}>
              <Bell className="h-3 w-3" /> Registered
            </div>
          ) : (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[11px]">
              <BellOff className="h-3 w-3" /> No Token
            </div>
          )}
        </td>
      </tr>
    )
  }

  const DeptTable = ({ users, deptName }: { users: MobileUser[]; deptName: string }) => {
    const onlineCount = users.filter(u => u.mobileStatus === 'ONLINE').length
    const mobileCount = users.filter(u => u.hasMobileRecord).length
    const isCollapsed = collapsed[deptName]
    return (
      <Card className="border-border/70 overflow-hidden shadow-sm w-full">
        <div
          onClick={() => toggle(deptName)}
          className="flex flex-wrap items-center justify-between px-4 py-3 bg-muted/30 border-b border-border/70 cursor-pointer hover:bg-muted/50 transition-colors select-none"
        >
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-600"><Building2 className="h-4 w-4" /></div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-foreground">{deptName}</span>
              <Badge variant="outline" className="text-xs font-normal">{users.length} member{users.length !== 1 ? 's' : ''}</Badge>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onlineCount > 0 ? (
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1.5 text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> {onlineCount} Mobile Online
              </Badge>
            ) : null}
            <span className="text-[11px] text-muted-foreground hidden sm:inline">📱 {mobileCount}/{users.length} installed</span>
            {isCollapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
          </div>
        </div>
        {!isCollapsed && (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/20 border-b border-border text-muted-foreground font-medium uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Mobile Status</th>
                  <th className="py-2.5 px-3">Platform & Version</th>
                  <th className="py-2.5 px-3">Last Active</th>
                  <th className="py-2.5 px-3">Last Login</th>
                  <th className="py-2.5 px-4 text-center">Push Notifications</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {users.map(renderRow)}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    )
  }

  return (
    <div className="min-h-screen bg-background w-full">
      <CrmPageHeader
        title="Mobile App Monitor"
        subtitle="Track mobile app installations, active sessions and push notification status"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setAutoRefresh(p => !p)} className="text-xs h-8">
              <Activity className={`mr-1.5 h-3.5 w-3.5 ${autoRefresh ? 'text-emerald-500 animate-pulse' : 'text-muted-foreground'}`} />
              Auto: {autoRefresh ? '30s' : 'Off'}
            </Button>
            <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5">
              <Button variant={viewMode === 'DEPT' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('DEPT')} className="text-xs h-7 px-2.5">
                <Building2 className="mr-1 h-3.5 w-3.5" /> By Dept
              </Button>
              <Button variant={viewMode === 'VERSION' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('VERSION')} className="text-xs h-7 px-2.5">
                <Tag className="mr-1 h-3.5 w-3.5" /> By Version
              </Button>
              <Button variant={viewMode === 'FLAT' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('FLAT')} className="text-xs h-7 px-2.5">
                <Layers className="mr-1 h-3.5 w-3.5" /> Flat
              </Button>
            </div>
            <Button variant="default" size="sm" onClick={() => void load(true)} disabled={refreshing} className="gap-2 text-xs h-8">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </div>
        }
      />

      <main className="w-full px-3 py-4 sm:px-6 sm:py-6 space-y-6">
        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-destructive flex items-center gap-3">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <div className="text-sm font-medium">{error}</div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 sm:gap-4 w-full">
          <Card className="border-border/60 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Mobile Installs</CardTitle>
              <Smartphone className="h-4 w-4 text-sky-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{loading ? '...' : data?.stats.totalMobileUsers ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">of {data?.stats.totalUsers ?? 0} total users</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/30 bg-emerald-500/[0.03] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                Mobile Online Now
              </CardTitle>
              <Wifi className="h-4 w-4 text-emerald-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">{loading ? '...' : data?.stats.mobileOnlineNowCount ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">Active in last 15 mins</p>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Today</CardTitle>
              <Clock className="h-4 w-4 text-amber-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{loading ? '...' : data?.stats.activeTodayCount ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">Active in last 24 hours</p>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Push Active</CardTitle>
              <Bell className="h-4 w-4 text-indigo-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{loading ? '...' : data?.stats.pushEnabledCount ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">Push tokens registered</p>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm col-span-2 sm:col-span-1">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Not Installed</CardTitle>
              <WifiOff className="h-4 w-4 text-slate-400" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-muted-foreground">{loading ? '...' : data?.stats.neverLoggedInCount ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">No mobile activity yet</p>
            </CardContent>
          </Card>
        </div>

        {/* Dept Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-border/60 scrollbar-none">
          <Button size="sm" variant={selectedDept === 'ALL' ? 'default' : 'outline'} className="h-8 text-xs rounded-lg shrink-0 gap-1.5" onClick={() => setSelectedDept('ALL')}>
            <Building2 className="h-3.5 w-3.5" /> All Departments
            <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 bg-background/40">{data?.users.length ?? 0}</Badge>
          </Button>
          {deptList.map(dept => (
            <Button key={dept.name} size="sm" variant={selectedDept === dept.name ? 'default' : 'outline'} className="h-8 text-xs rounded-lg shrink-0 gap-1.5" onClick={() => setSelectedDept(dept.name)}>
              {dept.name}
              {dept.online > 0 && <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />}
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-background/40">{dept.mobile}/{dept.total}</Badge>
            </Button>
          ))}
        </div>

        {/* Version Breakdown */}
        {data?.versionStats && data.versionStats.breakdown.length > 0 && (
          <Card className="border-border/60 shadow-sm">
            <CardContent className="p-3 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mr-1">
                  <Tag className="h-3.5 w-3.5 text-sky-500" /> App Versions:
                </span>
                <Button
                  size="sm"
                  variant={versionFilter === 'ALL' ? 'default' : 'outline'}
                  className="h-7 text-xs px-2.5 rounded-lg"
                  onClick={() => setVersionFilter('ALL')}
                >
                  All ({data.stats.totalMobileUsers})
                </Button>
                {data.versionStats.breakdown.map((v) => {
                  const active = versionFilter === v.version
                  const label = v.version === 'Unknown' ? 'Unknown' : `v${v.version}`
                  return (
                    <Button
                      key={v.version}
                      size="sm"
                      variant={active ? 'default' : 'outline'}
                      className={`h-7 text-xs px-2.5 rounded-lg gap-1.5 font-mono ${
                        !active && v.isLatest
                          ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10'
                          : !active && v.version !== 'Unknown'
                          ? 'border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/5 hover:bg-amber-500/10'
                          : ''
                      }`}
                      onClick={() => setVersionFilter(active ? 'ALL' : v.version)}
                    >
                      <span>{label}</span>
                      {v.isLatest && (
                        <span className="text-[10px] font-sans uppercase tracking-wide opacity-80">Latest</span>
                      )}
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-sans">
                        {v.count}
                      </Badge>
                    </Button>
                  )
                })}
                {data.versionStats.outdatedCount > 0 && (
                  <Button
                    size="sm"
                    variant={versionFilter === 'OUTDATED' ? 'default' : 'ghost'}
                    className="h-7 text-xs px-2.5 rounded-lg text-amber-600 dark:text-amber-400"
                    onClick={() => setVersionFilter(versionFilter === 'OUTDATED' ? 'ALL' : 'OUTDATED')}
                  >
                    Outdated ({data.versionStats.outdatedCount})
                  </Button>
                )}
              </div>
              {data.versionStats.latestVersion && (
                <div className="text-[11px] text-muted-foreground">
                  Latest detected: <span className="font-mono font-semibold text-foreground">v{data.versionStats.latestVersion}</span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1 mr-1"><Filter className="h-3 w-3" /> Status:</span>
            {(['ALL', 'ONLINE', 'ACTIVE_TODAY', 'OFFLINE', 'NEVER'] as const).map(s => (
              <Button key={s} size="sm" variant={statusFilter === s ? 'default' : 'ghost'} className="h-7 text-xs px-2.5 rounded-lg" onClick={() => setStatusFilter(s)}>
                {s === 'ALL' ? 'All' : s === 'ONLINE' ? '🟢 Online' : s === 'ACTIVE_TODAY' ? '🟡 Today' : s === 'OFFLINE' ? '⚪ Offline' : 'Not Installed'}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <select value={platformFilter} onChange={e => setPlatformFilter(e.target.value as 'ALL' | 'android' | 'ios')} className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary">
              <option value="ALL">All Platforms</option>
              <option value="android">Android Only</option>
              <option value="ios">iOS Only</option>
            </select>
            <select value={versionFilter} onChange={e => setVersionFilter(e.target.value)} className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary">
              <option value="ALL">All Versions</option>
              {data?.versionStats?.latestVersion && (
                <option value="OUTDATED">Outdated / Not Latest</option>
              )}
              {data?.versionStats?.breakdown.map(v => (
                <option key={v.version} value={v.version}>
                  {v.version === 'Unknown' ? 'Unknown Version' : `v${v.version}${v.isLatest ? ' (Latest)' : ''}`} ({v.count})
                </option>
              ))}
            </select>
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input type="text" placeholder="Search name, phone, version..." value={search} onChange={e => setSearch(e.target.value)} className="h-8 pl-8 text-xs rounded-lg" />
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <Card className="p-12 text-center text-muted-foreground shadow-sm">
            <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-primary" />
            Loading mobile users...
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="p-12 text-center text-muted-foreground shadow-sm">
            <Smartphone className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
            No users match the selected filters.
          </Card>
        ) : viewMode === 'DEPT' ? (
          <div className="space-y-5 w-full">
            {Object.entries(grouped).map(([dept, users]) => (
              <DeptTable key={dept} deptName={dept} users={users} />
            ))}
          </div>
        ) : viewMode === 'VERSION' ? (
          <div className="space-y-5 w-full">
            {groupedByVersion.map((group) => {
              const collapseKey = `ver:${group.key}`
              const isCollapsed = collapsed[collapseKey]
              const onlineCount = group.users.filter(u => u.mobileStatus === 'ONLINE').length
              return (
                <Card key={group.key} className="border-border/70 overflow-hidden shadow-sm w-full">
                  <div
                    onClick={() => toggle(collapseKey)}
                    className="flex flex-wrap items-center justify-between px-4 py-3 bg-muted/30 border-b border-border/70 cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`p-1.5 rounded-lg ${
                        group.isLatest
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : group.isNotInstalled
                          ? 'bg-slate-500/10 text-slate-500'
                          : 'bg-amber-500/10 text-amber-600'
                      }`}>
                        <Tag className="h-4 w-4" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-foreground font-mono">{group.label}</span>
                        {group.isLatest && (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px]">
                            Latest
                          </Badge>
                        )}
                        {!group.isLatest && !group.isNotInstalled && (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[10px]">
                            Outdated
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-xs font-normal">
                          {group.users.length} user{group.users.length !== 1 ? 's' : ''}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {onlineCount > 0 && (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1.5 text-[11px]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> {onlineCount} Online
                        </Badge>
                      )}
                      {isCollapsed ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronUp className="h-4 w-4 text-muted-foreground" />}
                    </div>
                  </div>
                  {!isCollapsed && (
                    <div className="overflow-x-auto w-full">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/20 border-b border-border text-muted-foreground font-medium uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="py-2.5 px-4">User</th>
                            <th className="py-2.5 px-3">Department / Role</th>
                            <th className="py-2.5 px-3">Mobile Status</th>
                            <th className="py-2.5 px-3">Platform & Version</th>
                            <th className="py-2.5 px-3">Last Active</th>
                            <th className="py-2.5 px-3">Last Login</th>
                            <th className="py-2.5 px-4 text-center">Push Notifications</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {group.users.map(renderRow)}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        ) : (
          <Card className="border-border/60 overflow-hidden shadow-sm w-full">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground font-medium uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-3">Department / Role</th>
                    <th className="py-3 px-3">Mobile Status</th>
                    <th className="py-3 px-3">Platform & Version</th>
                    <th className="py-3 px-3">Last Active</th>
                    <th className="py-3 px-3">Last Login</th>
                    <th className="py-3 px-4 text-center">Push Notifications</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filtered.map(renderRow)}
                </tbody>
              </table>
            </div>
            {data?.refreshedAt && (
              <div className="bg-muted/20 border-t border-border px-4 py-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <div>Showing {filtered.length} of {data.users.length} users</div>
                <div>Updated: {new Date(data.refreshedAt).toLocaleTimeString()}</div>
              </div>
            )}
          </Card>
        )}
      </main>
    </div>
  )
}
