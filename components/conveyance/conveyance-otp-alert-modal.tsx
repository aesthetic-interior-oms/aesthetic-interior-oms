'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Clock, Copy, KeyRound, Wallet, X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export type ActivePaymentOtp = {
  id: string
  code: string
  totalAmount: number
  expiresAt: string
  createdAt: string
  generatedByName: string
  requests: Array<{
    id: string
    voucherNo: string | null
    clientName: string
    clientLocation: string
    amount: number
    approvedAmount: number | null
  }>
}

const money = (amount: number) =>
  `৳ ${amount.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function ConveyanceOtpAlertModal() {
  const [otps, setOtps] = useState<ActivePaymentOtp[]>([])
  const [open, setOpen] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const checkOtps = useCallback(async () => {
    try {
      const response = await fetch('/api/conveyance/payment-otp', { cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json().catch(() => null)
      if (!data?.success || !Array.isArray(data.otps)) return
      const active = data.otps as ActivePaymentOtp[]
      setOtps(active)
      if (active.length === 0) {
        setOpen(false)
        return
      }
      const hasUndismissed = active.some((otp) => {
        try {
          return sessionStorage.getItem(`dismissed-conveyance-otp-${otp.id}`) !== '1'
        } catch {
          return true
        }
      })
      if (hasUndismissed) {
        setOpen(true)
      }
    } catch {
      // ignore transient network errors
    }
  }, [])

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void checkOtps()
    }, 0)
    const onFocus = () => void checkOtps()
    window.addEventListener('focus', onFocus)
    const interval = window.setInterval(() => void checkOtps(), 45000)
    return () => {
      window.clearTimeout(initial)
      window.removeEventListener('focus', onFocus)
      window.clearInterval(interval)
    }
  }, [checkOtps])

  const dismiss = () => {
    for (const otp of otps) {
      try {
        sessionStorage.setItem(`dismissed-conveyance-otp-${otp.id}`, '1')
      } catch {
        // ignore storage errors
      }
    }
    setOpen(false)
  }

  const copyOtp = async (otp: ActivePaymentOtp) => {
    try {
      await navigator.clipboard.writeText(otp.code)
      setCopiedId(otp.id)
      window.setTimeout(() => setCopiedId((prev) => (prev === otp.id ? null : prev)), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  if (otps.length === 0) return null

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss() }}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[92vh] overflow-y-auto sm:max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <div className="flex flex-col gap-4">
          {/* Modal Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <DialogTitle className="text-base font-bold leading-tight text-slate-900 dark:text-zinc-100">
                  Conveyance Payment OTP
                </DialogTitle>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Verify payout before sharing
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close dialog"
              onClick={dismiss}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Instruction */}
          <DialogDescription className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
            Accounts has initiated your conveyance payment. Confirm the amount below, then read this 4-digit OTP to Accounts.
          </DialogDescription>

          {/* OTP Cards */}
          <div className="space-y-4">
            {otps.map((otp) => {
              const digits = otp.code.padEnd(4, ' ').slice(0, 4).split('')
              const isCopied = copiedId === otp.id
              const firstReq = otp.requests[0]
              const extraCount = Math.max(0, otp.requests.length - 1)
              const referenceLabel = firstReq
                ? `${firstReq.voucherNo || `CHQ-${firstReq.id.slice(-6).toUpperCase()}`}${extraCount > 0 ? ` (+${extraCount} more)` : ''}`
                : '—'
              const destinationLabel = firstReq
                ? `${firstReq.clientName}${extraCount > 0 ? ` (+${extraCount})` : ''}`
                : '—'

              return (
                <div key={otp.id} className="space-y-3">
                  {/* Focal Point: 4-Digit OTP Card */}
                  <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 space-y-3 dark:border-amber-800/80 dark:bg-amber-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                        4-Digit OTP
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                        <Clock className="h-3 w-3" />
                        <span>
                          Exp.{' '}
                          {new Date(otp.expiresAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </span>
                    </div>

                    {/* 4 Individual Digit Tiles */}
                    <div
                      className="grid grid-cols-4 gap-2"
                      aria-label={`One-time password ${digits.join(' ')}`}
                    >
                      {digits.map((digit, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-center rounded-lg border border-amber-300 bg-white py-3 font-mono text-2xl font-black tabular-nums text-slate-900 shadow-xs dark:border-amber-700 dark:bg-zinc-900 dark:text-zinc-100"
                        >
                          {digit}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-amber-900/80 dark:text-amber-200/80">
                        Keep this code private
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyOtp(otp)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy OTP</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Clean Transaction Summary */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                        Total Payout
                      </span>
                      <span className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-zinc-100">
                        {money(otp.totalAmount)}
                      </span>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5 space-y-1.5 dark:border-zinc-800">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Reference</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-zinc-100 truncate">
                          {referenceLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Project</span>
                        <span className="font-medium text-slate-900 dark:text-zinc-100 truncate max-w-[190px]">
                          {destinationLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Initiated by</span>
                        <span className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                          {otp.generatedByName}
                        </span>
                      </div>
                    </div>

                    {otp.requests.length > 1 && (
                      <div className="border-t border-slate-200 pt-2 space-y-1 max-h-24 overflow-y-auto dark:border-zinc-800">
                        {otp.requests.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate text-slate-500 dark:text-zinc-400">
                              <span className="font-mono text-slate-800 dark:text-zinc-200">
                                {r.voucherNo || `CHQ-${r.id.slice(-6).toUpperCase()}`}
                              </span>{' '}
                              · {r.clientName}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 shrink-0">
                              {money(r.approvedAmount ?? r.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1">
            <Button
              type="button"
              onClick={dismiss}
              className="w-full h-10 rounded-lg font-semibold"
            >
              Confirm &amp; Close
            </Button>
            <Link
              href="/conveyance"
              onClick={dismiss}
              className="inline-flex w-full items-center justify-center gap-1.5 py-1 text-center text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Open Conveyance</span>
            </Link>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
