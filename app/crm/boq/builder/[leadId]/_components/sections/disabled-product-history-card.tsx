'use client'

import { Lock, History } from 'lucide-react'
import type { HistoricalRequisitionItem } from '@/lib/boq-service'

export function DisabledProductHistoryCard({
  disabledNote,
  historicalItems,
}: {
  disabledNote?: string | null
  historicalItems: HistoricalRequisitionItem[]
}) {
  return (
    <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/60 p-4 space-y-3">
      <div className="flex flex-wrap items-start gap-2.5">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Product Disabled in Updated Agreement Quotation (View History Only)
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {disabledNote ||
              'This product was disabled in the Agreement Quotation. Existing requisition records remain visible for reference, but adding, editing, or deleting requisitions is locked.'}
          </p>
        </div>
      </div>

      {historicalItems.length > 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-background/80 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-200/60 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <History className="w-3.5 h-3.5" />
              Previously Created Requisitions ({historicalItems.length})
            </span>
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              Read-Only Record
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                <tr>
                  <th className="px-3 py-2 font-bold">Batch</th>
                  <th className="px-3 py-2 font-bold">Category</th>
                  <th className="px-3 py-2 font-bold">Material</th>
                  <th className="px-3 py-2 font-bold text-right">Qty</th>
                  <th className="px-3 py-2 font-bold text-right">Purchased</th>
                  <th className="px-3 py-2 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {historicalItems.map((hi) => (
                  <tr key={hi.id} className="text-slate-700 dark:text-slate-300">
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold whitespace-nowrap">
                      {hi.requisitionNo}
                      <span className="ml-1.5 rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-sans font-bold text-slate-600 dark:text-slate-400">
                        {hi.requisitionStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-muted-foreground whitespace-nowrap">
                      {hi.workCategory}
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-semibold text-foreground/85">{hi.materialName}</p>
                      {hi.specifications && (
                        <p className="text-[11px] text-muted-foreground line-clamp-1">{hi.specifications}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                      {hi.finalQuantity} {hi.unit}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {hi.purchasedQuantity > 0 ? `${hi.purchasedQuantity} ${hi.unit}` : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="rounded-full bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                        {hi.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="text-[11px] italic text-slate-500 dark:text-slate-400">
          No previous requisition rows were created for this product before it was disabled.
        </p>
      )}
    </div>
  )
}
