import type { QuotationDraftContent, QuotationFileType, QuotationTotals } from '@/lib/quotation-types'

export type DetailPreviewContext = 'lead' | 'playground'

export type DetailPreviewPayload = {
  updatedAt: string
  context: DetailPreviewContext
  contextId: string
  slotIndex?: number
  draftKey?: string
  clientName: string
  clientAddress: string | null
  quotationType: QuotationFileType
  projectSqft: number | null
  content: QuotationDraftContent
  totals: QuotationTotals
}

function storageKey(context: DetailPreviewContext, contextId: string, slotIndex: number = 1, draftKey?: string) {
  if (draftKey) {
    return `detail-quotation-preview:${context}:${contextId}:version:${draftKey}`
  }
  return `detail-quotation-preview:${context}:${contextId}:${slotIndex}`
}

function channelName(context: DetailPreviewContext, contextId: string, slotIndex: number = 1, draftKey?: string) {
  if (draftKey) {
    return `detail-quotation-preview:${context}:${contextId}:version:${draftKey}`
  }
  return `detail-quotation-preview:${context}:${contextId}:${slotIndex}`
}

export function publishDetailPreview(payload: DetailPreviewPayload) {
  if (typeof window === 'undefined') return

  const slot = payload.slotIndex ?? 1
  const key = storageKey(payload.context, payload.contextId, slot, payload.draftKey)
  window.localStorage.setItem(key, JSON.stringify(payload))

  const channel = new BroadcastChannel(channelName(payload.context, payload.contextId, slot, payload.draftKey))
  channel.postMessage({ type: 'update', updatedAt: payload.updatedAt })
  channel.close()
}

export function readDetailPreview(
  context: DetailPreviewContext,
  contextId: string,
  slotIndex: number = 1,
  draftKey?: string,
): DetailPreviewPayload | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(storageKey(context, contextId, slotIndex, draftKey))
    if (!raw) return null
    return JSON.parse(raw) as DetailPreviewPayload
  } catch {
    return null
  }
}

export function subscribeDetailPreview(
  context: DetailPreviewContext,
  contextId: string,
  onUpdate: () => void,
  slotIndex: number = 1,
  draftKey?: string,
) {
  if (typeof window === 'undefined') return () => undefined

  const channel = new BroadcastChannel(channelName(context, contextId, slotIndex, draftKey))
  const handleMessage = () => onUpdate()
  const handleStorage = (event: StorageEvent) => {
    if (event.key === storageKey(context, contextId, slotIndex, draftKey)) onUpdate()
  }

  channel.addEventListener('message', handleMessage)
  window.addEventListener('storage', handleStorage)

  return () => {
    channel.removeEventListener('message', handleMessage)
    channel.close()
    window.removeEventListener('storage', handleStorage)
  }
}

export function buildDetailPreviewUrl(input: {
  context: DetailPreviewContext
  contextId: string
  slotIndex?: number
  draftKey?: string
  download?: boolean
  isBlank?: boolean
  checklist?: boolean
  layout?: 'standard' | 'compact'
}) {
  const params = new URLSearchParams({
    context: input.context,
    id: input.contextId,
  })
  if (input.draftKey) {
    params.set('draftKey', input.draftKey)
  } else if (input.slotIndex && input.slotIndex > 1) {
    params.set('slot', String(input.slotIndex))
  }
  if (input.download) {
    params.set('download', 'true')
  }
  if (input.isBlank) {
    params.set('isBlank', 'true')
  }
  if (input.checklist) {
    params.set('checklist', 'true')
  }
  if (input.layout) {
    params.set('layout', input.layout)
  }
  return `/quotation-team/detail-preview?${params.toString()}`
}
