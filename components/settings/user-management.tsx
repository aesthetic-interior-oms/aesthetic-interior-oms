'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  AlertTriangle,
  ArrowRightLeft,
  Building2,
  GripVertical,
  Mail,
  Pencil,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users2,
  UserX,
} from 'lucide-react'
import { toast } from 'sonner'
import { VISIT_TEAM_CO_LEADER_ROLE, VISIT_TEAM_LEADER_ROLE } from '@/lib/visit-team-roles'
import { JR_ARCHITECT_CO_LEADER_ROLE, JR_ARCHITECT_LEADER_ROLE } from '@/lib/jr-architecture-roles'
import { BOQ_TEAM_LEADER_ROLE, BOQ_TEAM_MEMBER_ROLE } from '@/lib/boq-roles'
import { PROCUREMENT_TEAM_LEADER_ROLE, PROCUREMENT_TEAM_MEMBER_ROLE } from '@/lib/procurement-roles'

type UserApiItem = {
  id: string
  fullName: string
  email: string
  isActive: boolean
  userRoles?: Array<{
    role?: {
      id?: string
      name?: string
    } | null
  }>
  approvedBy?: {
    id: string
    fullName: string
  } | null
}

type AdminUserApiItem = {
  id: string
  fullName: string
  email: string
  isActive: boolean
  created_at?: string
  userDepartments?: Array<{
    department?: {
      id?: string
      name?: string
    } | null
  }>
  approvedBy?: {
    id: string
    fullName: string
  } | null
}

type DepartmentApiItem = {
  id: string
  name: string
  description?: string | null
}
type DepartmentsResponse = {
  success?: boolean
  data?: DepartmentApiItem[]
  error?: string
}

type DepartmentCreateResponse = {
  success?: boolean
  data?: DepartmentApiItem
  error?: string
  message?: string
}

type DepartmentUsersResponse = {
  success?: boolean
  data?: {
    users?: UserApiItem[]
  }
  error?: string
}

type DeleteUserResponse = {
  success?: boolean
  error?: string
}

type LeadershipRole = 'LEADER' | 'CO_LEADER' | 'MEMBER'

type DepartmentLeadershipConfig = {
  departmentName: string
  leaderRoleName: string
  coLeaderRoleName?: string
  memberRoleName?: string
  showCoLeader?: boolean
}

export function UserManagement() {
  const [departments, setDepartments] = useState<
    Array<{ key: string; name: string; users: UserApiItem[] }>
  >([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({})
  const [pendingUsers, setPendingUsers] = useState<AdminUserApiItem[]>([])
  const [approvalDepartmentByUser, setApprovalDepartmentByUser] = useState<Record<string, string>>({})
  const [openApproveByUser, setOpenApproveByUser] = useState<Record<string, boolean>>({})
  const [approvingIds, setApprovingIds] = useState<Record<string, boolean>>({})
  const [newDepartmentName, setNewDepartmentName] = useState('')
  const [newDepartmentDescription, setNewDepartmentDescription] = useState('')
  const [creatingDepartment, setCreatingDepartment] = useState(false)
  const [isDepartmentDialogOpen, setIsDepartmentDialogOpen] = useState(false)
  const [isAccountRequestsDialogOpen, setIsAccountRequestsDialogOpen] = useState(false)
  const [updatingVisitTeamRoleByUser, setUpdatingVisitTeamRoleByUser] = useState<Record<string, boolean>>({})
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserApiItem | null>(null)
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null)
  const [deleteDeptTarget, setDeleteDeptTarget] = useState<{
    key: string
    name: string
    users: UserApiItem[]
  } | null>(null)
  const [confirmDeptName, setConfirmDeptName] = useState('')
  const [deletingDept, setDeletingDept] = useState(false)
  const [deleteDeptError, setDeleteDeptError] = useState<string | null>(null)

  // Rename user state
  const [editNameUser, setEditNameUser] = useState<UserApiItem | null>(null)
  const [editNameValue, setEditNameValue] = useState('')
  const [savingName, setSavingName] = useState(false)

  // Drag-and-drop & 2-step department transfer state
  const [draggedUser, setDraggedUser] = useState<{
    user: UserApiItem
    sourceDeptKey: string
    sourceDeptName: string
  } | null>(null)
  const [dragOverDeptKey, setDragOverDeptKey] = useState<string | null>(null)
  const [movePickerTarget, setMovePickerTarget] = useState<{
    user: UserApiItem
    fromDeptKey: string
    fromDeptName: string
  } | null>(null)
  const [movePickerDeptKey, setMovePickerDeptKey] = useState('')
  const [moveDeptTarget, setMoveDeptTarget] = useState<{
    user: UserApiItem
    fromDeptKey: string
    fromDeptName: string
    toDeptKey: string
    toDeptName: string
  } | null>(null)
  const [moveStep, setMoveStep] = useState<1 | 2>(1)
  const [moveConfirmText, setMoveConfirmText] = useState('')
  const [movingUser, setMovingUser] = useState(false)

  const deleteDepartmentAndUsers = async () => {
    if (!deleteDeptTarget || confirmDeptName.trim() !== deleteDeptTarget.name.trim()) return
    setDeletingDept(true)
    setDeleteDeptError(null)
    try {
      const res = await fetch(`/api/department?id=${deleteDeptTarget.key}&deleteUsers=true`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to remove department and users')
      toast.success(json.message || `Department "${deleteDeptTarget.name}" and users removed successfully`)
      const deletedKey = deleteDeptTarget.key
      setDepartments((prev) => prev.filter((d) => d.key !== deletedKey))
      setDeleteDeptTarget(null)
      setConfirmDeptName('')
      await loadData()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error deleting department and users'
      setDeleteDeptError(message)
      toast.error(message)
    } finally {
      setDeletingDept(false)
    }
  }

  const handleSaveUserName = async () => {
    if (!editNameUser) return
    const trimmed = editNameValue.trim()
    if (!trimmed) {
      toast.error('Name cannot be empty.')
      return
    }
    setSavingName(true)
    try {
      const res = await fetch(`/api/user/${editNameUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: trimmed }),
      })
      const payload = (await res.json()) as { error?: string }
      if (!res.ok) {
        throw new Error(payload.error || 'Failed to update user name')
      }
      toast.success(`Updated user name to "${trimmed}".`)
      setEditNameUser(null)
      setEditNameValue('')
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update user name')
    } finally {
      setSavingName(false)
    }
  }

  const openMoveConfirmation = (
    user: UserApiItem,
    fromDeptKey: string,
    fromDeptName: string,
    toDeptKey: string,
    toDeptName: string,
  ) => {
    if (fromDeptKey === toDeptKey) return
    setMoveDeptTarget({ user, fromDeptKey, fromDeptName, toDeptKey, toDeptName })
    setMoveStep(1)
    setMoveConfirmText('')
  }

  const handleConfirmDepartmentMove = async () => {
    if (!moveDeptTarget) return
    if (moveStep !== 2 || moveConfirmText.trim() !== moveDeptTarget.toDeptName.trim()) return
    setMovingUser(true)
    try {
      const res = await fetch(`/api/user/${moveDeptTarget.user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentNames: [moveDeptTarget.toDeptName],
          roleNames: [],
        }),
      })
      const payload = (await res.json()) as { error?: string }
      if (!res.ok) {
        throw new Error(payload.error || 'Failed to move user to new department')
      }
      toast.success(
        `${moveDeptTarget.user.fullName} moved from ${moveDeptTarget.fromDeptName} to ${moveDeptTarget.toDeptName}.`,
      )
      setMoveDeptTarget(null)
      setMoveStep(1)
      setMoveConfirmText('')
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to move user to new department')
    } finally {
      setMovingUser(false)
    }
  }

  const loadData = useCallback(async () => {
    setLoading(true)
    setStatusError(null)
    try {
      const departmentsResponse = await fetch('/api/department', { cache: 'no-store' })

      const departmentsPayload = (await departmentsResponse.json()) as DepartmentsResponse
      if (!departmentsResponse.ok || !departmentsPayload.success || !Array.isArray(departmentsPayload.data)) {
        throw new Error(departmentsPayload.error ?? 'Failed to load departments')
      }

      const departmentRows = departmentsPayload.data
      const usersResponse = await fetch('/api/user', { cache: 'no-store' })
      const usersPayload = (await usersResponse.json()) as AdminUserApiItem[] | { error?: string }
      if (!usersResponse.ok || !Array.isArray(usersPayload)) {
        const message =
          typeof usersPayload === 'object' && usersPayload !== null && 'error' in usersPayload
            ? usersPayload.error
            : 'Failed to load users'
        throw new Error(message || 'Failed to load users')
      }

      const pending = usersPayload.filter((user) => {
        const departments = Array.isArray(user.userDepartments) ? user.userDepartments : []
        return departments.length === 0 && user.isActive
      })
      setPendingUsers(pending)

      const usersByDepartment = await Promise.all(
        departmentRows.map(async (department) => {
          const response = await fetch(`/api/department/${department.id}/users`, { cache: 'no-store' })
          const payload = (await response.json()) as DepartmentUsersResponse
          if (!response.ok || !payload.success) {
            throw new Error(payload.error ?? `Failed to load users for ${department.name}`)
          }

          return {
            key: department.id,
            name: department.name,
            users: Array.isArray(payload.data?.users) ? payload.data.users : [],
          }
        }),
      )

      setDepartments(usersByDepartment)
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Failed to load user/department data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const departmentSections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return departments.map((department) => {
      const sectionUsers = department.users.filter((user) => {
        return (
          query.length === 0 ||
          user.fullName.toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query)
        )
      })

      return {
        key: department.key,
        name: department.name,
        users: sectionUsers,
      }
    })
  }, [departments, searchQuery])

  const summary = useMemo(() => {
    const allUsers = departmentSections.flatMap((section) => section.users)
    const uniqueUsers = Array.from(new Map(allUsers.map((user) => [user.id, user])).values())
    const active = uniqueUsers.filter((user) => user.isActive).length
    return {
      totalDepartments: departmentSections.length,
      totalUsers: uniqueUsers.length,
      activeUsers: active,
      inactiveUsers: uniqueUsers.length - active,
    }
  }, [departmentSections])

  const getInitials = (name: string) => {
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (parts.length === 0) return 'U'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }

  const getLastName = (fullName: string) => {
    const parts = fullName.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return fullName
    return parts[parts.length - 1]
  }

  const getUserRoleNames = (user: UserApiItem) =>
    (user.userRoles ?? [])
      .map((item) => item?.role?.name)
      .filter((name): name is string => Boolean(name))

  const toDepartmentToken = (departmentName: string) => {
    const normalized = departmentName.trim().toUpperCase().replace(/\s+/g, '_')
    return normalized
  }

  const getDepartmentLeadershipConfig = (departmentName: string): DepartmentLeadershipConfig | null => {
    const normalized = toDepartmentToken(departmentName)
    if (normalized === 'VISIT_TEAM') {
      return {
        departmentName: 'VISIT_TEAM',
        leaderRoleName: VISIT_TEAM_LEADER_ROLE,
        coLeaderRoleName: VISIT_TEAM_CO_LEADER_ROLE,
      }
    }
    if (normalized === 'JR_ARCHITECT') {
      return {
        departmentName: 'JR_ARCHITECT',
        leaderRoleName: JR_ARCHITECT_LEADER_ROLE,
        coLeaderRoleName: JR_ARCHITECT_CO_LEADER_ROLE,
      }
    }
    if (normalized === 'BOQ') {
      return {
        departmentName: 'BOQ',
        leaderRoleName: BOQ_TEAM_LEADER_ROLE,
        memberRoleName: BOQ_TEAM_MEMBER_ROLE,
        showCoLeader: false,
      }
    }
    if (normalized === 'PROCUREMENT') {
      return { departmentName: 'PROCUREMENT', leaderRoleName: PROCUREMENT_TEAM_LEADER_ROLE, memberRoleName: PROCUREMENT_TEAM_MEMBER_ROLE, showCoLeader: false }
    }
    return null
  }

  const getDepartmentLeadershipRole = (
    user: UserApiItem,
    config: DepartmentLeadershipConfig,
  ): LeadershipRole => {
    const roleNames = new Set(getUserRoleNames(user).map((name) => name.toUpperCase().replace(/\s+/g, '_')))
    if (roleNames.has(config.leaderRoleName)) return 'LEADER'
    if (config.coLeaderRoleName && roleNames.has(config.coLeaderRoleName)) return 'CO_LEADER'
    return 'MEMBER'
  }

  const leadershipRoleLabel = (role: LeadershipRole) => {
    if (role === 'LEADER') return 'Leader'
    if (role === 'CO_LEADER') return 'Co-Leader'
    return 'Member'
  }

  const toggleUserStatus = async (user: UserApiItem) => {
    setStatusMessage(null)
    setStatusError(null)
    setTogglingIds((prev) => ({ ...prev, [user.id]: true }))

    try {
      const response = await fetch(`/api/user/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !user.isActive }),
      })

      const payload = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error ?? 'Failed to update user status')
      }

      setDepartments((prev) =>
        prev.map((item) =>
          item.users.some((sectionUser) => sectionUser.id === user.id)
            ? {
                ...item,
                users: item.users.map((sectionUser) =>
                  sectionUser.id === user.id
                    ? { ...sectionUser, isActive: !user.isActive }
                    : sectionUser,
                ),
              }
            : item,
        ),
      )
      setStatusMessage(
        `${user.fullName} is now ${user.isActive ? 'inactive' : 'active'}.`,
      )
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Failed to update user status')
    } finally {
      setTogglingIds((prev) => ({ ...prev, [user.id]: false }))
    }
  }

  const updateDepartmentLeadershipRole = async (
    sectionKey: string,
    user: UserApiItem,
    nextRole: LeadershipRole,
    config: DepartmentLeadershipConfig,
  ) => {
    setStatusMessage(null)
    setStatusError(null)
    setUpdatingVisitTeamRoleByUser((prev) => ({ ...prev, [user.id]: true }))
    try {
      const existingRoleNames = getUserRoleNames(user)
      const preservedRoleNames = existingRoleNames.filter((roleName) => {
        const upper = roleName.toUpperCase().replace(/\s+/g, '_')
        return (
          upper !== config.leaderRoleName &&
          upper !== config.coLeaderRoleName &&
          upper !== config.memberRoleName
        )
      })

      const nextRoleNames = [...preservedRoleNames]
      if (nextRole === 'LEADER') nextRoleNames.push(config.leaderRoleName)
      if (nextRole === 'CO_LEADER' && config.coLeaderRoleName) nextRoleNames.push(config.coLeaderRoleName)
      if (nextRole === 'MEMBER' && config.memberRoleName) nextRoleNames.push(config.memberRoleName)

      const response = await fetch(`/api/user/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleNames: nextRoleNames }),
      })
      const payload = (await response.json()) as { error?: string; userRoles?: UserApiItem['userRoles'] }
      if (!response.ok) {
        throw new Error(payload.error ?? `Failed to update role for ${user.fullName}`)
      }

      setDepartments((prev) =>
        prev.map((section) =>
          section.key !== sectionKey
            ? section
            : {
                ...section,
                users: section.users.map((sectionUser) =>
                  sectionUser.id === user.id
                    ? {
                        ...sectionUser,
                        userRoles: Array.isArray(payload.userRoles)
                          ? payload.userRoles
                          : sectionUser.userRoles,
                      }
                    : sectionUser,
                ),
              },
        ),
      )
      setStatusMessage(
        `${user.fullName} is now ${nextRole === 'MEMBER' ? 'a member' : nextRole === 'LEADER' ? 'a leader' : 'a co-leader'} in ${config.departmentName}.`,
      )
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Failed to update department leadership role')
    } finally {
      setUpdatingVisitTeamRoleByUser((prev) => ({ ...prev, [user.id]: false }))
    }
  }

  const approvePendingUser = async (user: AdminUserApiItem) => {
    const selectedDepartmentId = approvalDepartmentByUser[user.id]
    if (!selectedDepartmentId) {
      setStatusError(`Select a department before approving ${user.fullName}.`)
      return
    }

    const department = departments.find((item) => item.key === selectedDepartmentId)
    if (!department) {
      setStatusError('Selected department is invalid.')
      return
    }

    setStatusMessage(null)
    setStatusError(null)
    setApprovingIds((prev) => ({ ...prev, [user.id]: true }))
    try {
      const response = await fetch(`/api/user/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentNames: [department.name],
          isActive: true,
        }),
      })

      const payload = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error ?? `Failed to approve ${user.fullName}`)
      }

      setStatusMessage(`${user.fullName} approved and assigned to ${department.name}.`)
      await loadData()
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : `Failed to approve ${user.fullName}`)
    } finally {
      setApprovingIds((prev) => ({ ...prev, [user.id]: false }))
    }
  }

  const rejectPendingUser = async (user: AdminUserApiItem) => {
    setStatusMessage(null)
    setStatusError(null)
    setApprovingIds((prev) => ({ ...prev, [user.id]: true }))
    try {
      const response = await fetch(`/api/user/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isActive: false,
          departmentNames: [],
        }),
      })

      const payload = (await response.json()) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error ?? `Failed to reject ${user.fullName}`)
      }

      setStatusMessage(`${user.fullName} rejected. Account is blocked until admin enables it.`)
      await loadData()
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : `Failed to reject ${user.fullName}`)
    } finally {
      setApprovingIds((prev) => ({ ...prev, [user.id]: false }))
    }
  }

  const createDepartment = async () => {
    const name = newDepartmentName.trim()
    const description = newDepartmentDescription.trim()

    if (!name) {
      setStatusError('Department name is required.')
      return
    }

    setStatusMessage(null)
    setStatusError(null)
    setCreatingDepartment(true)

    try {
      const response = await fetch('/api/department', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: description.length > 0 ? description : null,
        }),
      })

      const payload = (await response.json()) as DepartmentCreateResponse
      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.error ?? payload.message ?? 'Failed to create department')
      }

      setNewDepartmentName('')
      setNewDepartmentDescription('')
      setStatusMessage(`Department "${payload.data.name}" created successfully.`)
      await loadData()
      setIsDepartmentDialogOpen(false)
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Failed to create department')
    } finally {
      setCreatingDepartment(false)
    }
  }

  const deleteUserAccount = async () => {
    if (!deleteTargetUser) return

    setStatusMessage(null)
    setStatusError(null)
    setDeletingUserId(deleteTargetUser.id)

    try {
      const response = await fetch(`/api/user/${deleteTargetUser.id}`, {
        method: 'DELETE',
      })
      const payload = (await response.json()) as DeleteUserResponse
      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? `Failed to delete ${deleteTargetUser.fullName}`)
      }

      const deletedName = deleteTargetUser.fullName
      toast.success(`${deletedName} account removed successfully.`)
      setStatusMessage(`${deletedName} account deleted successfully.`)
      setDeleteTargetUser(null)
      await loadData()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete user account'
      toast.error(msg)
      setStatusError(msg)
    } finally {
      setDeletingUserId(null)
    }
  }

  if (loading) {
    return (
      <Card className="border-border">
        <CardContent className="py-8 text-sm text-muted-foreground">Loading users...</CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <Card className="border-border bg-gradient-to-r from-slate-50 to-stone-50 dark:from-slate-950 dark:to-zinc-950">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-xl">User Management</CardTitle>
              <CardDescription>
                Organized by department with clear status control for assignment workflow.
              </CardDescription>
            </div>
            <Button variant="outline" className="gap-2" onClick={() => void loadData()}>
              <RefreshCw className="w-4 h-4" />
              Refresh
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-base">Department & Account Actions</CardTitle>
          <CardDescription>
            Manage department creation and review pending account requests from one place.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Dialog open={isDepartmentDialogOpen} onOpenChange={setIsDepartmentDialogOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" className="justify-start sm:justify-center">
                Add Department
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>Department Management</DialogTitle>
                <DialogDescription>
                  Create departments that can be assigned during signup approval.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Input
                  value={newDepartmentName}
                  onChange={(event) => setNewDepartmentName(event.target.value)}
                  placeholder="Department name (e.g. JR_CRM)"
                  disabled={creatingDepartment}
                />
                <Input
                  value={newDepartmentDescription}
                  onChange={(event) => setNewDepartmentDescription(event.target.value)}
                  placeholder="Description (optional)"
                  disabled={creatingDepartment}
                />
                <div className="flex items-center justify-end">
                  <Button
                    type="button"
                    onClick={() => void createDepartment()}
                    disabled={creatingDepartment}
                  >
                    {creatingDepartment ? 'Creating...' : 'Create Department'}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={isAccountRequestsDialogOpen} onOpenChange={setIsAccountRequestsDialogOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" className="gap-2 justify-start sm:justify-center">
                Account Requests
                <Badge variant="secondary" className="rounded-full px-1.5 py-0 text-[10px]">
                  {pendingUsers.length}
                </Badge>
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Pending Approval Requests</DialogTitle>
                <DialogDescription>
                  New signups are listed here until an admin assigns their department.
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1">
                {pendingUsers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5 text-sm text-muted-foreground">
                    No pending signup requests.
                  </div>
                ) : (
                  pendingUsers.map((user) => (
                    <div
                      key={user.id}
                      className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{user.fullName}</p>
                        <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        {openApproveByUser[user.id] ? (
                          <>
                            <Select
                              value={approvalDepartmentByUser[user.id] ?? ''}
                              onValueChange={(value) =>
                                setApprovalDepartmentByUser((prev) => ({ ...prev, [user.id]: value }))
                              }
                            >
                              <SelectTrigger className="w-full sm:w-[220px]">
                                <SelectValue placeholder="Assign department" />
                              </SelectTrigger>
                              <SelectContent>
                                {departments.map((department) => (
                                  <SelectItem key={department.key} value={department.key}>
                                    {department.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void approvePendingUser(user)}
                              disabled={Boolean(approvingIds[user.id])}
                            >
                              {approvingIds[user.id] ? 'Approving...' : 'Approve'}
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                setOpenApproveByUser((prev) => ({ ...prev, [user.id]: true }))
                              }
                              disabled={Boolean(approvingIds[user.id])}
                            >
                              Yes
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void rejectPendingUser(user)}
                              disabled={Boolean(approvingIds[user.id])}
                            >
                              {approvingIds[user.id] ? 'Saving...' : 'No'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-4">
        <Card className="border-border">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Departments</p>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 text-2xl font-semibold">{summary.totalDepartments}</p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total Users</p>
              <Users2 className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 text-2xl font-semibold">{summary.totalUsers}</p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active</p>
              <UserCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-emerald-600">{summary.activeUsers}</p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Inactive</p>
              <UserX className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-amber-600">{summary.inactiveUsers}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border">
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search users by name or email..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {departmentSections.map((section) => {
          const isDropTarget =
            Boolean(draggedUser) &&
            draggedUser?.sourceDeptKey !== section.key &&
            dragOverDeptKey === section.key

          return (
          <Card
            key={section.key}
            className={`border-border transition-all ${
              isDropTarget
                ? 'ring-2 ring-primary border-primary bg-primary/5 shadow-md'
                : draggedUser && draggedUser.sourceDeptKey !== section.key
                  ? 'border-dashed border-primary/40'
                  : ''
            }`}
            onDragOver={(e) => {
              if (!draggedUser || draggedUser.sourceDeptKey === section.key) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (dragOverDeptKey !== section.key) {
                setDragOverDeptKey(section.key)
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragOverDeptKey((prev) => (prev === section.key ? null : prev))
              }
            }}
            onDrop={(e) => {
              e.preventDefault()
              setDragOverDeptKey(null)
              if (!draggedUser || draggedUser.sourceDeptKey === section.key) return
              const { user, sourceDeptKey, sourceDeptName } = draggedUser
              setDraggedUser(null)
              openMoveConfirmation(user, sourceDeptKey, sourceDeptName, section.key, section.name)
            }}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="rounded-md bg-secondary p-2">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{section.name}</CardTitle>
                    <CardDescription>
                      {isDropTarget
                        ? `Drop here to move ${draggedUser?.user.fullName} to ${section.name}`
                        : 'Department user roster — drag any user card to another department to transfer'}
                    </CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{section.users.length}</Badge>
                  {section.name !== 'ADMIN' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-rose-200 dark:border-rose-900 gap-1.5"
                      onClick={() => {
                        setDeleteDeptTarget(section)
                        setConfirmDeptName('')
                        setDeleteDeptError(null)
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove Department &amp; Users
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {isDropTarget && (
                <div className="rounded-lg border-2 border-dashed border-primary bg-primary/10 px-4 py-3 text-center text-xs font-semibold text-primary">
                  Release to transfer {draggedUser?.user.fullName} from {draggedUser?.sourceDeptName} to {section.name}
                </div>
              )}

              {section.users.length === 0 && (
                <div className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
                  No users found in this department.
                </div>
              )}

              {section.users.map((user) => {
                const leadershipConfig = getDepartmentLeadershipConfig(section.name)
                const currentLeadershipRole = leadershipConfig
                  ? getDepartmentLeadershipRole(user, leadershipConfig)
                  : null
                const isBeingDragged =
                  draggedUser?.user.id === user.id && draggedUser?.sourceDeptKey === section.key

                return (
                  <div
                    key={`${section.key}-${user.id}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', user.id)
                      setDraggedUser({
                        user,
                        sourceDeptKey: section.key,
                        sourceDeptName: section.name,
                      })
                    }}
                    onDragEnd={() => {
                      setDraggedUser(null)
                      setDragOverDeptKey(null)
                    }}
                    className={`flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3 md:flex-row md:items-center md:justify-between transition-opacity ${
                      isBeingDragged ? 'opacity-50 ring-1 ring-primary' : 'hover:border-primary/40'
                    }`}
                  >
                  <div className="flex items-start gap-3">
                    <div
                      className="mt-2 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground shrink-0"
                      title="Drag to move to another department"
                    >
                      <GripVertical className="h-4 w-4" />
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-sm font-semibold shrink-0">
                      {getInitials(user.fullName)}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-foreground">{user.fullName}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditNameUser(user)
                            setEditNameValue(user.fullName)
                          }}
                          className="inline-flex items-center justify-center rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                          title="Edit user name"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Mail className="h-3.5 w-3.5" />
                        {user.email}
                      </p>
                      {user.approvedBy?.fullName ? (
                        <p className="text-xs text-muted-foreground">
                          Added by {getLastName(user.approvedBy.fullName)}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {leadershipConfig ? (
                      <>
                        <Badge variant="outline">
                          {leadershipRoleLabel(currentLeadershipRole ?? 'MEMBER')}
                        </Badge>
                        <Select
                          value={currentLeadershipRole ?? 'MEMBER'}
                          onValueChange={(value) =>
                            void updateDepartmentLeadershipRole(
                              section.key,
                              user,
                              value as LeadershipRole,
                              leadershipConfig,
                            )
                          }
                          disabled={Boolean(updatingVisitTeamRoleByUser[user.id])}
                        >
                          <SelectTrigger className="h-8 w-[170px]">
                            <SelectValue placeholder="Set Department Role" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MEMBER">Member</SelectItem>
                            {leadershipConfig.showCoLeader !== false && (
                              <SelectItem value="CO_LEADER">Co-Leader</SelectItem>
                            )}
                            <SelectItem value="LEADER">Leader</SelectItem>
                          </SelectContent>
                        </Select>
                      </>
                    ) : null}
                    <Badge variant={user.isActive ? 'default' : 'secondary'}>
                      {user.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1"
                      onClick={() => {
                        setMovePickerTarget({
                          user,
                          fromDeptKey: section.key,
                          fromDeptName: section.name,
                        })
                        setMovePickerDeptKey('')
                      }}
                      title="Move to another department"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Move
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1"
                      disabled={Boolean(togglingIds[user.id])}
                      onClick={() => void toggleUserStatus(user)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {user.isActive ? 'Disable' : 'Enable'}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1"
                      disabled={Boolean(deletingUserId)}
                      onClick={() => setDeleteTargetUser(user)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>
          )
        })}
      </div>

      {departmentSections.length === 0 && (
        <Card className="border-border">
          <CardContent className="py-8 text-sm text-muted-foreground">
            No departments found. Create departments first, then assign users.
          </CardContent>
        </Card>
      )}

      {(statusMessage || statusError) && (
        <Card className={statusError ? 'border-red-200 bg-red-50/70' : 'border-green-200 bg-green-50/70'}>
          <CardContent className={`pt-6 text-sm ${statusError ? 'text-red-700' : 'text-green-700'}`}>
            {statusError ?? statusMessage}
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(deleteTargetUser)} onOpenChange={(open) => !open && setDeleteTargetUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete User Account</DialogTitle>
            <DialogDescription>
              {deleteTargetUser
                ? `This will permanently delete ${deleteTargetUser.fullName}'s account and related user mapping data. This action cannot be undone.`
                : 'This action cannot be undone.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTargetUser(null)}
              disabled={Boolean(deletingUserId)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void deleteUserAccount()}
              disabled={!deleteTargetUser || Boolean(deletingUserId)}
            >
              {deletingUserId ? 'Deleting...' : 'Delete Account'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Department & Associated Users Dialog */}
      <Dialog open={Boolean(deleteDeptTarget)} onOpenChange={(open) => !open && setDeleteDeptTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Remove Department &amp; Users
            </DialogTitle>
            <DialogDescription className="space-y-3 pt-2 text-left">
              <p className="text-xs text-foreground font-medium">
                This will permanently delete the department{' '}
                <span className="font-bold text-destructive font-mono">&quot;{deleteDeptTarget?.name}&quot;</span> and
                delete all{' '}
                <span className="font-bold">{deleteDeptTarget?.users.length ?? 0} associated user(s)</span> from the database
                and Clerk authentication login.
              </p>

              {deleteDeptTarget && deleteDeptTarget.users.length > 0 && (
                <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-2.5 max-h-36 overflow-y-auto space-y-1">
                  <p className="text-[11px] font-semibold text-destructive uppercase tracking-wider">
                    Users to be removed ({deleteDeptTarget.users.length}):
                  </p>
                  {deleteDeptTarget.users.map((u) => (
                    <div key={u.id} className="text-xs text-muted-foreground flex justify-between">
                      <span className="font-medium text-foreground">{u.fullName}</span>
                      <span className="font-mono text-[11px]">{u.email}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <Label className="text-xs">
                  Type <span className="font-mono font-bold select-all">&quot;{deleteDeptTarget?.name}&quot;</span> to confirm:
                </Label>
                <Input
                  value={confirmDeptName}
                  onChange={(e) => setConfirmDeptName(e.target.value)}
                  placeholder={deleteDeptTarget?.name}
                  className="font-mono text-xs"
                  autoFocus
                />
              </div>

              {deleteDeptError && (
                <p className="text-xs text-destructive font-medium">{deleteDeptError}</p>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDeleteDeptTarget(null)
                setConfirmDeptName('')
                setDeleteDeptError(null)
              }}
              disabled={deletingDept}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void deleteDepartmentAndUsers()}
              disabled={
                !deleteDeptTarget ||
                deletingDept ||
                confirmDeptName.trim() !== deleteDeptTarget.name.trim()
              }
            >
              {deletingDept ? 'Removing...' : 'Delete Department & Users'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit / Rename User Dialog */}
      <Dialog
        open={Boolean(editNameUser)}
        onOpenChange={(open) => {
          if (!open && !savingName) {
            setEditNameUser(null)
            setEditNameValue('')
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4 text-primary" />
              Rename User
            </DialogTitle>
            <DialogDescription>
              Update the display name for <span className="font-medium text-foreground">{editNameUser?.email}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="edit-user-full-name" className="text-xs font-medium">
              Full Name
            </Label>
            <Input
              id="edit-user-full-name"
              value={editNameValue}
              onChange={(e) => setEditNameValue(e.target.value)}
              placeholder="Enter full name"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && editNameValue.trim() && !savingName) {
                  void handleSaveUserName()
                }
              }}
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEditNameUser(null)
                setEditNameValue('')
              }}
              disabled={savingName}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleSaveUserName()}
              disabled={!editNameValue.trim() || savingName}
            >
              {savingName ? 'Saving...' : 'Save Name'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Move Department Picker Dialog (non-drag alternative) */}
      <Dialog
        open={Boolean(movePickerTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setMovePickerTarget(null)
            setMovePickerDeptKey('')
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-primary" />
              Move User to Another Department
            </DialogTitle>
            <DialogDescription>
              Select the new department for{' '}
              <span className="font-semibold text-foreground">{movePickerTarget?.user.fullName}</span>{' '}
              (currently in <span className="font-semibold">{movePickerTarget?.fromDeptName}</span>).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs font-medium">Target Department</Label>
            <Select value={movePickerDeptKey} onValueChange={setMovePickerDeptKey}>
              <SelectTrigger>
                <SelectValue placeholder="Choose target department" />
              </SelectTrigger>
              <SelectContent>
                {departments
                  .filter((dept) => dept.key !== movePickerTarget?.fromDeptKey)
                  .map((dept) => (
                    <SelectItem key={dept.key} value={dept.key}>
                      {dept.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setMovePickerTarget(null)
                setMovePickerDeptKey('')
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!movePickerDeptKey}
              onClick={() => {
                if (!movePickerTarget) return
                const targetDept = departments.find((d) => d.key === movePickerDeptKey)
                if (!targetDept) return
                const { user, fromDeptKey, fromDeptName } = movePickerTarget
                setMovePickerTarget(null)
                setMovePickerDeptKey('')
                openMoveConfirmation(user, fromDeptKey, fromDeptName, targetDept.key, targetDept.name)
              }}
            >
              Continue
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 2-Step Department Transfer Confirmation Dialog */}
      <Dialog
        open={Boolean(moveDeptTarget)}
        onOpenChange={(open) => {
          if (!open && !movingUser) {
            setMoveDeptTarget(null)
            setMoveStep(1)
            setMoveConfirmText('')
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              {moveStep === 1
                ? 'Confirm Department Transfer (Step 1 of 2)'
                : 'Final Confirmation (Step 2 of 2)'}
            </DialogTitle>
            <DialogDescription className="text-left pt-1">
              {moveStep === 1 ? (
                <span>
                  You are about to transfer{' '}
                  <span className="font-semibold text-foreground">{moveDeptTarget?.user.fullName}</span>{' '}
                  to a new department. Please review what happens next:
                </span>
              ) : (
                <span>
                  Final verification required to move{' '}
                  <span className="font-semibold text-foreground">{moveDeptTarget?.user.fullName}</span>{' '}
                  to <span className="font-semibold text-foreground">{moveDeptTarget?.toDeptName}</span>.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {moveDeptTarget && moveStep === 1 && (
            <div className="space-y-3 py-1">
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2.5 text-xs">
                <div>
                  <p className="text-muted-foreground">From</p>
                  <p className="font-semibold text-foreground">{moveDeptTarget.fromDeptName}</p>
                </div>
                <ArrowRightLeft className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="text-right">
                  <p className="text-muted-foreground">To</p>
                  <p className="font-semibold text-primary">{moveDeptTarget.toDeptName}</p>
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">What this transfer will do:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    All historical data in <b>{moveDeptTarget.fromDeptName}</b> (leads, assignments,
                    visits, quotations, requisitions, logs) will <b>remain preserved</b>.
                  </li>
                  <li>
                    <b>{moveDeptTarget.user.fullName}</b> will <b>lose access</b> to{' '}
                    <b>{moveDeptTarget.fromDeptName}</b> pages and old department roles will be cleared.
                  </li>
                  <li>
                    They will start fresh inside <b>{moveDeptTarget.toDeptName}</b>.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {moveDeptTarget && moveStep === 2 && (
            <div className="space-y-3 py-1">
              <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                Moving <span className="font-semibold">{moveDeptTarget.user.fullName}</span>:{' '}
                <span className="font-mono">{moveDeptTarget.fromDeptName}</span> →{' '}
                <span className="font-mono font-bold text-primary">{moveDeptTarget.toDeptName}</span>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Type{' '}
                  <span className="font-mono font-bold select-all">
                    &quot;{moveDeptTarget.toDeptName}&quot;
                  </span>{' '}
                  to confirm transfer:
                </Label>
                <Input
                  value={moveConfirmText}
                  onChange={(e) => setMoveConfirmText(e.target.value)}
                  placeholder={moveDeptTarget.toDeptName}
                  className="font-mono text-xs"
                  autoFocus
                />
              </div>
            </div>
          )}

          <div className="flex justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (moveStep === 2) {
                  setMoveStep(1)
                  setMoveConfirmText('')
                } else {
                  setMoveDeptTarget(null)
                  setMoveStep(1)
                  setMoveConfirmText('')
                }
              }}
              disabled={movingUser}
            >
              {moveStep === 2 ? 'Back' : 'Cancel'}
            </Button>

            {moveStep === 1 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setMoveStep(2)
                  setMoveConfirmText('')
                }}
              >
                Continue to Step 2
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleConfirmDepartmentMove()}
                disabled={
                  !moveDeptTarget ||
                  movingUser ||
                  moveConfirmText.trim() !== moveDeptTarget.toDeptName.trim()
                }
              >
                {movingUser ? 'Moving...' : 'Confirm & Move Department'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
