'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Clock, Copy, KeyRound, ShieldCheck, Wallet, X } from 'lucide-react'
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
        className="max-h-[92vh] overflow-y-auto sm:max-w-[400px] rounded-2xl border border-slate-200/80 bg-white p-0 text-slate-900 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
      >
        {/* Premium Dark Navy-Indigo Header */}
        <div className="relative overflow-hidden rounded-t-2xl bg-gradient-to-br from-slate-900 via-[#1E1B4B] to-[#312E81] px-6 py-5 text-white">
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-amber-400/15 blur-2xl" />
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-400/15 text-amber-300 shadow-inner">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <DialogTitle className="text-base font-bold tracking-tight text-white">
                  Conveyance Payment OTP
                </DialogTitle>
                <p className="text-xs text-slate-300">
                  Verify payout amount before sharing
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close dialog"
              onClick={dismiss}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-200 transition-colors hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-4 p-6 pt-5">
          <DialogDescription className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
            Accounts has initiated your conveyance payout. Confirm the amount below, then read this 4-digit OTP to Accounts.
          </DialogDescription>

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
                <div key={otp.id} className="space-y-3.5">
                  {/* Champagne-Gold OTP Card */}
                  <div className="rounded-xl border border-amber-200/90 bg-gradient-to-b from-[#FFFDF7] to-[#FEF7E4] p-4 space-y-3.5 shadow-xs dark:border-amber-800/70 dark:from-amber-950/40 dark:to-amber-950/20">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                        <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                        <span>4-Digit Security Code</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/70 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-900 dark:border-amber-700 dark:bg-zinc-900/80 dark:text-amber-200">
                        <Clock className="h-3 w-3 text-amber-600" />
                        <span>
                          Exp.{' '}
                          {new Date(otp.expiresAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </span>
                    </div>

                    {/* 4 Elevated Digit Tiles */}
                    <div
                      className="grid grid-cols-4 gap-2.5"
                      aria-label={`One-time password ${digits.join(' ')}`}
                    >
                      {digits.map((digit, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-center rounded-xl border border-amber-300/80 bg-white py-3.5 font-mono text-[26px] font-black leading-none tabular-nums text-slate-900 shadow-[0_2px_8px_-2px_rgba(217,119,6,0.16)] dark:border-amber-700 dark:bg-zinc-900 dark:text-zinc-100"
                        >
                          {digit}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[11px] font-medium text-amber-900/75 dark:text-amber-200/80">
                        Keep this code private
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyOtp(otp)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-3 py-1 text-[11px] font-semibold text-indigo-700 shadow-2xs transition-all hover:border-indigo-300 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-zinc-900 dark:text-indigo-300 dark:hover:bg-zinc-800"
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

                  {/* Transaction Summary Card */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-4 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                        Total Payout
                      </span>
                      <span className="font-mono text-xl font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                        {money(otp.totalAmount)}
                      </span>
                    </div>

                    <div className="border-t border-slate-200/90 pt-2.5 space-y-1.5 dark:border-zinc-800">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Reference</span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 border border-slate-200/80 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 truncate">
                          {referenceLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Project</span>
                        <span className="font-semibold text-slate-900 dark:text-zinc-100 truncate max-w-[195px]">
                          {destinationLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400">Initiated by</span>
                        <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                          {otp.generatedByName}
                        </span>
                      </div>
                    </div>

                    {otp.requests.length > 1 && (
                      <div className="border-t border-slate-200/90 pt-2 space-y-1 max-h-24 overflow-y-auto dark:border-zinc-800">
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
          <div className="flex flex-col gap-2 pt-0.5">
            <Button
              type="button"
              onClick={dismiss}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#6C47FF] text-white font-semibold shadow-md shadow-indigo-500/20 hover:from-[#4338CA] hover:to-[#5B35F5]"
            >
              Confirm &amp; Close
            </Button>
            <Link
              href="/conveyance"
              onClick={dismiss}
              className="inline-flex w-full items-center justify-center gap-1.5 py-1.5 text-center text-xs font-medium text-slate-500 transition-colors hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Open Conveyance Ledger</span>
            </Link>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
