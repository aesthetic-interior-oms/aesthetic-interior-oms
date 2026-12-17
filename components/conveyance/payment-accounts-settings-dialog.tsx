'use client'

import React, { useEffect, useState } from 'react'
import { Building2, Loader2, Plus, Settings, Smartphone, Trash2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  EMPTY_PAYMENT_ACCOUNTS_CONFIG,
  type ConveyancePaymentAccountsConfig,
  type MobileBankingProvider,
} from '@/lib/conveyance-payment'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialAccounts: ConveyancePaymentAccountsConfig
  onSaved: (accounts: ConveyancePaymentAccountsConfig) => void
}

const makeId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `acc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

export function PaymentAccountsSettingsDialog({
  open,
  onOpenChange,
  initialAccounts,
  onSaved,
}: Props) {
  const [draft, setDraft] = useState<ConveyancePaymentAccountsConfig>(EMPTY_PAYMENT_ACCOUNTS_CONFIG)
  const [saving, setSaving] = useState(false)

  // New Mobile Banking form state
  const [provider, setProvider] = useState<MobileBankingProvider>('bKash')
  const [mobileNumber, setMobileNumber] = useState('')
  const [mobileAccountName, setMobileAccountName] = useState('')

  // New Bank Account form state
  const [bankName, setBankName] = useState('')
  const [bankAccountName, setBankAccountName] = useState('')
  const [bankAccountNumber, setBankAccountNumber] = useState('')

  useEffect(() => {
    if (open) {
      setDraft({
        mobileBanking: [...(initialAccounts?.mobileBanking ?? [])],
        bankAccounts: [...(initialAccounts?.bankAccounts ?? [])],
      })
    }
  }, [open, initialAccounts])

  const handleAddMobile = () => {
    const num = mobileNumber.trim()
    const name = mobileAccountName.trim()
    if (!num) {
      toast.error('Please enter our mobile number.')
      return
    }
    if (!name) {
      toast.error('Please enter the account name.')
      return
    }
    setDraft((prev) => ({
      ...prev,
      mobileBanking: [
        ...prev.mobileBanking,
        { id: makeId(), provider, mobileNumber: num, accountName: name },
      ],
    }))
    setMobileNumber('')
    setMobileAccountName('')
  }

  const handleRemoveMobile = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      mobileBanking: prev.mobileBanking.filter((a) => a.id !== id),
    }))
  }

  const handleAddBank = () => {
    const bName = bankName.trim()
    const aName = bankAccountName.trim()
    const aNum = bankAccountNumber.trim()
    if (!bName) {
      toast.error('Please enter the Bank Name.')
      return
    }
    if (!aName) {
      toast.error('Please enter the Account Name.')
      return
    }
    if (!aNum) {
      toast.error('Please enter the Account Number.')
      return
    }
    setDraft((prev) => ({
      ...prev,
      bankAccounts: [
        ...prev.bankAccounts,
        { id: makeId(), bankName: bName, accountName: aName, accountNumber: aNum },
      ],
    }))
    setBankName('')
    setBankAccountName('')
    setBankAccountNumber('')
  }

  const handleRemoveBank = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter((a) => a.id !== id),
    }))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const response = await fetch('/api/conveyance/payment-accounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accounts: draft }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not save payment accounts')
      }
      toast.success('Our payment accounts saved.')
      onSaved(data.accounts)
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save payment accounts')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-primary" />
            <span>Settings — Manage Our Accounts</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Configure the company accounts used to disburse conveyance payments. These accounts will be selectable when marking requests as Paid.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-xs">
          {/* 1. Cash */}
          <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-md bg-emerald-100 dark:bg-emerald-950/60 p-2 text-emerald-700 dark:text-emerald-400">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <div className="font-semibold text-foreground">1. Cash</div>
                <div className="text-[11px] text-muted-foreground">
                  Always available. No additional account information is required.
                </div>
              </div>
            </div>
            <Badge variant="secondary" className="text-[10px]">
              Built-in
            </Badge>
          </div>

          {/* 2. Mobile Banking */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Smartphone className="h-4 w-4 text-primary" />
                <span>2. Mobile Banking Accounts (bKash / Nagad / Rocket)</span>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono">
                {draft.mobileBanking.length} saved
              </Badge>
            </div>

            {draft.mobileBanking.length > 0 ? (
              <div className="space-y-1.5">
                {draft.mobileBanking.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Badge variant="secondary" className="text-[10px]">
                        {acc.provider}
                      </Badge>
                      <span className="font-mono font-semibold text-foreground">
                        {acc.mobileNumber}
                      </span>
                      <span className="text-muted-foreground">— {acc.accountName}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      onClick={() => handleRemoveMobile(acc.id)}
                      title="Remove account"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground italic">
                No mobile banking accounts added yet.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t">
              <div className="sm:col-span-3">
                <Select
                  value={provider}
                  onValueChange={(v) => setProvider(v as MobileBankingProvider)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bKash">bKash</SelectItem>
                    <SelectItem value="Nagad">Nagad</SelectItem>
                    <SelectItem value="Rocket">Rocket</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-4">
                <Input
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="Our mobile number"
                  className="h-8 text-xs"
                  maxLength={30}
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  value={mobileAccountName}
                  onChange={(e) => setMobileAccountName(e.target.value)}
                  placeholder="Account name"
                  className="h-8 text-xs"
                  maxLength={100}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 w-full gap-1 text-xs"
                  onClick={handleAddMobile}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </div>
          </div>

          {/* 3. Bank Accounts */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Building2 className="h-4 w-4 text-primary" />
                <span>3. Bank Accounts</span>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono">
                {draft.bankAccounts.length} saved
              </Badge>
            </div>

            {draft.bankAccounts.length > 0 ? (
              <div className="space-y-1.5">
                {draft.bankAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground">{acc.bankName}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {acc.accountName} · № {acc.accountNumber}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50 shrink-0"
                      onClick={() => handleRemoveBank(acc.id)}
                      title="Remove bank account"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground italic">
                No bank accounts added yet.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t">
              <div className="sm:col-span-3">
                <Input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Bank Name"
                  className="h-8 text-xs"
                  maxLength={120}
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  placeholder="Account Name"
                  className="h-8 text-xs"
                  maxLength={120}
                />
              </div>
              <div className="sm:col-span-3">
                <Input
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="Account Number"
                  className="h-8 text-xs"
                  maxLength={60}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-8 w-full gap-1 text-xs"
                  onClick={handleAddBank}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={saving}
            className="gap-1.5"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Save Accounts</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
