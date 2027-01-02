'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, KeyRound, Loader2, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import {
  INITIAL_PAYMENT_FORM_STATE,
  PaymentMethodFields,
  type PaymentFormState,
} from '@/components/conveyance/payment-method-fields'
import {
  parseConveyancePaymentDetails,
  type ConveyancePaymentAccountsConfig,
} from '@/lib/conveyance-payment'

export type OtpShortlistRequest = {
  id: string
  requesterId: string
  requesterName: string
  requesterBkashNumber?: string | null
  voucherNo: string | null
  clientName: string
  clientLocation: string
  amount: number
  approvedAmount: number | null
}

type UserOtpState = {
  otpId?: string
  expiresAt?: string
  generating: boolean
  verifying: boolean
  verified: boolean
  codeInput: string
  error?: string
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  requests: OtpShortlistRequest[]
  accounts: ConveyancePaymentAccountsConfig
  bkashPayoutStatus?: { configured: boolean; mode: 'sandbox' | 'production' } | null
  onOpenSettings: () => void
  onCompleted: () => void | Promise<void>
}

const money = (amount: number) =>
  `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`

export function ConveyanceOtpPaymentDialog({
  open,
  onOpenChange,
  requests,
  accounts,
  bkashPayoutStatus,
  onOpenSettings,
  onCompleted,
}: Props) {
  const [paymentForm, setPaymentForm] = useState<PaymentFormState>(INITIAL_PAYMENT_FORM_STATE)
  const [accountsNote, setAccountsNote] = useState('')
  const [userStates, setUserStates] = useState<Record<string, UserOtpState>>({})
  const [generatingAll, setGeneratingAll] = useState(false)

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        recipientId: string
        recipientName: string
        requests: OtpShortlistRequest[]
        totalAmount: number
      }
    >()
    for (const req of requests) {
      const existing = map.get(req.requesterId)
      const effective = req.approvedAmount ?? req.amount
      if (existing) {
        existing.requests.push(req)
        existing.totalAmount += effective
      } else {
        map.set(req.requesterId, {
          recipientId: req.requesterId,
          recipientName: req.requesterName,
          requests: [req],
          totalAmount: effective,
        })
      }
    }
    return [...map.values()]
  }, [requests])

  useEffect(() => {
    if (!open) return
    const savedNumbers = [
      ...new Set(
        requests
          .map((r) => r.requesterBkashNumber?.trim() || '')
          .filter(Boolean),
      ),
    ]
    setPaymentForm({
      ...INITIAL_PAYMENT_FORM_STATE,
      receiverMobileNumber: savedNumbers.length === 1 ? savedNumbers[0] : '',
    })
    setAccountsNote('')
    setUserStates({})
    setGeneratingAll(false)
  }, [open, requests])

  const allVerified = groups.length > 0 && groups.every((g) => userStates[g.recipientId]?.verified)
  const anyBusy =
    generatingAll ||
    Object.values(userStates).some((s) => s.generating || s.verifying)

  const generateOtpForUser = async (
    recipientId: string,
    requestIds: string[],
    silent = false,
  ) => {
    setUserStates((prev) => ({
      ...prev,
      [recipientId]: {
        ...(prev[recipientId] ?? { generating: false, verifying: false, verified: false, codeInput: '' }),
        generating: true,
        error: undefined,
      },
    }))
    try {
      const response = await fetch('/api/conveyance/payment-otp/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId, requestIds }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'Could not generate OTP')
      }
      setUserStates((prev) => ({
        ...prev,
        [recipientId]: {
          ...(prev[recipientId] ?? { generating: false, verifying: false, verified: false, codeInput: '' }),
          otpId: data.otp.id,
          expiresAt: data.otp.expiresAt,
          generating: false,
          codeInput: '',
          error: undefined,
        },
      }))
      if (!silent) {
        toast.success('4-digit OTP sent to the employee')
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not generate OTP'
      setUserStates((prev) => ({
        ...prev,
        [recipientId]: {
          ...(prev[recipientId] ?? { generating: false, verifying: false, verified: false, codeInput: '' }),
          generating: false,
          error: msg,
        },
      }))
      if (!silent) toast.error(msg)
    }
  }

  const generateAllOtps = async () => {
    const pendingGroups = groups.filter((g) => !userStates[g.recipientId]?.verified)
    if (pendingGroups.length === 0) return
    setGeneratingAll(true)
    try {
      await Promise.all(
        pendingGroups.map((g) =>
          generateOtpForUser(
            g.recipientId,
            g.requests.map((r) => r.id),
            true,
          ),
        ),
      )
      toast.success(`OTP generated for ${pendingGroups.length} ${pendingGroups.length === 1 ? 'employee' : 'employees'}`)
    } finally {
      setGeneratingAll(false)
    }
  }

  const verifyOtpForUser = async (recipientId: string) => {
    const state = userStates[recipientId]
    if (!state?.otpId) {
      toast.error('Generate an OTP first.')
      return
    }
    const code = state.codeInput.trim()
    if (!/^\d{4}$/.test(code)) {
      toast.error('Enter the 4-digit OTP from the employee.')
      return
    }

    const parsedPayment = parseConveyancePaymentDetails(paymentForm, accounts)
    if (!parsedPayment.ok) {
      toast.error(parsedPayment.error)
      return
    }

    setUserStates((prev) => ({
      ...prev,
      [recipientId]: {
        ...prev[recipientId],
        verifying: true,
        error: undefined,
      },
    }))

    try {
      const response = await fetch('/api/conveyance/payment-otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otpId: state.otpId,
          code,
          paymentDetails: {
            ...parsedPayment.details,
            ...(paymentForm.bkashDirectPayout &&
            parsedPayment.details.method === 'MOBILE_BANKING' &&
            parsedPayment.details.mobileProvider === 'bKash'
              ? { bkashDirectPayout: true }
              : {}),
          },
          accountsNote: accountsNote.trim() || undefined,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || 'Could not verify OTP')
      }

      setUserStates((prev) => ({
        ...prev,
        [recipientId]: {
          ...prev[recipientId],
          verifying: false,
          verified: true,
          error: undefined,
        },
      }))

      toast.success(
        `${data.paidCount} ${data.paidCount === 1 ? 'request' : 'requests'} marked Paid`,
      )
      await onCompleted()
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not verify OTP'
      setUserStates((prev) => ({
        ...prev,
        [recipientId]: {
          ...prev[recipientId],
          verifying: false,
          error: msg,
        },
      }))
      toast.error(msg)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!anyBusy) onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Pay Conveyances with Employee OTP</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            One 4-digit OTP is generated per employee for their grouped conveyances (valid for 30 minutes). Enter the OTP shared by each employee to mark their conveyances as Paid.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
            <PaymentMethodFields
              value={paymentForm}
              onChange={setPaymentForm}
              accounts={accounts}
              bkashPayoutStatus={bkashPayoutStatus}
              onOpenSettings={onOpenSettings}
            />
            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">
                Disbursement Note (Optional)
              </label>
              <Textarea
                placeholder="Add payment reference or remarks..."
                value={accountsNote}
                onChange={(e) => setAccountsNote(e.target.value)}
                className="h-14 resize-none text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              Employee Shortlist ({groups.length} {groups.length === 1 ? 'person' : 'people'} · {requests.length} {requests.length === 1 ? 'request' : 'requests'})
            </span>
            {groups.length > 1 && !allVerified && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void generateAllOtps()}
                disabled={anyBusy}
                className="h-7 gap-1.5 text-xs"
              >
                {generatingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                <span>Generate OTP for All</span>
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {groups.map((group) => {
              const st = userStates[group.recipientId] ?? {
                generating: false,
                verifying: false,
                verified: false,
                codeInput: '',
              }

              return (
                <div
                  key={group.recipientId}
                  className={`rounded-lg border p-3 space-y-2.5 ${
                    st.verified
                      ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                      : 'bg-card'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-foreground">
                        {group.recipientName}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {group.requests.length} {group.requests.length === 1 ? 'conveyance' : 'conveyances'} · Total{' '}
                        <strong className="font-mono text-foreground">{money(group.totalAmount)}</strong>
                      </div>
                    </div>

                    {st.verified ? (
                      <Badge className="bg-emerald-600 text-white gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        Paid & Confirmed
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant={st.otpId ? 'outline' : 'default'}
                        disabled={st.generating || st.verifying}
                        onClick={() =>
                          void generateOtpForUser(
                            group.recipientId,
                            group.requests.map((r) => r.id),
                          )
                        }
                        className="h-7 gap-1.5 text-xs"
                      >
                        {st.generating ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : st.otpId ? (
                          <RefreshCw className="h-3 w-3" />
                        ) : (
                          <KeyRound className="h-3 w-3" />
                        )}
                        <span>{st.otpId ? 'Regenerate OTP' : 'Generate OTP'}</span>
                      </Button>
                    )}
                  </div>

                  <div className="rounded border bg-background/70 px-2.5 py-1.5 space-y-1 max-h-28 overflow-y-auto">
                    {group.requests.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-muted-foreground">
                          <span className="font-mono text-foreground">
                            {r.voucherNo || `CHQ-${r.id.slice(-6).toUpperCase()}`}
                          </span>{' '}
                          · {r.clientName} ({r.clientLocation})
                        </span>
                        <span className="font-mono font-semibold text-foreground shrink-0">
                          {money(r.approvedAmount ?? r.amount)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {st.otpId && !st.verified && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="Enter 4-digit OTP"
                        value={st.codeInput}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
                          setUserStates((prev) => ({
                            ...prev,
                            [group.recipientId]: {
                              ...prev[group.recipientId],
                              codeInput: digits,
                              error: undefined,
                            },
                          }))
                        }}
                        className="h-8 w-full sm:w-40 font-mono text-sm tracking-widest text-center"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={st.verifying || st.codeInput.length !== 4}
                        onClick={() => void verifyOtpForUser(group.recipientId)}
                        className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        {st.verifying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wallet className="h-3.5 w-3.5" />
                        )}
                        <span>Confirm & Mark Paid</span>
                      </Button>
                      {st.expiresAt && (
                        <span className="text-[10px] text-muted-foreground sm:ml-auto">
                          Expires at{' '}
                          {new Date(st.expiresAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                  )}

                  {st.error && (
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {st.error}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant={allVerified ? 'default' : 'outline'}
            size="sm"
            disabled={anyBusy}
            onClick={() => onOpenChange(false)}
          >
            {allVerified ? 'Done' : 'Close'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
