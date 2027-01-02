'use client'

import React, { useMemo, useState } from 'react'
import { History, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { ConveyancePaymentDetails } from '@/lib/conveyance-payment'

export type PaymentLogItem = {
  id: string
  voucherNo: string | null
  requesterName: string
  clientName: string
  amount: number
  paidAt: string | null
  reviewedByName: string | null
  accountsNote: string | null
  paymentDetails: ConveyancePaymentDetails | null
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: PaymentLogItem[]
  formatDate: (value: string | null | undefined) => string
  formatMoney: (value: number) => string
}

export function PaymentLogDialog({
  open,
  onOpenChange,
  items,
  formatDate,
  formatMoney,
}: Props) {
  const [query, setQuery] = useState('')

  const paidItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => {
      const pd = item.paymentDetails
      return (
        (item.voucherNo ?? '').toLowerCase().includes(q) ||
        item.requesterName.toLowerCase().includes(q) ||
        item.clientName.toLowerCase().includes(q) ||
        (pd?.method ?? '').toLowerCase().includes(q) ||
        (pd?.mobileProvider ?? '').toLowerCase().includes(q) ||
        (pd?.ourMobileNumber ?? '').toLowerCase().includes(q) ||
        (pd?.receiverMobileNumber ?? '').toLowerCase().includes(q) ||
        (pd?.ourBankName ?? '').toLowerCase().includes(q) ||
        (pd?.ourBankAccountNumber ?? '').toLowerCase().includes(q) ||
        (pd?.receiverBankName ?? '').toLowerCase().includes(q) ||
        (pd?.receiverAccountNumber ?? '').toLowerCase().includes(q)
      )
    })
  }, [items, query])

  const totalPaid = useMemo(
    () => paidItems.reduce((sum, item) => sum + item.amount, 0),
    [paidItems],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            <span>Conveyance Payment Log</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Complete log of disbursed conveyance payments, including payment method, our source account, and receiver details.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search voucher, employee, bank, mobile..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="text-xs font-mono text-muted-foreground">
            {paidItems.length} {paidItems.length === 1 ? 'payment' : 'payments'} · Total:{' '}
            <strong className="text-foreground">{formatMoney(totalPaid)}</strong>
          </div>
        </div>

        <div className="flex-1 overflow-auto rounded-md border">
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-100 dark:bg-zinc-900 text-left font-semibold text-slate-700 dark:text-zinc-200">
              <tr>
                <th className="border-b p-2.5">Paid Date</th>
                <th className="border-b p-2.5">Voucher</th>
                <th className="border-b p-2.5">Employee / Project</th>
                <th className="border-b p-2.5 text-right">Amount</th>
                <th className="border-b p-2.5">Method</th>
                <th className="border-b p-2.5">Paid From (Our Account)</th>
                <th className="border-b p-2.5">Paid To (Receiver)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paidItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    No paid conveyance records match the current filter.
                  </td>
                </tr>
              ) : (
                paidItems.map((item) => {
                  const pd = item.paymentDetails
                  return (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="p-2.5 font-mono whitespace-nowrap">
                        {formatDate(item.paidAt)}
                      </td>
                      <td className="p-2.5 font-mono font-semibold whitespace-nowrap">
                        {item.voucherNo ? `№ ${item.voucherNo}` : `CHQ-${item.id.slice(-6).toUpperCase()}`}
                      </td>
                      <td className="p-2.5">
                        <div className="font-medium text-foreground">{item.requesterName}</div>
                        <div className="text-[11px] text-muted-foreground">{item.clientName}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold whitespace-nowrap">
                        {formatMoney(item.amount)}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        {!pd ? (
                          <span className="text-muted-foreground">—</span>
                        ) : pd.method === 'CASH' ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Cash
                          </Badge>
                        ) : pd.method === 'MOBILE_BANKING' ? (
                          <Badge variant="outline" className="text-[10px]">
                            {pd.mobileProvider ?? 'Mobile'}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            Bank
                          </Badge>
                        )}
                      </td>
                      <td className="p-2.5 text-[11px]">
                        {!pd ? (
                          <span className="text-muted-foreground">Legacy / Not recorded</span>
                        ) : pd.method === 'CASH' ? (
                          <span className="text-muted-foreground">Cash Counter</span>
                        ) : pd.method === 'MOBILE_BANKING' ? (
                          <div>
                            <div className="font-mono font-medium text-foreground">
                              {pd.mobileProvider} · {pd.ourMobileNumber}
                            </div>
                            <div className="text-muted-foreground">{pd.ourAccountName}</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-foreground">{pd.ourBankName}</div>
                            <div className="font-mono text-muted-foreground">
                              {pd.ourBankAccountName} · № {pd.ourBankAccountNumber}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-[11px]">
                        {!pd || pd.method === 'CASH' ? (
                          <span className="text-muted-foreground">—</span>
                        ) : pd.method === 'MOBILE_BANKING' ? (
                          <div className="space-y-0.5">
                            <div className="font-mono text-foreground">
                              {pd.mobileProvider}: {pd.receiverMobileNumber}
                            </div>
                            {pd.bkashTrxId && (
                              <div className="text-[10px] font-mono text-pink-700 dark:text-pink-400 font-semibold">
                                TrxID: {pd.bkashTrxId}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-foreground">{pd.receiverBankName}</div>
                            <div className="font-mono text-muted-foreground">
                              {pd.receiverAccountName} · № {pd.receiverAccountNumber}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  )
}
