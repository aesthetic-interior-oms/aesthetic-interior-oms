'use client'

import React from 'react'
import { Building2, Settings, Smartphone, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type {
  ConveyancePaymentAccountsConfig,
  ConveyancePaymentMethod,
} from '@/lib/conveyance-payment'

export type PaymentFormState = {
  method: ConveyancePaymentMethod
  ourAccountId: string
  receiverMobileNumber: string
  bkashDirectPayout: boolean
  receiverBankName: string
  receiverAccountName: string
  receiverAccountNumber: string
}

export const INITIAL_PAYMENT_FORM_STATE: PaymentFormState = {
  method: 'CASH',
  ourAccountId: '',
  receiverMobileNumber: '',
  bkashDirectPayout: false,
  receiverBankName: '',
  receiverAccountName: '',
  receiverAccountNumber: '',
}

type Props = {
  value: PaymentFormState
  onChange: (next: PaymentFormState) => void
  accounts: ConveyancePaymentAccountsConfig
  onOpenSettings: () => void
  bkashPayoutStatus?: { configured: boolean; mode: 'sandbox' | 'production' } | null
  disabled?: boolean
}

export function PaymentMethodFields({
  value,
  onChange,
  accounts,
  onOpenSettings,
  bkashPayoutStatus,
  disabled = false,
}: Props) {
  const selectedMobile = accounts.mobileBanking.find((a) => a.id === value.ourAccountId)

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <label className="font-semibold text-foreground">Payment Method *</label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 gap-1 px-2 text-[11px] text-primary"
          onClick={onOpenSettings}
          disabled={disabled}
        >
          <Settings className="h-3 w-3" />
          <span>Manage Our Accounts</span>
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({
              ...value,
              method: 'CASH',
              ourAccountId: '',
            })
          }
          className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 font-medium transition-colors ${
            value.method === 'CASH'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-background hover:bg-muted text-foreground'
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          <span>Cash</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({
              ...value,
              method: 'MOBILE_BANKING',
              ourAccountId: accounts.mobileBanking[0]?.id ?? '',
            })
          }
          className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 font-medium transition-colors ${
            value.method === 'MOBILE_BANKING'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-background hover:bg-muted text-foreground'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>Mobile Banking</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({
              ...value,
              method: 'BANK',
              ourAccountId: accounts.bankAccounts[0]?.id ?? '',
            })
          }
          className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-2 font-medium transition-colors ${
            value.method === 'BANK'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-background hover:bg-muted text-foreground'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>Bank</span>
        </button>
      </div>

      {value.method === 'CASH' && (
        <p className="text-[11px] text-muted-foreground">
          Paid in cash. No additional account details required.
        </p>
      )}

      {value.method === 'MOBILE_BANKING' && (
        <div className="space-y-2.5 pt-1">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-foreground">
              Paid From (Our Mobile Banking Account) *
            </label>
            {accounts.mobileBanking.length === 0 ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                <span>No mobile banking accounts configured yet.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={onOpenSettings}
                >
                  Add Account
                </Button>
              </div>
            ) : (
              <Select
                value={value.ourAccountId}
                onValueChange={(ourAccountId) => onChange({ ...value, ourAccountId })}
                disabled={disabled}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="Select our bKash / Nagad / Rocket account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.mobileBanking.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.provider} — {acc.mobileNumber} ({acc.accountName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-foreground">
              {selectedMobile ? `${selectedMobile.provider} — ` : ''}Receiver&apos;s Mobile Number *
            </label>
            <Input
              value={value.receiverMobileNumber}
              onChange={(e) =>
                onChange({ ...value, receiverMobileNumber: e.target.value })
              }
              placeholder="e.g., 017XXXXXXXX"
              className="h-8 text-xs bg-background"
              maxLength={30}
              disabled={disabled}
            />
          </div>

          {selectedMobile?.provider === 'bKash' && (
            <div className="rounded-md border border-pink-200 dark:border-pink-900 bg-pink-50/60 dark:bg-pink-950/20 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={value.bkashDirectPayout}
                    disabled={disabled || !bkashPayoutStatus?.configured}
                    onChange={(e) =>
                      onChange({ ...value, bkashDirectPayout: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-pink-600 cursor-pointer disabled:opacity-50"
                  />
                  <span>Send money directly via bKash B2C Payout API</span>
                </label>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border bg-background text-muted-foreground">
                  {bkashPayoutStatus?.configured
                    ? `API Ready (${bkashPayoutStatus.mode})`
                    : 'API Credentials Pending'}
                </span>
              </div>
              {!bkashPayoutStatus?.configured ? (
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  To transfer money directly from Aesthetic CRM, add your bKash B2C Payout credentials (
                  <code className="font-mono">BKASH_PAYOUT_APP_KEY</code>,{' '}
                  <code className="font-mono">BKASH_PAYOUT_APP_SECRET</code>,{' '}
                  <code className="font-mono">BKASH_PAYOUT_USERNAME</code>,{' '}
                  <code className="font-mono">BKASH_PAYOUT_PASSWORD</code>) in Vercel Environment Variables. Until then, payments are recorded manually.
                </p>
              ) : value.bkashDirectPayout ? (
                <p className="text-[10px] text-pink-700 dark:text-pink-300">
                  Clicking Confirm will immediately send the approved ৳ amount to the receiver&apos;s bKash number and log the bKash TrxID.
                </p>
              ) : (
                <p className="text-[10px] text-muted-foreground">
                  Unchecked: records the bKash payment manually without calling the bKash API.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {value.method === 'BANK' && (
        <div className="space-y-2.5 pt-1">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-foreground">
              Paid From (Our Bank Account) *
            </label>
            {accounts.bankAccounts.length === 0 ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-2 text-[11px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                <span>No bank accounts configured yet.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={onOpenSettings}
                >
                  Add Account
                </Button>
              </div>
            ) : (
              <Select
                value={value.ourAccountId}
                onValueChange={(ourAccountId) => onChange({ ...value, ourAccountId })}
                disabled={disabled}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="Select our bank account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.bankAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.bankName} — {acc.accountName} (№ {acc.accountNumber})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-foreground">
                Receiver Bank Name *
              </label>
              <Input
                value={value.receiverBankName}
                onChange={(e) =>
                  onChange({ ...value, receiverBankName: e.target.value })
                }
                placeholder="Bank Name"
                className="h-8 text-xs bg-background"
                maxLength={120}
                disabled={disabled}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-foreground">
                Receiver Account Name *
              </label>
              <Input
                value={value.receiverAccountName}
                onChange={(e) =>
                  onChange({ ...value, receiverAccountName: e.target.value })
                }
                placeholder="Account Name"
                className="h-8 text-xs bg-background"
                maxLength={120}
                disabled={disabled}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-foreground">
                Receiver Account No *
              </label>
              <Input
                value={value.receiverAccountNumber}
                onChange={(e) =>
                  onChange({ ...value, receiverAccountNumber: e.target.value })
                }
                placeholder="Account Number"
                className="h-8 text-xs bg-background"
                maxLength={60}
                disabled={disabled}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
