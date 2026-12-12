'use client'

import { Fragment } from 'react'
import { amountInWordsTaka } from '@/lib/number-to-words'
import { buildShortQuotationSummary, formatShortQuotationDate } from '@/lib/short-quotation-calculations'
import type { ShortQuotationContent } from '@/lib/short-quotation-types'
import { resolveQuotationExpiryIso } from '@/lib/quotation-expiry'

const PRIMARY = '#0f5b53'
const GOLD = '#a57c00'

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)
}

function formatCurrency(value: number) {
  return `৳ ${formatAmount(value)}`
}



function WatermarkBackground() {
  return (
    <div className="absolute inset-0 z-0 flex items-center justify-center opacity-5 pointer-events-none">
      <img src="/android-chrome-512x512.png" alt="watermark" className="h-[400px] w-[400px] object-contain" />
    </div>
  )
}

function formatDownloadDateTime(value: string | undefined) {
  if (!value) return 'Not downloaded yet'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

function PageHeader({ content }: { content: ShortQuotationContent }) {
  const formattedDate = formatShortQuotationDate(content.quotationDate)
  const formattedExpiryDate = formatShortQuotationDate(
    resolveQuotationExpiryIso(content.quotationDate, content.expiryMonth),
  )
  return (
    <div className="relative z-10 mb-2 flex flex-col">
      <div className="border-t-2 pt-2" style={{ borderColor: PRIMARY }}>
        <div className="flex items-center justify-between border-b border-[#e7d49a] pb-3">
          <div className="w-1/2">
            <img src="/Logo/HeaderLogo.png" alt="Logo" className="w-[150px] object-contain object-left" />
          </div>
          <div className="ml-auto flex items-center gap-4 rounded-xl border border-[#e7d49a] bg-[#fffdf7] px-4 py-2 text-right shadow-sm">
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.16em]" style={{ color: GOLD }}>Quotation Date</p>
              <p className="mt-0.5 text-[10px] font-bold" style={{ color: PRIMARY }}>{formattedDate}</p>
            </div>
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.16em]" style={{ color: GOLD }}>Expiry Date</p>
              <p className="mt-0.5 text-[10px] font-bold" style={{ color: PRIMARY }}>{formattedExpiryDate}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PageFooter({ content }: { content: ShortQuotationContent }) {
  return (
    <div className="relative z-10 mt-12 border-t border-[#a57c00] pt-3 text-[9px] text-neutral-700">
      <div className="flex justify-between">
        <div className="w-[35%]">
          <p className="mb-1 font-bold" style={{ color: PRIMARY }}>Aesthetic Interior Studio</p>
          <p>183, East Senpara, Begum Rokeya Soroni</p>
          <p>3rd floor, Mirpur 10, Dhaka-1216</p>
        </div>
        <div className="flex w-[30%] flex-col items-center">
          <p>+88 0132969 4663</p>
          <p>hello@aestheticinteriorbd.com</p>
          <p className="font-bold" style={{ color: PRIMARY }}>www.aestheticinteriorbd.com</p>
        </div>
        <div className="flex w-[35%] flex-col items-end justify-end">
          <p className="text-neutral-500">© 2026 All rights reserved.</p>
        </div>
      </div>
      <p className="mt-1 text-right text-[6px] text-neutral-400">Quotation Code: {content.quotationCode ?? 'Not generated yet'} • Generated: {formatDownloadDateTime(content.downloadedAt)}</p>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 mt-4 border-b px-2 py-1.5 text-center text-[13px] font-bold uppercase tracking-wider" style={{ color: PRIMARY, backgroundColor: '#f3f8f7', borderColor: PRIMARY }}>{children}</div>
}

export function ShortQuotationPrint({ content }: { content: ShortQuotationContent }) {
  const filteredContent: ShortQuotationContent = {
    ...content,
    rooms: content.rooms.map((room) => ({
      ...room,
      lines: room.lines.filter((line) => line.included !== false),
    })),
  }
  const summary = buildShortQuotationSummary(filteredContent)
  const cleanIntro = (content.introLetter || '').replace('Dear Sir,\n', '').replace('Dear Sir,', '').trim()
  const lineSerials = new Map<string, number>()
  summary.floors.forEach((floorSummary) => {
    floorSummary.rooms.forEach((roomSummary) => {
      roomSummary.lines.forEach((line) => lineSerials.set(line.id, lineSerials.size + 1))
    })
  })

  return (
    <div className="short-quotation-print w-full bg-neutral-100">
      <section className="relative mx-auto mb-6 min-h-[297mm] w-[210mm] overflow-hidden bg-white px-10 pb-16 pt-8 shadow-md">
        <WatermarkBackground />
        <PageHeader content={content} />

        <div className="pb-2">
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-[#a57c00]">Prepared For</p>
          <p className="mb-0.5 text-[14px] font-bold leading-snug text-[#0f5b53]">{content.clientName}</p>
          <p className="max-w-[360px] text-[9px] leading-snug text-neutral-600">{content.clientAddress || '—'}</p>
        </div>

        {content.subject ? <p className="mb-2 text-[9px] text-neutral-700"><span className="font-bold">Subject:</span> {content.subject}</p> : null}
        {cleanIntro ? <div className="mb-2 text-[9px] leading-relaxed text-neutral-700"><p className="mb-2 font-bold">Dear Sir,</p><p className="whitespace-pre-wrap text-justify">{cleanIntro}</p></div> : null}

        <SectionTitle>
          {content.packageTier === 'MIX' ? 'Short Quotation Summary' : `${content.packageTier} Short Quotation Summary`}
        </SectionTitle>
        <div className="flex border-b pb-1.5 pt-2 text-[9px] font-bold uppercase" style={{ color: PRIMARY, borderColor: PRIMARY }}>
          <span className="w-[8%] text-center">SL</span><span className="w-[70%]">Description</span><span className="w-[22%] text-right">Amount</span>
        </div>
        {summary.floors.map((floorSummary, index) => (
          <div key={floorSummary.floor.id} className="flex border-b py-2 text-[10px]" style={{ borderColor: '#eeeeee', backgroundColor: index % 2 === 1 ? '#fefdf9' : '#ffffff' }}>
            <span className="w-[8%] text-center text-neutral-500">{String(index + 1).padStart(2, '0')}</span>
            <span className="w-[70%] font-bold">{floorSummary.floor.name}</span>
            <span className="w-[22%] text-right font-bold">{formatCurrency(floorSummary.total)}</span>
          </div>
        ))}
        <div className="mt-2 flex items-center justify-end border-t pt-2" style={{ borderColor: PRIMARY }}>
          <span className="pr-4 text-[10px] font-bold" style={{ color: PRIMARY }}>Grand Total</span>
          <span className="text-[10px] font-bold" style={{ color: PRIMARY }}>{formatCurrency(summary.grandTotal)}</span>
        </div>
        <p className="mt-2 text-left text-[8px] font-bold text-neutral-900">In Words: <span>{amountInWordsTaka(summary.grandTotal)}</span></p>

        {content.terms ? (
          <div className="mt-4">
            <SectionTitle>Terms & Conditions</SectionTitle>
            <div className="mt-2 space-y-1.5 text-[9px] text-neutral-700 leading-relaxed">
              {content.terms
                .split('\n')
                .filter((l) => l.trim())
                .map((line, index) => {
                  const colonIndex = line.indexOf(':')
                  let header = ''
                  let body = line.trim()
                  if (colonIndex > 0) {
                    header = line.slice(0, colonIndex + 1).trim()
                    body = line.slice(colonIndex + 1).trim()
                  }
                  return (
                    <p key={index}>
                      {header ? <span className="font-bold" style={{ color: PRIMARY }}>{header} </span> : null}
                      {body}
                    </p>
                  )
                })}
            </div>
          </div>
        ) : null}
        <div className="absolute bottom-6 left-10 right-10"><PageFooter content={content} /></div>
      </section>

      {summary.floors.map((floorSummary, floorIndex) => (
        <section key={floorSummary.floor.id} className="relative mx-auto mb-6 min-h-[297mm] w-[210mm] overflow-hidden bg-white px-10 pb-16 pt-8 shadow-md">
          <WatermarkBackground />
          <PageHeader content={content} />
          <SectionTitle>{floorSummary.floor.name}</SectionTitle>
          <div className="flex border-b pb-1.5 pt-2 text-[9px] font-bold uppercase" style={{ color: PRIMARY, borderColor: PRIMARY }}>
            <span className="w-[8%] text-center">SL</span><span className="w-[42%]">Name</span><span className="w-[12%] text-center">Qty/Sft</span><span className="w-[18%] text-right">Unit Price</span><span className="w-[20%] text-right">Total</span>
          </div>
          {floorSummary.rooms.map((roomSummary) => (
            <Fragment key={roomSummary.room.id}>
              <div className="mt-3 px-2 py-1 text-center text-[9px] font-bold uppercase" style={{ color: PRIMARY, backgroundColor: '#f3f8f7' }}>{roomSummary.room.name}</div>
              {roomSummary.lines.map((line, lineIndex) => {
                return (
                  <div key={line.id} className="flex items-start border-b py-2 text-[10px]" style={{ borderColor: '#eeeeee', backgroundColor: lineIndex % 2 === 1 ? '#fefdf9' : '#ffffff' }}>
                    <span className="w-[8%] text-center text-neutral-500">{String(lineSerials.get(line.id) ?? lineIndex + 1).padStart(2, '0')}</span>
                    <span className="w-[42%] pr-1 font-bold leading-snug">{line.name}</span>
                    <span className="w-[12%] text-center text-neutral-600">
                      {line.isLumpSum ? (
                        <span className="inline-block rounded-full bg-[#fff8e6] px-2 py-0.5 text-[7px] font-bold uppercase text-[#a57c00]">Package</span>
                      ) : (line.unitPrice ?? 0) > 0 && (line.quantitySqft ?? 0) <= 0 ? (
                        <span className="text-neutral-400">--</span>
                      ) : (
                        formatAmount(line.quantitySqft ?? 0)
                      )}
                    </span>
                    <span className="w-[18%] text-right text-neutral-600 text-[9px] break-words whitespace-pre-wrap">
                      {line.isLumpSum
                        ? (line.unitPriceLabel?.trim() || 'as per project design')
                        : formatCurrency(line.unitPrice ?? 0)}
                    </span>
                    <span className="w-[20%] text-right font-bold" style={{ color: PRIMARY }}>
                      {line.isLumpSum
                        ? (line.total > 0 ? formatCurrency(line.total) : '--')
                        : (line.unitPrice ?? 0) > 0 && (line.quantitySqft ?? 0) <= 0
                        ? <span className="font-normal text-neutral-400">--</span>
                        : formatCurrency(line.total)}
                    </span>
                  </div>
                )
              })}
              <div className="mt-1 flex justify-end text-[9px] font-bold" style={{ color: PRIMARY }}><span className="pr-4">Total for {roomSummary.room.name}</span><span>{formatAmount(roomSummary.total)}</span></div>
            </Fragment>
          ))}
          <div className="mt-3 flex justify-end border-t pt-2 text-[10px] font-bold" style={{ borderColor: PRIMARY, color: PRIMARY }}><span className="pr-4">Total for {floorSummary.floor.name}</span><span>{formatCurrency(floorSummary.total)}</span></div>
          <p className="mt-2 text-left text-[8px] font-bold text-neutral-900">In Words: <span>{amountInWordsTaka(floorSummary.total)}</span></p>
          <div className="absolute bottom-6 left-10 right-10"><PageFooter content={content} /></div>
        </section>
      ))}

      {content.footerNotes.length > 0 ? (
        <section className="relative bg-white mx-auto w-[210mm] min-h-[297mm] px-10 pt-8 pb-20 box-border shadow-md print:shadow-none print:m-0 break-after-page flex flex-col">
          <PageHeader content={content} />

          <div className="mt-5 space-y-4">
            <SectionTitle>Notes</SectionTitle>
            <div className="mt-2 space-y-1.5 text-[9px] text-neutral-600">
              {content.footerNotes.map((note, index) => {
                const cleanNote = note.replace(/^\d+\.\s*/, '').trim()
                return (
                  <p key={index}>
                    <span className="font-bold" style={{ color: PRIMARY }}>{index + 1}.</span> {cleanNote}
                  </p>
                )
              })}
            </div>
          </div>

          <div className="absolute bottom-6 left-10 right-10"><PageFooter content={content} /></div>
        </section>
      ) : null}
    </div>
  )
}
