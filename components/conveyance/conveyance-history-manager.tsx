'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Clock3, FilePenLine, Loader2, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { CONVEYANCE_MODES, getEffectiveConveyanceImageUrls } from '@/lib/conveyance-bills'
import {
  ConveyanceCompanionsField,
  type ConveyanceCompanionValue,
  type ConveyanceMemberOption,
} from '@/components/conveyance/conveyance-companions-field'

type Bill = { id?: string; date: string; from: string; to: string; mode: string; purpose: string; amount: number | string }
type Request = {
  id: string; requesterId: string; amount: number; clientName: string; clientLocation: string; status: string
  voucherNo: string | null; approvedAmount: number | null; accountsNote: string | null; note: string | null; imageUrl: string | null; imageUrls?: string[]; createdAt: string
  requester: { id: string; fullName: string }; bills: Bill[]; companions?: ConveyanceCompanionValue[]
}
type AuditLog = {
  id: string; requestId: string; action: string; beforeData: Record<string, unknown>; afterData: Record<string, unknown> | null
  createdAt: string; actor: { id: string; fullName: string }
}

const money = (amount: number) => `৳${amount.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
const statusColor: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-900', APPROVED: 'bg-blue-100 text-blue-900',
  PAID: 'bg-emerald-100 text-emerald-900', REJECTED: 'bg-rose-100 text-rose-900',
}
const blankBill = (): Bill => ({ date: new Date().toISOString().slice(0, 10), from: '', to: '', mode: 'RICKSHAW', purpose: '', amount: '' })
const dateOnly = (date: string) => new Date(date).toISOString().slice(0, 10)

export function ConveyanceHistoryManager() {
  const [requests, setRequests] = useState<Request[]>([])
  const [members, setMembers] = useState<ConveyanceMemberOption[]>([])
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('ALL')
  const [section, setSection] = useState<'records' | 'logs'>('records')
  const [editing, setEditing] = useState<Request | null>(null)
  const [clientName, setClientName] = useState('')
  const [clientLocation, setClientLocation] = useState('')
  const [note, setNote] = useState('')
  const [companions, setCompanions] = useState<ConveyanceCompanionValue[]>([])
  const [bills, setBills] = useState<Bill[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [recordsResponse, auditResponse] = await Promise.all([
        fetch('/api/conveyance?view=accounts&startDate=2000-01-01&endDate=2100-12-31&status=ALL', { cache: 'no-store' }),
        fetch('/api/conveyance/audit', { cache: 'no-store' }),
      ])
      const [records, audit] = await Promise.all([recordsResponse.json(), auditResponse.json()])
      if (!recordsResponse.ok || !records.success) throw new Error(records.error || 'Could not load conveyance records.')
      if (!auditResponse.ok || !audit.success) throw new Error(audit.error || 'Could not load audit history.')
      setRequests(records.requests)
      setMembers(records.members || [])
      setLogs(audit.logs)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load conveyance history.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return requests.filter((request) => {
      if (status !== 'ALL' && request.status !== status) return false
      return !needle || [request.requester.fullName, request.clientName, request.clientLocation, request.voucherNo ?? '', request.note ?? '', ...(request.companions ?? []).map((c) => c.name), ...request.bills.flatMap((bill) => [bill.from, bill.to, bill.purpose])]
        .some((value) => value.toLowerCase().includes(needle))
    })
  }, [requests, query, status])

  const openEdit = (request: Request) => {
    setEditing(request)
    setClientName(request.clientName)
    setClientLocation(request.clientLocation)
    setNote(request.note ?? '')
    setCompanions(request.companions ?? [])
    setBills(request.bills.map((bill) => ({ ...bill, date: dateOnly(bill.date) })))
  }

  const saveEdit = async () => {
    if (!editing) return
    setWorking(true)
    try {
      const response = await fetch(`/api/conveyance/${editing.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientName, clientLocation, note: note.trim() || null, companions, bills: bills.map((bill) => ({ ...bill, amount: Number(bill.amount) })) }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save changes.')
      toast.success('Conveyance updated and recorded in the audit log.')
      setEditing(null)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save changes.')
    } finally {
      setWorking(false)
    }
  }

  const deleteRequest = async (request: Request) => {
    if (!window.confirm(`Delete ${request.requester.fullName}'s ${request.clientName} conveyance request? This will remain visible in the audit log.`)) return
    setWorking(true)
    try {
      const response = await fetch(`/api/conveyance/${request.id}`, { method: 'DELETE' })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not delete conveyance.')
      toast.success('Conveyance deleted and recorded in the audit log.')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete conveyance.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Conveyance Bills</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review all requests, correct historical records, and see a permanent record of each change.</p>
        </div>
        <Button variant="outline" onClick={() => void load()} disabled={loading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </header>

      <div className="flex gap-2 border-b">
        <button className={`border-b-2 px-3 py-2 text-sm font-medium ${section === 'records' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`} onClick={() => setSection('records')}>Conveyance records</button>
        <button className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${section === 'logs' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`} onClick={() => setSection('logs')}><Clock3 className="h-4 w-4" /> Change log <Badge variant="secondary">{logs.length}</Badge></button>
      </div>

      {section === 'records' ? <>
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search requester, client, voucher or route" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>
              {['ALL', 'PENDING', 'APPROVED', 'PAID', 'REJECTED'].map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All statuses' : item}</option>)}
            </select>
            <span className="text-sm text-muted-foreground">{filtered.length} requests</span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>All conveyance requests</CardTitle><CardDescription>Accounts, Admin, and Project Coordinators can edit or delete records in any status. Each operation is logged.</CardDescription></CardHeader>
          <CardContent className="p-0">
            {loading ? <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading requests…</div> : filtered.length === 0 ? <p className="p-10 text-center text-sm text-muted-foreground">No requests match these filters.</p> :
              <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
                <thead><tr className="border-y bg-muted/40 text-xs uppercase text-muted-foreground"><th className="p-3">Requester</th><th className="p-3">Client / project</th><th className="p-3">Submitted</th><th className="p-3">Voucher</th><th className="p-3">Status</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Actions</th></tr></thead>
                <tbody>{filtered.map((request) => <tr key={request.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3 font-medium">{request.requester.fullName}<div className="text-xs text-muted-foreground">{request.bills.length} bill {request.bills.length === 1 ? 'row' : 'rows'}</div></td>
                  <td className="p-3">{request.clientName}<div className="text-xs text-muted-foreground">{request.clientLocation}</div>{request.companions && request.companions.length > 0 && <div className="mt-1 text-xs text-muted-foreground">With: {request.companions.map((c) => c.name).join(', ')}</div>}{request.note && <div className="mt-1 max-w-64 truncate text-xs text-muted-foreground" title={request.note}>Note: {request.note}</div>}{(() => { const urls = getEffectiveConveyanceImageUrls(request); return urls.length > 0 ? <div className="mt-1 flex flex-wrap gap-1.5">{urls.map((url, idx) => <a key={`${url}-${idx}`} href={url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Image {idx + 1}</a>)}</div> : null })()}</td>
                  <td className="p-3">{new Date(request.createdAt).toLocaleDateString()}</td>
                  <td className="p-3">{request.voucherNo ?? '—'}</td>
                  <td className="p-3"><Badge className={statusColor[request.status] ?? ''} variant="outline">{request.status}</Badge></td>
                  <td className="p-3 text-right font-semibold">{money(request.amount)}</td>
                  <td className="p-3"><div className="flex justify-end gap-2"><Button size="sm" variant="outline" disabled={working} onClick={() => openEdit(request)}><FilePenLine className="mr-1.5 h-3.5 w-3.5" /> {request.status === 'REJECTED' ? 'Correction' : 'Edit'}</Button><Button size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={working} onClick={() => void deleteRequest(request)}><Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete</Button></div></td>
                </tr>)}</tbody>
              </table></div>}
          </CardContent>
        </Card>
      </> : <Card>
        <CardHeader><CardTitle>Conveyance change log</CardTitle><CardDescription>Latest 300 edits, deletions, approvals, rejections, and payment updates, with the person and before/after record.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {loading ? <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading audit history…</div> : logs.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No conveyance changes have been logged yet.</p> : logs.map((log) => <details key={log.id} className="rounded-lg border p-4">
            <summary className="cursor-pointer list-none"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{log.action.replaceAll('_', ' ')}</Badge><span className="font-medium">{log.actor.fullName}</span><span className="text-muted-foreground">· {log.requestId}</span></div><time className="text-xs text-muted-foreground">{new Date(log.createdAt).toLocaleString()}</time></div></summary>
            <div className="mt-4 grid gap-3 md:grid-cols-2"><div><h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Before</h3><pre className="max-h-72 overflow-auto rounded bg-muted p-3 text-xs">{JSON.stringify(log.beforeData, null, 2)}</pre></div><div><h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">After</h3><pre className="max-h-72 overflow-auto rounded bg-muted p-3 text-xs">{log.afterData ? JSON.stringify(log.afterData, null, 2) : 'Record deleted'}</pre></div></div>
          </details>)}
        </CardContent>
      </Card>}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => { if (!open && !working) setEditing(null) }}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.status === 'REJECTED' ? 'Correct conveyance request' : 'Edit conveyance request'}</DialogTitle><DialogDescription>Record status will stay {editing?.status}. The original and updated values will be added to the change log.</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">Project / client name<Input value={clientName} onChange={(event) => setClientName(event.target.value)} /></label>
            <label className="space-y-1 text-sm">Client location<Input value={clientLocation} onChange={(event) => setClientLocation(event.target.value)} /></label>
          </div>
          <label className="block space-y-1 text-sm">Narration / Note (optional)<textarea maxLength={1000} className="min-h-24 w-full resize-y rounded-md border bg-background p-3" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add context for this conveyance request" /></label>
          <ConveyanceCompanionsField
            value={companions}
            onChange={setCompanions}
            members={members}
            excludeUserId={editing?.requesterId}
            disabled={working}
          />
          {editing && (() => { const urls = getEffectiveConveyanceImageUrls(editing); return urls.length > 0 ? <div className="flex flex-wrap gap-2">{urls.map((url, idx) => <a key={`${url}-${idx}`} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded border p-1 text-xs text-primary hover:underline"><img src={url} alt={`Conveyance attachment ${idx + 1}`} className="h-12 w-16 rounded object-cover" /></a>)}</div> : null })()}
          <div className="space-y-3">
            <div className="flex items-center justify-between"><h3 className="font-semibold">Bill rows</h3><Button type="button" variant="outline" size="sm" onClick={() => setBills((rows) => [...rows, blankBill()])}><Plus className="mr-1 h-4 w-4" /> Add row</Button></div>
            {bills.map((bill, index) => <div key={`${bill.id ?? 'new'}-${index}`} className="rounded-lg border p-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1 text-xs text-muted-foreground">Date<Input type="date" value={bill.date} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, date: event.target.value } : row))} /></label>
                <label className="space-y-1 text-xs text-muted-foreground">From<Input value={bill.from} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, from: event.target.value } : row))} /></label>
                <label className="space-y-1 text-xs text-muted-foreground">To<Input value={bill.to} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, to: event.target.value } : row))} /></label>
                <label className="space-y-1 text-xs text-muted-foreground">Travel mode<select className="h-10 w-full rounded-md border bg-background px-3" value={bill.mode} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, mode: event.target.value } : row))}>{CONVEYANCE_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</select></label>
                <label className="space-y-1 text-xs text-muted-foreground">Purpose<Input value={bill.purpose} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, purpose: event.target.value } : row))} /></label>
                <div className="flex items-end gap-2"><label className="flex-1 space-y-1 text-xs text-muted-foreground">Amount (৳)<Input type="number" min="0.01" step="0.01" value={bill.amount} onChange={(event) => setBills((rows) => rows.map((row, i) => i === index ? { ...row, amount: event.target.value } : row))} /></label><Button type="button" variant="ghost" size="icon" aria-label="Remove bill row" disabled={bills.length <= 1} onClick={() => setBills((rows) => rows.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>
              </div>
            </div>)}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)} disabled={working}>Cancel</Button><Button onClick={() => void saveEdit()} disabled={working || !clientName.trim() || !clientLocation.trim() || bills.length === 0}>{working ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save changes</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  )
}
