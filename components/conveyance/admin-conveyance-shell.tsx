'use client'

import React, { useState } from 'react'
import { Clock3, Wallet } from 'lucide-react'
import { ConveyanceVerificationModule } from '@/components/conveyance/conveyance-verification-module'
import { ConveyanceAuditLogsPanel } from '@/components/conveyance/conveyance-audit-logs-panel'
import { ACCOUNTS_DEFAULT_COLUMNS } from '@/lib/conveyance-columns'

export function AdminConveyanceShell() {
  const [activeTab, setActiveTab] = useState<'bills' | 'logs'>('bills')

  return (
    <div className="flex flex-col min-h-screen">
      {/* Top Switcher Bar */}
      <div className="border-b bg-background/95 px-3 sm:px-5 lg:px-6 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('bills')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'bills'
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Wallet className="h-4 w-4" />
            <span>Conveyance Bills</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'logs'
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Clock3 className="h-4 w-4" />
            <span>Activity &amp; Change Logs</span>
          </button>
        </div>
      </div>

      {activeTab === 'bills' ? (
        <ConveyanceVerificationModule
          roleTitle="Admin Conveyance"
          roleSubtitle="Audit submitted conveyance requests, approve/reject claims, disburse payments, and manage all records."
          departmentBadgeText="Admin Control"
          initialStatus="ALL"
          initialViewMode="list"
          dateBy="submitted"
          defaultColumns={ACCOUNTS_DEFAULT_COLUMNS}
          fullWidth
        />
      ) : (
        <ConveyanceAuditLogsPanel />
      )}
    </div>
  )
}
