'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Users,
  Calendar,
  CalendarClock,
  CheckSquare,
  Moon,
  Sun,
  X,
  Home,
  ListTodo,
  ClipboardList,
  Settings,
  ChevronDown,
  FlaskConical,
  FileText,
  BarChart3,
  Package,
  Wallet,
  FolderKanban,
  Receipt,
  Truck,
  Zap,
  Wrench,
  Smartphone,
  Activity,
  Monitor,
  HardHat,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/components/theme-provider'
import { useEffect, useMemo, useState } from 'react'
import { hasVisitTeamLeadershipRole } from '@/lib/visit-team-roles'
import { hasJrArchitectureLeaderRole } from '@/lib/jr-architecture-roles'
import { hasBoqLeaderRole } from '@/lib/boq-roles'
import { hasProcurementLeaderRole } from '@/lib/procurement-roles'

interface SidebarProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  role: string
}

type NavItem = { icon: typeof LayoutDashboard; label: string; href: string }
type NavGroup = {
  id: string
  label: string
  items: NavItem[]
  defaultOpen?: boolean
}

const navigationGroups: Record<string, NavGroup[]> = {
  'JR CRM': [
    {
      id: 'jr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/jr/dashboard',
        },
      ],
    },
    {
      id: 'jr-crm',
      label: 'CRM',
      defaultOpen: true,
      items: [
        { icon: Users, label: 'Leads', href: '/crm/jr/leads' },
        { icon: ClipboardList, label: 'Partial Leads', href: '/crm/jr/partial-leads' },
        { icon: CheckSquare, label: 'Followups', href: '/crm/jr/followups' },
        { icon: Calendar, label: 'Visits', href: '/crm/jr/visits' },
      ],
    },
  ],
  Admin: [
    {
      id: 'admin-overview',
      label: 'Overview',
      defaultOpen: false,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/admin/dashboard',
        },
        {
          icon: Users,
          label: 'Leads',
          href: '/crm/admin/leads',
        },
        {
          icon: ClipboardList,
          label: 'Projects',
          href: '/crm/admin/projects',
        },
        {
          icon: ClipboardList,
          label: 'Overheads',
          href: '/crm/admin/overheads',
        },
      ],
    },
    {
      id: 'admin-accounts',
      label: 'Accounts',
      defaultOpen: false,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/accounts/dashboard',
        },
        {
          icon: ClipboardList,
          label: 'Finance',
          href: '/crm/admin/finance',
        },
        { icon: Wallet, label: 'Conveyance Bills', href: '/crm/admin/conveyance' },
        {
          icon: Users,
          label: 'Vendors (AP)',
          href: '/crm/admin/finance/vendors',
        },
        {
          icon: BarChart3,
          label: 'Summary',
          href: '/crm/accounts/summary',
        },
        {
          icon: Wallet,
          label: 'Procurement Wallets',
          href: '/crm/accounts/procurement-wallets',
        },
        {
          icon: Receipt,
          label: 'Purchase Orders',
          href: '/crm/accounts/purchase-orders',
        },
        {
          icon: FolderKanban,
          label: 'Production Module',
          href: '/crm/production',
        },
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/boq/agreement-leads',
        },
        {
          icon: ClipboardList,
          label: 'Projects',
          href: '/crm/accounts/projects',
        },
        {
          icon: Package,
          label: 'Virtual Inventory',
          href: '/crm/admin/finance/stock',
        },
        {
          icon: ClipboardList,
          label: 'Overheads',
          href: '/crm/admin/overheads',
        },
        { icon: Receipt, label: 'Token Money', href: '/crm/admin/token-money' },
      ],
    },
    {
      id: 'admin-front-team',
      label: 'Front team',
      defaultOpen: false,
      items: [
        { icon: Calendar, label: 'Visits', href: '/crm/admin/visits' },
        { icon: ClipboardList, label: 'Visit Queue', href: '/crm/admin/queue' },
        {
          icon: ClipboardList,
          label: 'CAD Queue',
          href: '/crm/admin/cad-phase-queue',
        },
      ],
    },
    {
      id: 'admin-partial-team',
      label: 'Partial Team',
      defaultOpen: false,
      items: [
        { icon: ClipboardList, label: 'Partial Leads', href: '/crm/admin/partial-leads' },
        { icon: ClipboardList, label: 'Partial Visits', href: '/visit-team/partial-visits' },
        { icon: ClipboardList, label: 'Partial Visit Queue', href: '/crm/admin/partial-queue' },
        {
          icon: ClipboardList,
          label: 'Partial CAD Queue',
          href: '/crm/admin/partial-cad-queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial Review Center',
          href: '/crm/admin/partial-review-center',
        },
        {
          icon: CalendarClock,
          label: 'Partial Meeting Queue',
          href: '/crm/admin/partial-meeting-queue',
        },
        {
          icon: CalendarClock,
          label: 'Partial Budget Queue',
          href: '/crm/admin/partial-budget-queue',
        },
      ],
    },
    {
      id: 'admin-senior-crm',
      label: 'Senior CRM',
      defaultOpen: false,
      items: [
        {
          icon: CalendarClock,
          label: 'Meeting Queue',
          href: '/crm/admin/meeting-queue',
        },
        {
          icon: CalendarClock,
          label: 'Budget Queue',
          href: '/crm/admin/budget-queue',
        },
        {
          icon: ClipboardList,
          label: 'Design Queue',
          href: '/crm/admin/design-queue',
        },
        {
          icon: ClipboardList,
          label: 'Review Center',
          href: '/crm/admin/review-center',
        },
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/admin/agreement-leads',
        },
        {
          icon: CalendarClock,
          label: 'Senior Calendar',
          href: '/crm/admin/calendar',
        },
      ],
    },
    {
      id: 'admin-settings',
      label: 'Settings',
      defaultOpen: false,
      items: [
        { icon: Settings, label: 'Settings', href: '/crm/admin/settings' },
        { icon: Settings, label: 'Finance Settings', href: '/crm/admin/finance/settings' },
        { icon: Home, label: 'Website Management', href: '/crm/admin/website-management' },
        {
          icon: Settings,
          label: 'WhatsApp Monitor',
          href: '/crm/admin/whatsapp-monitor',
        },
        {
          icon: Smartphone,
          label: 'Mobile App Monitor',
          href: '/crm/admin/mobile-users',
        },
        {
          icon: Monitor,
          label: 'Web Activity Monitor',
          href: '/crm/admin/web-activity',
        },
      ],
    },
    {
      id: 'admin-quotation',
      label: 'Quotation Department',
      defaultOpen: false,
      items: [
        {
          icon: FolderKanban,
          label: 'Quotation Department',
          href: '/quotation-team/department',
        },
        {
          icon: LayoutDashboard,
          label: 'Quotation Dashboard',
          href: '/quotation-team/dashboard',
        },
        {
          icon: FileText,
          label: 'Quotation Files',
          href: '/crm/admin/quotation-files',
        },
      ],
    },
    {
      id: 'admin-boq',
      label: 'BOQ Department',
      defaultOpen: false,
      items: [
        {
          icon: LayoutDashboard,
          label: 'BOQ Dashboard',
          href: '/crm/boq/dashboard',
        },
        {
          icon: ListTodo,
          label: 'BOQ Assigned Tasks',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
    {
      id: 'admin-procurement',
      label: 'Procurement Department',
      defaultOpen: false,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Procurement Dashboard',
          href: '/procurement/dashboard',
        },
        {
          icon: ClipboardList,
          label: 'Requisitions & Indents',
          href: '/procurement/requisitions',
        },
        {
          icon: Receipt,
          label: 'Billing Center',
          href: '/procurement/billing-center',
        },
        {
          icon: Wallet,
          label: 'Procurement Finance',
          href: '/procurement/finance',
        },
        {
          icon: FolderKanban,
          label: 'Project List',
          href: '/procurement/projects',
        },
      ],
    },
    {
      id: 'admin-production',
      label: 'Production',
      defaultOpen: false,
      items: [
        {
          icon: HardHat,
          label: 'Site Work List',
          href: '/crm/admin/site-work-list',
        },
      ],
    },
  ],
  'Senior CRM': [
    {
      id: 'sr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/sr/dashboard',
        },
      ],
    },
    {
      id: 'sr-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        { icon: CalendarClock, label: 'Calendar', href: '/crm/sr/meetings' },
        {
          icon: CalendarClock,
          label: 'Meeting Queue',
          href: '/crm/sr/meeting-queue',
        },
        {
          icon: FileText,
          label: 'Quotation Queue',
          href: '/crm/sr/quotation',
        },
        {
          icon: CalendarClock,
          label: 'Budget Queue',
          href: '/crm/sr/budget-queue',
        },
        {
          icon: ClipboardList,
          label: 'Design Queue',
          href: '/crm/sr/design-queue',
        },
        { icon: Users, label: 'Lead Journey', href: '/crm/sr/lead-journey' },
      ],
    },
    {
      id: 'sr-review-flow',
      label: 'Review Flow',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Review Center',
          href: '/crm/sr/review-center',
        },
        {
          icon: ClipboardList,
          label: 'CAD Queue',
          href: '/crm/sr/cad-phase-queue',
        },
        { icon: ClipboardList, label: 'Visit Queue', href: '/crm/sr/queue' },
        { icon: Calendar, label: 'Visits', href: '/crm/sr/visits' },
      ],
    },
    {
      id: 'sr-others',
      label: 'Others',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Handoff Center',
          href: '/crm/sr/handoffs',
        },
        {
          icon: CheckSquare,
          label: 'Agreement Signed & Payment',
          href: '/crm/sr/conversion-payment',
        },
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/sr/agreement-leads',
        },
      ],
    },
  ],
  'Visit Team': [
    {
      id: 'visit-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        { icon: Home, label: 'Dashboard', href: '/visit-team/visit-dashboard' },
      ],
    },
    {
      id: 'visit-workflow',
      label: 'Visits',
      defaultOpen: true,
      items: [
        { icon: Calendar, label: 'Visits', href: '/visit-team/visits' },
        {
          icon: CalendarClock,
          label: 'Today Visit',
          href: '/visit-team/visit-today',
        },
        { icon: ListTodo, label: 'My Visits', href: '/visit-team/my-visits' },
        {
          icon: ClipboardList,
          label: 'My Supports',
          href: '/visit-team/partial-visits',
        },
      ],
    },
  ],
  'Specialist Design Consultants': [
    {
      id: 'sdc-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        { icon: Home, label: 'Dashboard', href: '/visit-team/visit-dashboard' },
      ],
    },
    {
      id: 'sdc-workflow',
      label: 'Visits',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Partial Visits',
          href: '/visit-team/partial-visits',
        },
        {
          icon: ClipboardList,
          label: 'Partial Visit Queue',
          href: '/visit-team/partial-visit-queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial CAD Queue',
          href: '/visit-team/partial-cad-queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial Review Center',
          href: '/visit-team/partial-review-center',
        },
        {
          icon: CalendarClock,
          label: 'Partial Meeting Queue',
          href: '/visit-team/partial-meeting-queue',
        },
        {
          icon: CalendarClock,
          label: 'Partial Budget Queue',
          href: '/visit-team/partial-budget-queue',
        },
        { icon: Calendar, label: 'Follow-ups', href: '/visit-team/followups' },
        { icon: Receipt, label: 'Token Money', href: '/visit-team/token-money' },
      ],
    },
  ],
  'SPECIALIST_DESIGN_CONSULTANTS': [
    {
      id: 'sdc-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        { icon: Home, label: 'Dashboard', href: '/visit-team/visit-dashboard' },
      ],
    },
    {
      id: 'sdc-workflow',
      label: 'Visits',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Partial Visits',
          href: '/visit-team/partial-visits',
        },
        {
          icon: ClipboardList,
          label: 'Partial Visit Queue',
          href: '/visit-team/partial-visit-queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial CAD Queue',
          href: '/visit-team/partial-cad-queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial Review Center',
          href: '/visit-team/partial-review-center',
        },
        {
          icon: CalendarClock,
          label: 'Partial Meeting Queue',
          href: '/visit-team/partial-meeting-queue',
        },
        {
          icon: CalendarClock,
          label: 'Partial Budget Queue',
          href: '/visit-team/partial-budget-queue',
        },
        { icon: Calendar, label: 'Follow-ups', href: '/visit-team/followups' },
        { icon: Receipt, label: 'Token Money', href: '/visit-team/token-money' },
      ],
    },
  ],
  'Jr Architect': [
    {
      id: 'jr-arch-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/jr-architecture/dashboard',
        },
      ],
    },
    {
      id: 'jr-arch-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Visit Queue',
          href: '/crm/jr-architecture/queue',
        },
        {
          icon: ClipboardList,
          label: 'Partial Visit Queue',
          href: '/crm/jr-architecture/partial-queue',
        },
        {
          icon: ClipboardList,
          label: 'CAD Queue',
          href: '/crm/jr-architecture/cad-phase-queue',
        },
        {
          icon: ClipboardList,
          label: 'Projects',
          href: '/crm/jr-architecture/projects',
        },
        {
          icon: Calendar,
          label: 'Visits',
          href: '/crm/jr-architecture/visits',
        },
        {
          icon: Users,
          label: 'Assigned Work',
          href: '/crm/jr-architecture/leads',
        },
        {
          icon: ListTodo,
          label: 'My Work',
          href: '/crm/jr-architecture/my-work',
        },
        {
          icon: Settings,
          label: 'Settings',
          href: '/crm/jr-architecture/settings',
        },
      ],
    },
  ],
  '3D Visualizer': [
    {
      id: 'visualizer-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/visualizer/dashboard',
        },
      ],
    },
    {
      id: 'visualizer-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/crm/visualizer/assigned-task',
        },
        { icon: ListTodo, label: 'My Work', href: '/crm/visualizer/my-work' },
      ],
    },
  ],
  'Quotation Team': [
    {
      id: 'quotation-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/quotation-team/dashboard',
        },
      ],
    },
    {
      id: 'quotation-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Quotation Queue',
          href: '/quotation-team/quotation-queue',
        },
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/quotation-team/assigned-task',
        },
        { icon: ListTodo, label: 'My Work', href: '/quotation-team/my-work' },
        { icon: FolderKanban, label: 'Department', href: '/quotation-team/department' },
        {
          icon: FlaskConical,
          label: 'Playground',
          href: '/quotation-team/playground',
        },
        {
          icon: Settings,
          label: 'Quotation Settings',
          href: '/quotation-team/settings',
        },
      ],
    },
  ],
  Finance: [
    {
      id: 'finance-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/admin/dashboard',
        },
        {
          icon: ClipboardList,
          label: 'Finance',
          href: '/crm/admin/finance',
        },
        { icon: Wallet, label: 'Conveyance Bills', href: '/crm/admin/conveyance' },
        {
          icon: Users,
          label: 'Vendors (AP)',
          href: '/crm/admin/finance/vendors',
        },
        {
          icon: Settings,
          label: 'Finance Settings',
          href: '/crm/admin/finance/settings',
        },
      ],
    },
  ],
  Accounts: [
    {
      id: 'accounts-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/accounts/dashboard',
        },
        {
          icon: ClipboardList,
          label: 'Finance',
          href: '/crm/admin/finance',
        },
        {
          icon: Users,
          label: 'Vendors (AP)',
          href: '/crm/admin/finance/vendors',
        },
        {
          icon: Package,
          label: 'Virtual Inventory & Stocks',
          href: '/crm/accounts/stocks',
        },
        {
          icon: BarChart3,
          label: 'Summary',
          href: '/crm/accounts/summary',
        },
        {
          icon: Wallet,
          label: 'Procurement Wallets',
          href: '/crm/accounts/procurement-wallets',
        },
        {
          icon: Receipt,
          label: 'Purchase Orders',
          href: '/crm/accounts/purchase-orders',
        },
        {
          icon: FolderKanban,
          label: 'Production Module',
          href: '/crm/production',
        },
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/boq/agreement-leads',
        },
        {
          icon: ClipboardList,
          label: 'Projects',
          href: '/crm/accounts/projects',
        },
        {
          icon: ClipboardList,
          label: 'Overheads',
          href: '/crm/accounts/overheads',
        },
        { icon: ClipboardList, label: 'Visit Payments', href: '/crm/accounts/visit-payments' },
        { icon: Receipt, label: 'Token Money', href: '/crm/accounts/token-money' },
        { icon: Wallet, label: 'Conveyance Bills', href: '/crm/accounts/conveyance' },
        { icon: ClipboardList, label: 'Conveyance Projects', href: '/crm/accounts/conveyance/project-clients' },
        {
          icon: Settings,
          label: 'Finance Settings',
          href: '/crm/admin/finance/settings',
        },
      ],
    },
  ],
  'Project Coordinator': [
    {
      id: 'pc-overview',
      label: 'Production Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/pc/dashboard',
        },
        {
          icon: FolderKanban,
          label: 'Production Module',
          href: '/crm/production',
        },
      ],
    },
    {
      id: 'pc-production-pipeline',
      label: 'Production Pipeline',
      defaultOpen: true,
      items: [
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/pc/agreement-leads',
        },
        {
          icon: ClipboardList,
          label: 'Active Projects',
          href: '/crm/pc/projects',
        },
        {
          icon: CheckSquare,
          label: 'Completion Requests',
          href: '/crm/pc/completion-requests',
        },
      ],
    },
    {
      id: 'pc-execution-teams',
      label: 'Execution Teams',
      defaultOpen: true,
      items: [
        {
          icon: Wrench,
          label: 'Site Engineering',
          href: '/site-engineer/projects',
        },
        {
          icon: Truck,
          label: 'Procurement Center',
          href: '/procurement/projects',
        },
        {
          icon: ClipboardList,
          label: 'Requisitions & Indents',
          href: '/procurement/requisitions',
        },
      ],
    },
    {
      id: 'pc-operations',
      label: 'Operations',
      defaultOpen: true,
      items: [
        {
          icon: Receipt,
          label: 'Conveyance Verification',
          href: '/crm/pc/conveyance',
        },
        {
          icon: CheckSquare,
          label: 'PO Approvals',
          href: '/crm/pc/po-approvals',
        },
      ],
    },
  ],
  Human_Resources: [
    {
      id: 'hr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/hr/dashboard',
        },
        {
          icon: Package,
          label: 'Stocks',
          href: '/crm/hr/stocks',
        },
      ],
    },
  ],
  HUMAN_RESOURCES: [
    {
      id: 'hr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/hr/dashboard',
        },
        {
          icon: Package,
          label: 'Stocks',
          href: '/crm/hr/stocks',
        },
      ],
    },
  ],
  'Human Resources': [
    {
      id: 'hr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/hr/dashboard',
        },
        {
          icon: Package,
          label: 'Stocks',
          href: '/crm/hr/stocks',
        },
      ],
    },
  ],
  HR: [
    {
      id: 'hr-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/hr/dashboard',
        },
        {
          icon: Package,
          label: 'Stocks',
          href: '/crm/hr/stocks',
        },
      ],
    },
  ],
  BOQ: [
    {
      id: 'boq-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/boq/dashboard',
        },
      ],
    },
    {
      id: 'boq-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
  ],
  'BOQ Team': [
    {
      id: 'boq-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/boq/dashboard',
        },
      ],
    },
    {
      id: 'boq-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
  ],
  'BOQ Department': [
    {
      id: 'boq-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/boq/dashboard',
        },
      ],
    },
    {
      id: 'boq-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
  ],
  'BOQ Team Leader': [
    {
      id: 'boq-leader-overview',
      label: 'Production Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/boq/dashboard',
        },
        {
          icon: FolderKanban,
          label: 'Production Module',
          href: '/crm/production',
        },
      ],
    },
    {
      id: 'boq-leader-workflow',
      label: 'Production Workflow',
      defaultOpen: true,
      items: [
        {
          icon: FileText,
          label: 'Agreement Leads',
          href: '/crm/boq/agreement-leads',
        },
        {
          icon: ListTodo,
          label: 'Assigned Tasks',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Receipt,
          label: 'Conveyance Verification',
          href: '/crm/boq/conveyance',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
  ],
  'BOQ Team Member': [
    {
      id: 'boq-overview',
      label: 'Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/crm/boq/dashboard',
        },
      ],
    },
    {
      id: 'boq-workflow',
      label: 'Workflow',
      defaultOpen: true,
      items: [
        {
          icon: ListTodo,
          label: 'Assigned Task',
          href: '/crm/boq/assigned-task',
        },
        {
          icon: Settings,
          label: 'BOQ Settings',
          href: '/crm/boq/settings',
        },
      ],
    },
  ],
  'Procurement Team Leader': [
    {
      id: 'procurement-leader-overview',
      label: 'Procurement Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/procurement/dashboard',
        },
        {
          icon: FolderKanban,
          label: 'Production Module',
          href: '/crm/production',
        },
      ],
    },
    {
      id: 'procurement-leader-workflow',
      label: 'Procurement & Billing',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Requisitions & Delegation',
          href: '/procurement/requisitions',
        },
        {
          icon: Receipt,
          label: 'Billing Center',
          href: '/procurement/billing-center',
        },
        {
          icon: FolderKanban,
          label: 'Project List',
          href: '/procurement/projects',
        },
        {
          icon: Wallet,
          label: 'Procurement Finance',
          href: '/procurement/finance',
        },
        {
          icon: Wallet,
          label: 'Conveyance Audit',
          href: '/procurement/conveyance',
        },
        {
          icon: Settings,
          label: 'Settings',
          href: '/procurement/settings',
        },
      ],
    },
  ],
  'Procurement Team Member': [
    {
      id: 'procurement-member-overview',
      label: 'Procurement Overview',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/procurement/dashboard',
        },
      ],
    },
    {
      id: 'procurement-member-workflow',
      label: 'Procurement & Billing',
      defaultOpen: true,
      items: [
        {
          icon: ClipboardList,
          label: 'Assigned Requisitions & Indents',
          href: '/procurement/requisitions',
        },
        {
          icon: Receipt,
          label: 'Billing Center',
          href: '/procurement/billing-center',
        },
        {
          icon: FolderKanban,
          label: 'Project List',
          href: '/procurement/projects',
        },
        {
          icon: Wallet,
          label: 'Procurement Finance',
          href: '/procurement/finance',
        },
        {
          icon: Wallet,
          label: 'Conveyance',
          href: '/conveyance',
        },
        {
          icon: Settings,
          label: 'Settings',
          href: '/procurement/settings',
        },
      ],
    },
  ],
  Procurement: [
    {
      id: 'procurement-overview',
      label: 'Procurement',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/procurement/dashboard',
        },
        {
          icon: Wallet,
          label: 'Procurement Finance',
          href: '/procurement/finance',
        },
        {
          icon: Receipt,
          label: 'Billing Center',
          href: '/procurement/billing-center',
        },
        {
          icon: ClipboardList,
          label: 'Requisition & Indents',
          href: '/procurement/requisitions',
        },
        {
          icon: Package,
          label: 'Project Indents',
          href: '/procurement/indents',
        },
        {
          icon: ShieldCheck,
          label: 'Indent Approvals',
          href: '/procurement/indent-approvals',
        },
        {
          icon: CheckSquare,
          label: 'PO Approvals',
          href: '/procurement/po-approvals',
        },
        {
          icon: FolderKanban,
          label: 'Project List',
          href: '/procurement/projects',
        },
        {
          icon: Settings,
          label: 'Settings',
          href: '/procurement/settings',
        },
      ],
    },
  ],
  'Site Engineer': [
    {
      id: 'site-engineer-overview',
      label: 'Site Engineer',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/site-engineer/dashboard',
        },
        {
          icon: FolderKanban,
          label: 'Projects',
          href: '/site-engineer/projects',
        },
        {
          icon: Truck,
          label: 'Delivery & Materials',
          href: '/site-engineer/delivery',
        },
      ],
    },
  ],
  Electrician: [
    {
      id: 'electrician-overview',
      label: 'Electrician',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/electrician/dashboard',
        },
        {
          icon: FolderKanban,
          label: 'Project Sites',
          href: '/electrician/projects',
        },
        {
          icon: Wrench,
          label: 'Site Work Log',
          href: '/electrician/site-work',
        },
      ],
    },
  ],
  'Electric Engineer': [
    {
      id: 'electric-engineer-overview',
      label: 'Electric Engineer',
      defaultOpen: true,
      items: [
        {
          icon: LayoutDashboard,
          label: 'Dashboard',
          href: '/electric-engineer/dashboard',
        },
        {
          icon: Zap,
          label: 'Electrical Requisition',
          href: '/electric-engineer/requisition',
        },
        {
          icon: FolderKanban,
          label: 'Projects',
          href: '/electric-engineer/projects',
        },
        {
          icon: Settings,
          label: 'Settings',
          href: '/electric-engineer/settings',
        },
      ],
    },
  ],
}

export function Sidebar({ open, onOpenChange, role }: SidebarProps) {
  const pathname = usePathname() || ''
  const { theme, toggleTheme } = useTheme()

  const [mounted, setMounted] = useState(false)
  const [isLargeScreen, setIsLargeScreen] = useState(false)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const [canViewVisitTeamQueue, setCanViewVisitTeamQueue] = useState(false)
  const [canViewJrArchitectLeaderPages, setCanViewJrArchitectLeaderPages] =
    useState(false)
  const [canViewBoqLeaderPages, setCanViewBoqLeaderPages] = useState(
    role === 'BOQ Team Leader',
  )
  const [canViewProcurementLeaderPages, setCanViewProcurementLeaderPages] = useState(
    role === 'Procurement Team Leader',
  )

  useEffect(() => {
    const handle = window.requestAnimationFrame(() => setMounted(true))
    return () => window.cancelAnimationFrame(handle)
  }, [])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)')
    const updateIsLargeScreen = () => setIsLargeScreen(mediaQuery.matches)
    updateIsLargeScreen()
    mediaQuery.addEventListener('change', updateIsLargeScreen)

    return () => {
      mediaQuery.removeEventListener('change', updateIsLargeScreen)
    }
  }, [])

  // true for any route that lives under /visits
  const isVisits = pathname.startsWith('/visit-team')
  const isProcurement =
    pathname.startsWith('/procurement') ||
    Boolean(role && role.toUpperCase().includes('PROCUREMENT'))

  const isSiteEngineer =
    pathname.startsWith('/site-engineer') ||
    Boolean(
      role &&
        (role.toUpperCase().includes('SITE_ENGINEER') ||
          role.toUpperCase().includes('SITE ENGINEER')),
    )

  const isElectrician =
    pathname.startsWith('/electrician') ||
    Boolean(role && role.toUpperCase().includes('ELECTRICIAN'))

  const isElectricEngineer =
    pathname.startsWith('/electric-engineer') ||
    Boolean(
      role &&
        (role.toUpperCase().includes('ELECTRIC_ENGINEER') ||
          role.toUpperCase().includes('ELECTRIC ENGINEER')),
    )

  const isSpecialistDesignConsultants =
    role === 'Specialist Design Consultants' ||
    role === 'SPECIALIST_DESIGN_CONSULTANTS'
  const isBoq = Boolean(role && role.toUpperCase().includes('BOQ'))

  const groups = useMemo(() => {
    const addConveyanceLink = (groups: NavGroup[]) => {
      const conveyanceItem = { icon: Wallet, label: 'Conveyance', href: '/conveyance' }
      const financeGroup = groups.find((group) => group.id === 'finance-overview')
      if (financeGroup) {
        return groups.map((group) => group.id === 'finance-overview'
          ? { ...group, items: [...group.items, conveyanceItem] }
          : group)
      }
      return [...groups, { id: 'employee-finance', label: 'Finance', defaultOpen: true, items: [conveyanceItem] }]
    }

    // Project Coordinator always keeps their own sidebar regardless of which
    // sub-department route they are visiting (site-engineer, procurement, etc.)
    if (role === 'Project Coordinator') {
      return addConveyanceLink(navigationGroups['Project Coordinator'] || [])
    }

    if (isProcurement) {
      const procGroups = canViewProcurementLeaderPages
        ? navigationGroups['Procurement Team Leader']
        : navigationGroups['Procurement Team Member']
      return addConveyanceLink(procGroups || navigationGroups['Procurement'] || [])
    }

    if (isSiteEngineer) {
      return addConveyanceLink(navigationGroups['Site Engineer'] || [])
    }

    if (isElectrician) {
      return addConveyanceLink(navigationGroups['Electrician'] || [])
    }

    if (isElectricEngineer) {
      return addConveyanceLink(navigationGroups['Electric Engineer'] || [])
    }

    if (isBoq) {
      const boqGroups = canViewBoqLeaderPages
        ? navigationGroups['BOQ Team Leader']
        : navigationGroups['BOQ Team Member']
      return addConveyanceLink(boqGroups || [])
    }

    const baseGroups = isVisits
      ? isSpecialistDesignConsultants
        ? navigationGroups['Specialist Design Consultants']
        : navigationGroups['Visit Team']
      : navigationGroups[role as keyof typeof navigationGroups] ||
        (role && role.toUpperCase().includes('QUOTATION')
          ? navigationGroups['Quotation Team']
          : role && (role.toUpperCase().includes('HR') || role.toUpperCase().includes('HUMAN'))
          ? navigationGroups['Human_Resources']
          : [])

    if (!isVisits) {
      if (role !== 'Jr Architect') {
        if (role === 'Accounts') return baseGroups
        return addConveyanceLink(baseGroups)
      }
      const adjusted = baseGroups.map((group) => {
        if (group.id === 'jr-arch-workflow') {
          // Visit Queue and other shared JR Architecture queues are leader-only in the sidebar.
          return {
            ...group,
            items: group.items.filter(
              (item) =>
                canViewJrArchitectLeaderPages ||
                ![
                  '/crm/jr-architecture/queue',
                  '/crm/jr-architecture/partial-queue',
                  '/crm/jr-architecture/cad-phase-queue',
                  '/crm/jr-architecture/projects',
                  '/crm/jr-architecture/visits',
                  '/crm/jr-architecture/settings',
                ].includes(item.href),
            ),
          }
        }

        if (group.id === 'jr-arch-overview') {
          const calendarItem = {
            icon: Calendar,
            label: 'Calendar',
            href: '/crm/jr-architecture/calendar',
          }
          const hasCalendarItem = group.items.some(
            (item) => item.href === calendarItem.href,
          )
          return {
            ...group,
            items:
              canViewJrArchitectLeaderPages && !hasCalendarItem
                ? [...group.items, calendarItem]
                : group.items,
          }
        }

        return group
      })
      return addConveyanceLink(adjusted)
    }

    const adjusted = baseGroups.map((group) => {
      if (group.id !== 'visit-overview' && group.id !== 'sdc-overview') return group
      const queueItem = {
        icon: ClipboardList,
        label: 'Visit Schedule Queue',
        href: '/visit-team/visit-schedule-queue',
      }
      const settingsItem = {
        icon: Settings,
        label: 'Settings',
        href: '/visit-team/settings',
      }
      const conveyanceAuditItem = {
        icon: Wallet,
        label: 'Conveyance Audit',
        href: '/visit-team/conveyance',
      }
      const hasQueueItem = group.items.some(
        (item) => item.href === queueItem.href,
      )
      const hasSettingsItem = group.items.some(
        (item) => item.href === settingsItem.href,
      )
      const hasConveyanceAuditItem = group.items.some(
        (item) => item.href === conveyanceAuditItem.href,
      )
      let items = group.items
      if (canViewVisitTeamQueue && !hasQueueItem) {
        items = [...items, queueItem]
      }
      if (canViewVisitTeamQueue && !hasConveyanceAuditItem) {
        items = [...items, conveyanceAuditItem]
      }
      if (canViewVisitTeamQueue && !hasSettingsItem) {
        items = [...items, settingsItem]
      }
      return {
        ...group,
        items,
      }
    })
    return addConveyanceLink(adjusted)
  }, [
    canViewJrArchitectLeaderPages,
    canViewVisitTeamQueue,
    isSpecialistDesignConsultants,
    isVisits,
    isProcurement,
    canViewProcurementLeaderPages,
    isSiteEngineer,
    isElectrician,
    isBoq,
    canViewBoqLeaderPages,
    role,
  ])

  useEffect(() => {
    if (!isVisits && role !== 'Jr Architect' && !isBoq && !isProcurement) return
    let active = true
    fetch('/api/me', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null
        const payload = (await response.json()) as {
          userRoles?: Array<{ role?: { name?: string | null } | null }>
          userDepartments?: Array<{ department?: { name?: string | null } | null }>
        }
        if (!active) return null
        const roleNames = Array.isArray(payload?.userRoles)
          ? payload.userRoles
              .map((entry) => entry?.role?.name)
              .filter((name): name is string => Boolean(name))
          : []
        const deptNames = Array.isArray(payload?.userDepartments)
          ? payload.userDepartments
              .map((entry) => entry?.department?.name)
              .filter((name): name is string => Boolean(name))
          : []
        if (isVisits) {
          setCanViewVisitTeamQueue(hasVisitTeamLeadershipRole(roleNames))
        }
        if (role === 'Jr Architect') {
          setCanViewJrArchitectLeaderPages(hasJrArchitectureLeaderRole(roleNames))
        }
        if (isBoq) {
          setCanViewBoqLeaderPages(hasBoqLeaderRole(roleNames, deptNames))
        }
        if (isProcurement) {
          setCanViewProcurementLeaderPages(hasProcurementLeaderRole(roleNames, deptNames))
        }
        return null
      })
      .catch(() => {
        if (!active) return
        if (isVisits) {
          setCanViewVisitTeamQueue(false)
        }
        if (role === 'Jr Architect') {
          setCanViewJrArchitectLeaderPages(false)
        }
        if (isBoq) {
          setCanViewBoqLeaderPages(false)
        }
        if (isProcurement) {
          setCanViewProcurementLeaderPages(false)
        }
      })

    return () => {
      active = false
    }
  }, [isVisits, role, isBoq, isProcurement])

  const closeOnSmallScreens = () => {
    if (!isLargeScreen) {
      onOpenChange(false)
    }
  }

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={closeOnSmallScreens}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed top-0 left-0 z-50 flex h-screen w-64 flex-col bg-sidebar text-sidebar-foreground transition-transform duration-300',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between h-16 px-4 border-b border-sidebar-border">
          <div>
            <h1 className="text-lg font-bold">OMS System</h1>
            <p className="text-xs text-muted-foreground">{role}</p>
          </div>
          <button
            onClick={() => onOpenChange(false)}
            className="rounded p-1 hover:bg-sidebar-accent"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-2 py-4 space-y-2 overflow-y-auto">
          {groups.map((group) => {
            const isOpen = openGroups[group.id] ?? group.defaultOpen ?? false
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenGroups((prev) => ({
                      ...prev,
                      [group.id]: !prev[group.id],
                    }))
                  }
                  className={cn(
                    'flex w-full items-center justify-between rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wide text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  )}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 transition-transform',
                      isOpen ? 'rotate-0' : '-rotate-90',
                    )}
                  />
                </button>
                {isOpen && (
                  <div className="space-y-1 pl-1">
                    {group.items.map((item) => {
                      const Icon = item.icon
                      const isActive =
                        pathname === item.href ||
                        pathname.startsWith(item.href + '/')
                      return (
                        <Button
                          key={item.href}
                          asChild
                          variant={isActive ? 'secondary' : 'ghost'}
                          className={cn(
                            'w-full justify-start gap-3',
                            isActive &&
                              'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent/90',
                          )}
                        >
                          <Link href={item.href} prefetch={false} onClick={closeOnSmallScreens}>
                            <Icon className="w-5 h-5" />
                            {item.label}
                          </Link>
                        </Button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        {/* Footer – theme toggle only */}
        <div className="space-y-2 border-t border-sidebar-border p-4">
          <div className="w-full flex justify-start items-center gap-1">
            <div
              className="relative inline-flex items-center cursor-pointer w-12 h-6 bg-gray-100 dark:bg-gray-700 rounded-full transition-colors duration-300"
              onClick={toggleTheme}
            >
              {mounted && (
                <div
                  className={`absolute w-5 h-5 bg-white dark:bg-gray-900 rounded-full  transform transition-transform duration-300 flex items-center justify-center 
                  ${theme === 'dark' ? 'translate-x-6 bg-gray-700' : 'translate-x-1'}`}
                >
                  {theme === 'dark' ? (
                    <Moon className="w-3 h-3 text-gray-100" />
                  ) : (
                    <Sun className="w-3 h-3 text-yellow-500" />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Spacer for desktop */}
      <div
        className={cn(
          'hidden lg:block transition-all duration-300',
          open ? 'w-64' : 'w-0',
        )}
      />
    </>
  )
}
