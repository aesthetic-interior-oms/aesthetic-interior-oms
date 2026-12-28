'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'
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
        className="max-h-[90vh] overflow-y-auto sm:max-w-[360px] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Payment OTP
            </DialogTitle>
            <button
              type="button"
              aria-label="Close"
              onClick={dismiss}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <DialogDescription className="text-xs text-slate-500 dark:text-zinc-400">
            Share this code with Accounts to confirm your payout.
          </DialogDescription>

          <div className="space-y-4">
            {otps.map((otp) => {
              const digits = otp.code.padEnd(4, ' ').slice(0, 4).split('')
              const isCopied = copiedId === otp.id
              const firstReq = otp.requests[0]
              const extraCount = Math.max(0, otp.requests.length - 1)
              const projectLabel = firstReq
                ? `${firstReq.clientName}${extraCount > 0 ? ` (+${extraCount})` : ''}`
                : '—'

              return (
                <div key={otp.id} className="space-y-3">
                  <div
                    className="grid grid-cols-4 gap-2.5"
                    aria-label={`One-time password ${digits.join(' ')}`}
                  >
                    {digits.map((digit, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-3 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {digit}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                    <span>
                      Exp.{' '}
                      {new Date(otp.expiresAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyOtp(otp)}
                      className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 space-y-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-zinc-400">Payout</span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                        {money(otp.totalAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500 dark:text-zinc-400">Project</span>
                      <span className="truncate font-medium text-slate-800 dark:text-zinc-200">
                        {projectLabel}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <Button
            type="button"
            onClick={dismiss}
            className="w-full h-10 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
