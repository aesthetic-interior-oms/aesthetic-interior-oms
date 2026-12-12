'use client'

// Detail Quotation Document component for PDF generation with Noto Sans Bengali font support
import { Document, Page, StyleSheet, Text, View, Image, Font } from '@react-pdf/renderer'
import { resolveQuotationExpiryIso } from '@/lib/quotation-expiry'

const getBaseUrl = () => {
  if (typeof window !== 'undefined') return window.location.origin
  return 'https://www.aestheticinteriortech.com'
}

Font.register({
  family: 'Noto Sans Bengali',
  fonts: [
    { src: `${getBaseUrl()}/fonts/NotoSansBengali-Regular.ttf` },
    { src: `${getBaseUrl()}/fonts/NotoSansBengali-Bold.ttf`, fontWeight: 'bold' }
  ]
});

Font.register({
  family: 'Playfair Display',
  fonts: [
    {
      src: 'https://fonts.gstatic.com/s/playfairdisplay/v10/9MkijrV-dEJ0-_NWV7E6N218GKU_F_kIyfK-gGC-Yzs.ttf',
      fontStyle: 'italic',
    },
  ],
});

Font.registerHyphenationCallback((word) => [word])

import type { QuotationDraftContent, QuotationTotals } from '@/lib/quotation-types'
import {
  buildDetailFloorSummaries,
  formatDetailAmount,
  formatDetailQtyCell,
  formatDetailTotalCell,
  formatDetailUnitPriceCell,
  isPackageLine,
  isRateOnlyLine,
} from '@/lib/detail-quotation-format'
import { amountInWordsTaka } from '@/lib/number-to-words'

const PRIMARY = '#1f363d';
const GOLD = '#a57c00';
const PAGE_SIDE_PADDING = 7;
const BDT_SYMBOL = '৳';
const DETAIL_ROW_LINE_HEIGHT = 1.15;
const DETAIL_ROW_VERTICAL_PADDING = 3;

const styles = StyleSheet.create({
  page: {
    paddingTop: 78,
    paddingBottom: 104,
    paddingLeft: PAGE_SIDE_PADDING,
    paddingRight: PAGE_SIDE_PADDING,
    fontFamily: 'Noto Sans Bengali',
    fontSize: 9,
    color: '#000000',
    backgroundColor: '#ffffff',
    lineHeight: 1.4,
  },
  detailPage: {
    paddingTop: 90,
    paddingBottom: 104,
    paddingLeft: PAGE_SIDE_PADDING,
    paddingRight: PAGE_SIDE_PADDING,
    fontFamily: 'Noto Sans Bengali',
    fontSize: 9,
    color: '#000000',
    backgroundColor: '#ffffff',
    lineHeight: 1.4,
  },
  header: {
    position: 'absolute',
    top: 20,
    left: PAGE_SIDE_PADDING,
    right: PAGE_SIDE_PADDING,
    height: 58,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
  logo: {
    width: 150,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  docTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: PRIMARY,
    letterSpacing: 1,
  },
  metaBox: {
    backgroundColor: '#f5f9f8',
    padding: 6,
    borderRadius: 4,
    borderLeftWidth: 3,
    borderLeftColor: PRIMARY,
    marginTop: 8,
    minWidth: 160,
  },
  metaRowFlex: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  metaBoxLabel: {
    fontSize: 7,
    color: '#555555',
    textTransform: 'uppercase',
    fontWeight: 'bold',
    marginLeft: 4,
  },
  metaBoxValue: {
    fontSize: 7.5,
    color: '#000000',
    fontWeight: 'bold',
    textAlign: 'right',
    maxWidth: 130,
  },
  metaText: {
    fontSize: 10,
    color: '#555555',
    marginBottom: 3,
  },
  bold: {
    fontWeight: 'bold',
    color: '#000000',
  },

  // Table
  sectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: PRIMARY,
    letterSpacing: 2,
    backgroundColor: '#f3f8f7',
    padding: 8,
    marginTop: 15,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  detailFixedHeader: {
    position: 'absolute',
    top: 78,
    left: PAGE_SIDE_PADDING,
    right: PAGE_SIDE_PADDING,
    backgroundColor: '#ffffff',
  },
  tableWrapper: {
    width: '100%',
  },
  tHead: {
    flexDirection: 'row',
    borderTopWidth: 0.75,
    borderLeftWidth: 0.75,
    borderRightWidth: 0.75,
    borderBottomWidth: 0.75,
    borderColor: '#d7d7d7',
  },
  thCol: {
    fontSize: 10,
    fontWeight: 'bold',
    color: PRIMARY,
    textTransform: 'uppercase',
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRightWidth: 0.5,
    borderRightColor: '#d7d7d7',
  },
  thColLast: {
    borderRightWidth: 0,
  },
  summaryThCol: {
    borderRightWidth: 0,
  },
  tRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderLeftWidth: 0.75,
    borderRightWidth: 0.75,
    borderBottomWidth: 0.5,
    borderColor: '#d7d7d7',
  },
  tRowAlt: {
    backgroundColor: '#fffdfa',
  },
  tdCol: {
    fontSize: 10,
    lineHeight: DETAIL_ROW_LINE_HEIGHT,
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 4,
    borderRightWidth: 0.5,
    borderRightColor: '#d7d7d7',
  },
  tdColLast: {
    borderRightWidth: 0,
  },

  // Columns Detail
  wSl: { width: '6%', textAlign: 'center' },
  wName: { width: '16%' },
  wMats: { width: '44%' },
  wQty: { width: '10%', textAlign: 'center' },
  wPrice: { width: '12%', textAlign: 'center' },
  wTotal: { width: '12%', textAlign: 'center' },
  wChecklistSl: { width: '6%', textAlign: 'center' },
  wChecklistName: { width: '18%' },
  wChecklistDesc: { width: '38%' },
  wChecklistQty: { width: '10%', textAlign: 'center' },
  wChecklistPrice: { width: '14%', textAlign: 'center' },
  wChecklistTotal: { width: '14%', textAlign: 'center' },

  // Columns Summary
  wSumName: { width: '72%', paddingLeft: 10 },
  wSumTotal: { width: '22%', textAlign: 'right' },
  summaryFloorRow: { backgroundColor: '#f3f8f7' },
  summaryAreaName: { paddingLeft: 18, color: '#555555' },
  summaryTdCol: { borderRightWidth: 0 },
  areaTotalRow: { backgroundColor: '#fff8e6' },
  areaTotalLabel: { textAlign: 'right', color: PRIMARY, textTransform: 'uppercase' },

  // Totals
  grandTotalRow: {
    flexDirection: 'row',
    paddingTop: 8,
    marginTop: 5,
    borderTopWidth: 1,
    borderTopColor: PRIMARY,
  },
  grandTotalLabel: {
    width: '78%',
    textAlign: 'right',
    paddingRight: 10,
    fontWeight: 'bold',
    fontSize: 10,
    color: PRIMARY,
    textTransform: 'uppercase',
  },
  grandTotalValue: {
    width: '22%',
    textAlign: 'right',
    fontWeight: 'bold',
    fontSize: 10,
    color: PRIMARY,
  },
  inWords: {
    fontSize: 10,
    color: '#000000',
    marginTop: 14,
    textAlign: 'left',
    fontFamily: 'Noto Sans Bengali',
    fontWeight: 'bold',
    textDecoration: 'underline',
  },
  datePanel: { minWidth: 130, alignItems: 'flex-end' },
  metaLabel: { fontSize: 6, color: GOLD, fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 0.5 },
  metaValue: { fontSize: 9.5, color: PRIMARY, fontWeight: 'bold', textAlign: 'right' },
  headerPattern: { position: 'absolute', top: 0, left: 0, right: 0, height: 58, opacity: 0.08 },
  headerRuleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  headerRule: { height: 2.2, backgroundColor: PRIMARY },
  headerTitle: { color: PRIMARY, fontSize: 10, fontFamily: 'Times-Roman', fontStyle: 'italic', letterSpacing: 2, marginHorizontal: 12, textTransform: 'uppercase' },

  // Footer
  footerFixed: {
    position: 'absolute',
    bottom: 14,
    left: PAGE_SIDE_PADDING,
    right: PAGE_SIDE_PADDING,
    paddingTop: 7,
    backgroundColor: '#ffffff',
  },
  footerText: {
    fontSize: 7,
    color: '#666666',
    marginLeft: 4,
  },
  footerMeta: {
    fontSize: 6.5,
    color: '#888888',
    marginTop: 3,
  },

  // Materials
  areaTitleRow: { backgroundColor: '#f3f8f7', borderLeftWidth: 0.75, borderRightWidth: 0.75, borderBottomWidth: 0.5, borderColor: '#d7d7d7', paddingVertical: 5, paddingHorizontal: 8 },
  areaTitleText: { fontSize: 10, fontWeight: 'bold', color: PRIMARY, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 2 },

  matText: {
    fontSize: 9,
    color: '#444444',
    lineHeight: DETAIL_ROW_LINE_HEIGHT,
    marginBottom: 0,
  },
  matCell: {
    lineHeight: DETAIL_ROW_LINE_HEIGHT,
  },

  // Terms
  termTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    color: PRIMARY,
    marginBottom: 3,
    marginTop: 10,
    textTransform: 'uppercase',
  },
  termContent: {
    fontSize: 10,
    color: '#555555',
    lineHeight: 1.5,
  },
  sigLine: {
    width: 150,
    borderTopWidth: 1,
    borderTopColor: '#000000',
    paddingTop: 5,
  }
});

const formatDateString = (dateString: string) => {
  if (!dateString) return 'N/A'
  try {
    // If date string is formatted like DD-MM-YYYY (e.g. 17-08-2026)
    if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(dateString.trim())) {
      const [d, m, y] = dateString.trim().split('-').map(Number)
      const dateObj = new Date(y, m - 1, d)
      if (!isNaN(dateObj.getTime())) {
        return new Intl.DateTimeFormat('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }).format(dateObj)
      }
    }
    const timestamp = Date.parse(dateString)
    if (isNaN(timestamp)) return dateString
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(timestamp))
  } catch {
    return dateString
  }
}

const WatermarkBackground = () => (
  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', zIndex: -1, opacity: 0.05 }} fixed>
    <Image src={`${getBaseUrl()}/android-chrome-512x512.png`} style={{ width: 400, height: 400 }} />
  </View>
);


const GlobalHeader = ({
  date,
  expiryMonth,
  subject,
  clientName,
  clientAddress,
  showDate = true,
}: {
  date: string
  expiryMonth?: string
  subject?: string
  clientName?: string
  clientAddress?: string
  showDate?: boolean
}) => {
  const formattedDate = formatDateString(date);
  const formattedExpiryDate = formatDateString(resolveQuotationExpiryIso(date, expiryMonth));

  return (
    <View style={styles.header} fixed>
      <Image src={`${getBaseUrl()}/backgrounddata.svg`} style={styles.headerPattern} />
      <View style={{ paddingTop: 3 }}>
        <View style={styles.headerRuleRow}>
          <View style={[styles.headerRule, { flexGrow: 1.65 }]} />
          <Text style={styles.headerTitle}>Quotation</Text>
          <View style={[styles.headerRule, { flexGrow: 0.85 }]} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Image src={`${getBaseUrl()}/Logo/HeaderLogo.png`} style={{ width: 154 }} />
          </View>
          <View style={[styles.datePanel, { flexDirection: 'row', justifyContent: 'flex-end', gap: 14 }]}>
            {showDate ? (
              <>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.metaLabel, { textAlign: 'right' }]}>Quotation Date</Text>
                  <Text style={styles.metaValue}>{formattedDate}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.metaLabel, { textAlign: 'right' }]}>Expiry Date</Text>
                  <Text style={styles.metaValue}>{formattedExpiryDate}</Text>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
};

const ClientInfoBlock = ({ clientName, clientAddress }: { clientName: string, clientAddress: string | null }) => (
  <View style={{ marginBottom: 20 }}>
    <Text style={{ fontSize: 7, color: '#a57c00', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>Prepared For</Text>
    <Text style={[styles.bold, { fontSize: 12, color: PRIMARY, marginBottom: 4, lineHeight: 1.25 }]}>{clientName}</Text>
    <Text style={{ fontSize: 10, color: '#555555', lineHeight: 1.4 }}>{clientAddress}</Text>
  </View>
);

function formatDownloadDateTime(value: string | null | undefined) {
  if (!value) return 'Not generated yet'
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


function getDetailFloorSqft(entry: ReturnType<typeof buildDetailFloorSummaries>[number]) {
  return Math.round(
    entry.lines.reduce((lineSum, line) => {
      if (line.unit !== 'sqft' || isPackageLine(line) || line.quantity <= 0) return lineSum
      return lineSum + line.quantity
    }, 0),
  )
}

function getDetailAreaSqft(lines: QuotationDraftContent['lineItems']) {
  return Math.round(
    lines.reduce((lineSum, line) => {
      if (line.unit !== 'sqft' || isPackageLine(line) || line.quantity <= 0) return lineSum
      return lineSum + line.quantity
    }, 0),
  )
}

function getDetailAreaTotal(lines: QuotationDraftContent['lineItems']) {
  return lines.reduce((lineSum, line) => lineSum + line.amount, 0)
}

function getDetailTotalSqft(floorSummaries: ReturnType<typeof buildDetailFloorSummaries>) {
  return floorSummaries.reduce((sum, entry) => sum + getDetailFloorSqft(entry), 0)
}

const formatDetailCurrency = (value: number) => `${BDT_SYMBOL} ${formatDetailAmount(value)}`
const formatDetailTableAmount = (value: number) => formatDetailAmount(value)

function formatDetailUnitPriceCurrency(line: QuotationDraftContent['lineItems'][number]) {
  if (isRateOnlyLine(line)) return formatDetailTableAmount(line.rate)
  if (line.rate <= 0) return formatDetailUnitPriceCell(line)
  return formatDetailTableAmount(line.rate)
}

function formatDetailTotalCurrency(line: QuotationDraftContent['lineItems'][number]) {
  if (isRateOnlyLine(line)) return formatDetailTotalCell(line)
  if (!line.amount || line.amount <= 0) return '---'
  return formatDetailTableAmount(line.amount)
}

const FooterFixed = ({ content }: { content: QuotationDraftContent }) => (
  <View style={styles.footerFixed} fixed>
    <View style={{ borderTopWidth: 1, borderTopColor: '#a57c00', paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
      <View style={{ width: '35%' }}>
        <Text style={[styles.footerText, { color: PRIMARY, fontWeight: 'bold', marginBottom: 3, fontSize: 9 }]}>Aesthetic Interior Studio</Text>
        <Text style={styles.footerText}>183, East Senpara, Begum Rokeya Soroni</Text>
        <Text style={styles.footerText}>3rd floor, Mirpur 10, Dhaka-1216</Text>
      </View>
      <View style={{ width: '30%', alignItems: 'center' }}>
        <Text style={styles.footerText}>+88 0132969 4663</Text>
        <Text style={[styles.footerText, { color: PRIMARY, fontWeight: 'bold' }]}>www.aestheticinteriorbd.com</Text>
      </View>
      <View style={{ width: '35%', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
        <Text style={styles.footerText}>© 2026 All rights reserved.</Text>
      </View>
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}>
      <Text style={[styles.footerMeta, { marginTop: 0, textAlign: 'left' }]}>Quotation Code: {content.quotationCode ?? 'Not generated yet'}</Text>
      <Text style={[styles.footerMeta, { marginTop: 0, textAlign: 'right' }]}>Generated: {formatDownloadDateTime(content.downloadedAt)}</Text>
    </View>
  </View>
);


function softWrapPdfText(value: string | null | undefined, chunkSize = 24) {
  if (!value) return ''
  return value
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || part.length <= chunkSize) return part
      const chunks = part.match(new RegExp(`.{1,${chunkSize}}`, 'g')) ?? [part]
      return chunks.join('\u200B')
    })
    .join('')
}

function splitPdfTableLines(value: string | null | undefined, lineLength: number) {
  if (!value) return ['']
  const rawLines = value.split(/\r?\n/)
  if (rawLines.length === 0) return ['']

  const result: string[] = []

  for (const rawLine of rawLines) {
    if (rawLine === '') {
      result.push('')
      continue
    }

    const words = rawLine.split(' ')
    let current = ''

    for (let i = 0; i < words.length; i++) {
      const word = words[i]
      const wordChunks = word.length > lineLength
        ? (word.match(new RegExp(`.{1,${lineLength}}`, 'g')) ?? [word])
        : [word]

      for (let j = 0; j < wordChunks.length; j++) {
        const chunk = wordChunks[j]
        if (!current) {
          current = chunk
        } else if (current.length + 1 + chunk.length > lineLength) {
          result.push(current)
          current = chunk
        } else {
          current = `${current} ${chunk}`
        }
      }
    }

    if (current || rawLine !== '') {
      result.push(current)
    }
  }

  return result.length > 0 ? result : ['']
}

function parseMarkdownBoldPdf(text: string, defaultBold = false) {
  if (!text) return null
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <Text key={idx} style={styles.bold}>
          {softWrapPdfText(part.slice(2, -2))}
        </Text>
      )
    }
    return (
      <Text key={idx} style={defaultBold ? styles.bold : {}}>
        {softWrapPdfText(part)}
      </Text>
    )
  })
}

function SingleMaterialLine({ text, isFirstRowAndEmpty }: { text: string; isFirstRowAndEmpty?: boolean }) {
  if (!text) {
    if (isFirstRowAndEmpty) {
      return <Text wrap={false} style={styles.matText}>—</Text>
    }
    return <Text wrap={false} style={styles.matText}>{"\u00A0"}</Text>
  }
  const match = text.match(/^(\d{2}\.[^:]+:|[^:*]+:|\*[^:]+:)/)
  const isWithoutWiring = text.toLowerCase().includes('without supplying wiring') || text.toLowerCase().includes('without suppling wiring');
  if (!match) {
    return (
      <Text wrap={false} style={styles.matText}>
        {parseMarkdownBoldPdf(text, isWithoutWiring)}
      </Text>
    )
  }
  const prefix = match[1]
  const rest = text.substring(prefix.length)
  return (
    <Text wrap={false} style={styles.matText}>
      <Text style={styles.bold}>{softWrapPdfText(prefix)}</Text>
      {parseMarkdownBoldPdf(rest, isWithoutWiring)}
    </Text>
  )
}

export function DetailQuotationDocument({
  clientName,
  clientAddress,
  content,
  totals,
  agreementSummary,
  isBlank = false,
  variant = 'quotation',
  layout = 'standard',
}: {
  clientName: string
  clientAddress: string | null
  content: QuotationDraftContent
  totals: QuotationTotals
  agreementSummary?: {
    originalQuotationTotal: number
    honoredAmount: number
    totalAmount: number
  }
  isBlank?: boolean
  variant?: 'quotation' | 'checklist'
  layout?: 'standard' | 'compact'
}) {
  const floorSummaries = buildDetailFloorSummaries(content)
  const cleanIntro = (content.introLetter || '').replace('Dear Sir,\n', '').replace('Dear Sir,', '').trim();
  const totalSqft = getDetailTotalSqft(floorSummaries)

  const getAreaGroups = (entry: ReturnType<typeof buildDetailFloorSummaries>[number]) => {
    const isFinishingElectrical =
      entry.floor.sectionType === 'FINISHING_ELECTRICAL' ||
      entry.floor.id === 'finishing-electrical-works-section' ||
      Boolean(entry.floor.name && /finishing|electrical/i.test(entry.floor.name))

    if (isFinishingElectrical) {
      return [{ id: `fe-${entry.floor.id}`, name: '', lines: entry.lines }]
    }

    const floorAreas = [...(content.areas ?? [])]
      .filter((area) => area.floorId === entry.floor.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)

    const unassignedLines = entry.lines.filter((line) => !line.areaId)
    if (floorAreas.length === 0) return [{ id: `general-${entry.floor.id}`, name: 'General Area', lines: entry.lines }]

    return [
      { id: `general-${entry.floor.id}`, name: 'General Area', lines: unassignedLines },
      ...floorAreas.map((area) => ({
        id: area.id,
        name: area.name || 'Area',
        lines: entry.lines.filter((line) => line.areaId === area.id),
      })),
    ].filter((area) => area.lines.length > 0)
  }

  // Precompute continuous global SL numbers for all line items across sections
  const lineSlMap = new Map<string, number>()
  let globalSlCounter = 0
  floorSummaries.forEach((entry) => {
    const areaGroups = getAreaGroups(entry)
    areaGroups.forEach((area) => {
      area.lines.forEach((line) => {
        globalSlCounter += 1
        lineSlMap.set(line.id, globalSlCounter)
      })
    })
  })

  if (variant === 'checklist') {
    return (
      <Document>
        {floorSummaries.map((entry, entryIndex) => (
          <Page key={entry.floor.id} size="A4" style={styles.detailPage}>
            <WatermarkBackground />
            <GlobalHeader
              date={content.quotationDate ?? ''}
            expiryMonth={content.expiryMonth}
              clientName={clientName}
              clientAddress={clientAddress || ''}
              showDate={false}
            />

            {entryIndex === 0 ? (
              <ClientInfoBlock clientName={clientName} clientAddress={clientAddress} />
            ) : null}

            <Text style={[styles.sectionTitle, entryIndex === 0 ? { marginTop: 0 } : {}]}>
              {softWrapPdfText(entry.floor.name)}
            </Text>

            <View style={styles.tableWrapper}>
              <View style={styles.tHead}>
                <Text style={[styles.thCol, styles.wChecklistSl]}>SL</Text>
                <Text style={[styles.thCol, styles.wChecklistName]}>Name</Text>
                <Text style={[styles.thCol, styles.wChecklistDesc]}>Material Description</Text>
                <Text style={[styles.thCol, styles.wChecklistQty]}>Qty/Sft</Text>
                <Text style={[styles.thCol, styles.wChecklistPrice]}>Unit Price</Text>
                <Text style={[styles.thCol, styles.wChecklistTotal, styles.thColLast]}>Total Price</Text>
              </View>

              {getAreaGroups(entry).map((area) => (
                <View key={area.id}>
                  {area.name ? (
                    <View style={styles.areaTitleRow} wrap={false}>
                      <Text style={styles.areaTitleText}>{softWrapPdfText(area.name)}</Text>
                    </View>
                  ) : null}
                  {area.lines.map((line, lineIndex) => {
                    const isPkg = isPackageLine(line)
                    const nameLines = splitPdfTableLines(line.description, 18)
                    const descriptionLines = splitPdfTableLines(line.materials, 48)
                    const tableLineCount = Math.max(nameLines.length, descriptionLines.length, 1)
                    const rowCellStyle = {
                      paddingTop: DETAIL_ROW_VERTICAL_PADDING,
                      paddingBottom: DETAIL_ROW_VERTICAL_PADDING,
                    }
                    const slNumber = String(lineSlMap.get(line.id) ?? lineIndex + 1).padStart(2, '0')

                    return Array.from({ length: tableLineCount }, (_, rowIndex) => {
                      const isFirstMaterialRow = rowIndex === 0
                      const isLastSubRow = rowIndex === tableLineCount - 1
                      const nameText = nameLines[rowIndex] ?? ''
                      const descriptionText = descriptionLines[rowIndex] ?? ''

                      return (
                        <View key={`${line.id}-checklist-${rowIndex}`} wrap={false} style={[styles.tRow, lineIndex % 2 === 1 ? styles.tRowAlt : {}, !isLastSubRow ? { borderBottomWidth: 0 } : {}]}>
                          <Text style={[styles.tdCol, styles.wChecklistSl, styles.bold, rowCellStyle]}>{isFirstMaterialRow ? slNumber : ''}</Text>
                          <Text wrap={false} style={[styles.tdCol, styles.wChecklistName, rowCellStyle]}>{nameText ? softWrapPdfText(nameText) : ''}</Text>
                          <View style={[styles.tdCol, styles.wChecklistDesc, styles.matCell, rowCellStyle]}>
                            <SingleMaterialLine text={descriptionText} isFirstRowAndEmpty={isFirstMaterialRow && !line.materials?.trim()} />
                          </View>
                          <Text style={[styles.tdCol, styles.wChecklistQty, rowCellStyle, { fontSize: 9 }]}>
                            {isFirstMaterialRow ? (isPkg ? 'Package' : formatDetailQtyCell(line)) : ''}
                          </Text>
                          <Text style={[styles.tdCol, styles.wChecklistPrice, rowCellStyle]} />
                          <Text style={[styles.tdCol, styles.wChecklistTotal, styles.tdColLast, rowCellStyle]} />
                        </View>
                      )
                    })
                  })}
                </View>
              ))}
            </View>

            <FooterFixed content={content} />
          </Page>
        ))}
      </Document>
    )
  }

  // Filter out Finishing & Electrical Works from the Project Summary list ONLY if it has no total (total <= 0)
  const summaryFloorEntries = floorSummaries.filter((entry) => {
    const isFE =
      entry.floor.sectionType === 'FINISHING_ELECTRICAL' ||
      entry.floor.id === 'finishing-electrical-works-section' ||
      Boolean(entry.floor.name && /finishing|electrical/i.test(entry.floor.name))
    if (isFE) {
      return entry.total > 0
    }
    return true
  })

  return (
    <Document>
      {/* SUMMARY PAGE */}
      <Page size="A4" style={styles.page}>
        <WatermarkBackground />
        <GlobalHeader
          date={content.quotationDate ?? ''}
          subject={content.subject ?? ''}
          clientName={clientName}
          clientAddress={clientAddress || ''}
        />

        <ClientInfoBlock clientName={clientName} clientAddress={clientAddress} />

        {content.summarySubject ? <Text style={{ fontSize: 10, marginBottom: 12 }}><Text style={styles.bold}>Subject: </Text>{content.summarySubject}</Text> : null}

        {cleanIntro ? (
          <View style={{ marginBottom: 20 }}>
            <Text style={[styles.metaText, styles.bold]}>Dear Sir,</Text>
            <Text style={[styles.metaText, { textAlign: 'justify', lineHeight: 1.5 }]}>{cleanIntro}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Project Summary</Text>

        {layout === 'standard' ? (
          // STANDARD: full floor-by-floor breakdown table
          <View style={styles.tableWrapper}>
            <View style={[styles.tHead, { marginBottom: 3 }]}>
              <Text style={[styles.thCol, styles.summaryThCol, styles.wSl]}>SL</Text>
              <Text style={[styles.thCol, styles.summaryThCol, styles.wSumName]}>Description</Text>
              <Text style={[styles.thCol, styles.summaryThCol, styles.wSumTotal, styles.thColLast]}>Amount ({BDT_SYMBOL})</Text>
            </View>
            {summaryFloorEntries.map((entry, index) => {
              const isFESection =
                entry.floor.sectionType === 'FINISHING_ELECTRICAL' ||
                entry.floor.id === 'finishing-electrical-works-section' ||
                Boolean(entry.floor.name && /finishing|electrical/i.test(entry.floor.name))
              return (
                <View key={entry.floor.id}>
                  <View style={[styles.tRow, styles.summaryFloorRow]}>
                    <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSl, styles.bold]}>{String(index + 1).padStart(2, '0')}</Text>
                    <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSumName, styles.bold]}>
                      {softWrapPdfText(isFESection ? entry.floor.name.toUpperCase() : entry.floor.name)}
                    </Text>
                    <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSumTotal, styles.tdColLast, styles.bold]}>
                      {isBlank ? '' : `${formatDetailTableAmount(entry.total)}${isFESection ? ' (approx.)' : ''}`}
                    </Text>
                  </View>
                  {getAreaGroups(entry)
                    .filter((area) => {
                      const isFEArea =
                        area.name === 'Finishing & Electrical Works' ||
                        area.name === 'Finishing & Electrical' ||
                        Boolean(area.name?.toLowerCase().includes('finishing')) ||
                        Boolean(area.name?.toLowerCase().includes('electrical'))
                      if (isFEArea) return getDetailAreaTotal(area.lines) > 0
                      return true
                    })
                    .map((area) => {
                      const isFEArea =
                        area.name === 'Finishing & Electrical Works' ||
                        area.name === 'Finishing & Electrical' ||
                        Boolean(area.name?.toLowerCase().includes('finishing')) ||
                        Boolean(area.name?.toLowerCase().includes('electrical'))
                      const areaTotal = getDetailAreaTotal(area.lines)
                      return (
                        <View key={`${entry.floor.id}-${area.id}`} style={styles.tRow}>
                          <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSl]} />
                          <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSumName, styles.summaryAreaName]}>
                            {softWrapPdfText(isFEArea ? area.name.toUpperCase() : area.name)}
                          </Text>
                          <Text style={[styles.tdCol, styles.summaryTdCol, styles.wSumTotal, styles.tdColLast]}>
                            {isBlank ? '' : `${formatDetailTableAmount(areaTotal)}${isFEArea ? ' (approx.)' : ''}`}
                          </Text>
                        </View>
                      )
                    })}
                </View>
              )
            })}
          </View>
        ) : null}

        {/* Grand Total */}
        {agreementSummary ? (
          <>
            <View style={[styles.grandTotalRow, layout === 'compact' ? { marginTop: 10 } : {}]}>
              <Text style={styles.grandTotalLabel}>TOTAL</Text>
              <Text style={styles.grandTotalValue}>{isBlank ? '' : formatDetailCurrency(agreementSummary.originalQuotationTotal)}</Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>HONORED AMOUNT</Text>
              <Text style={styles.grandTotalValue}>{isBlank ? '' : formatDetailCurrency(agreementSummary.honoredAmount)}</Text>
            </View>
            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>GRAND TOTAL</Text>
              <Text style={styles.grandTotalValue}>{isBlank ? '' : formatDetailCurrency(agreementSummary.totalAmount)}</Text>
            </View>
            {isBlank ? null : <Text style={styles.inWords}>In Words: {amountInWordsTaka(agreementSummary.totalAmount)}</Text>}
          </>
        ) : (
          (() => {
            const quotationDisplayTotal = (typeof totals.subtotal === 'number' && totals.subtotal > 0) ? totals.subtotal : totals.grandTotal
            return (
              <>
                <View style={[styles.grandTotalRow, layout === 'compact' ? { marginTop: 10 } : {}]}>
                  <Text style={styles.grandTotalLabel}>{layout === 'compact' ? 'TOTAL AMOUNT' : 'TOTAL'}</Text>
                  <Text style={styles.grandTotalValue}>{isBlank ? '' : formatDetailCurrency(quotationDisplayTotal)}</Text>
                </View>
                {isBlank ? null : <Text style={styles.inWords}>In Words: {amountInWordsTaka(quotationDisplayTotal)}</Text>}
              </>
            )
          })()
        )}

        {/* Terms & Conditions — shown on front page for compact layout only */}
        {layout === 'compact' && content.terms ? (
          <View style={{ marginTop: 12 }}>
            <Text style={styles.sectionTitle}>Terms &amp; Conditions</Text>
            <View style={{ marginTop: 6 }}>
              {content.terms
                .split('\n')
                .filter((line) => line.trim().length > 0)
                .map((line, index) => {
                  const colonIndex = line.indexOf(':')
                  let header = ''
                  let body = line.trim()
                  if (colonIndex > 0 && colonIndex < 35) {
                    header = line.slice(0, colonIndex + 1).trim()
                    body = line.slice(colonIndex + 1).trim()
                  }
                  return (
                    <View key={index} style={{ marginTop: index > 0 ? 3 : 0 }}>
                      {header ? (
                        <Text style={[styles.termContent, { color: '#333333' }]}>
                          <Text style={[styles.bold, { color: PRIMARY }]}>{header} </Text>
                          {softWrapPdfText(body)}
                        </Text>
                      ) : (
                        <Text style={[styles.termContent, { color: '#444444' }]}>
                          {softWrapPdfText(body)}
                        </Text>
                      )}
                    </View>
                  )
                })}
            </View>
          </View>
        ) : null}

        {/* COMPACT ONLY: Mode of Payment, Duration, Notes, Signature all on front page */}
        {layout === 'compact' ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
              <View style={{ width: '48%' }}>
                {content.paymentTerms ? (
                  <View>
                    <Text style={styles.termTitle}>Mode of Payment</Text>
                    {content.paymentTerms
                      .split('\n')
                      .filter((line) => line.trim().length > 0)
                      .map((line, index) => (
                        <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                          {softWrapPdfText(line.trim())}
                        </Text>
                      ))}
                  </View>
                ) : null}
              </View>
              <View style={{ width: '48%' }}>
                {content.durationNotes ? (
                  <View>
                    <Text style={styles.termTitle}>Duration of Work</Text>
                    {content.durationNotes
                      .split('\n')
                      .filter((line) => line.trim().length > 0)
                      .map((line, index) => (
                        <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                          {softWrapPdfText(line.trim())}
                        </Text>
                      ))}
                  </View>
                ) : null}
              </View>
            </View>

            {content.notes ? (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.termTitle}>Notes</Text>
                {content.notes
                  .split('\n')
                  .filter((line) => line.trim().length > 0)
                  .map((line, index) => (
                    <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                      {softWrapPdfText(line.trim())}
                    </Text>
                  ))}
              </View>
            ) : null}

            {content.drawingDesign ? (
              <Text style={[styles.termContent, { color: '#d32f2f', fontWeight: 'bold', marginTop: 10 }]}>
                {softWrapPdfText(content.drawingDesign)}
              </Text>
            ) : null}

            <View wrap={false} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 30 }}>
              <View>
                <View style={styles.sigLine} />
                <Text style={[styles.metaText, styles.bold, { marginTop: 4 }]}>Customer Approval</Text>
                <Text style={styles.metaText}>Sign &amp; Date</Text>
              </View>
              <View>
                <View style={styles.sigLine} />
                <Text style={[styles.metaText, styles.bold, { marginTop: 4 }]}>{content.signatoryName || 'Authorized Signature'}</Text>
                <Text style={styles.metaText}>{content.signatoryTitle || 'Aesthetic Interior'}</Text>
              </View>
            </View>
          </>
        ) : null}

        <FooterFixed content={content} />
      </Page>

      {/* DETAIL PAGES */}
      {floorSummaries.map((entry, entryIndex) => (
        <Page key={entry.floor.id} size="A4" style={styles.detailPage}>
          <WatermarkBackground />
          <GlobalHeader
            date={content.quotationDate ?? ''}
            expiryMonth={content.expiryMonth}
            subject={content.subject ?? ''}
            clientName={clientName}
            clientAddress={clientAddress || ''}
            showDate={false}
          />

          <Text style={styles.sectionTitle}>{softWrapPdfText(entry.floor.name)}</Text>

          <View style={styles.tableWrapper}>
            {entryIndex === 0 ? (
              <View style={styles.tHead}>
                <Text style={[styles.thCol, styles.wSl]}>SL</Text>
                <Text style={[styles.thCol, styles.wName]}>Name</Text>
                <Text style={[styles.thCol, styles.wMats]}>Materials</Text>
                <Text style={[styles.thCol, styles.wQty]}>Qty/Sft</Text>
                <Text style={[styles.thCol, styles.wPrice]}>U/P ({BDT_SYMBOL})</Text>
                <Text style={[styles.thCol, styles.wTotal, styles.thColLast]}>Total ({BDT_SYMBOL})</Text>
              </View>
            ) : null}
            {getAreaGroups(entry).map((area) => (
              <View key={area.id}>
                {area.name ? (
                  <View style={styles.areaTitleRow} wrap={false}>
                    <Text style={styles.areaTitleText}>{softWrapPdfText(area.name)}</Text>
                  </View>
                ) : null}
                {area.lines.map((line, lineIndex) => {
                  const isPkg = isPackageLine(line)
                  const nameLines = splitPdfTableLines(line.description, 14)
                  const materialLines = splitPdfTableLines(line.materials, 50)

                  let priceTextRaw = ''
                  if (isPkg) {
                    const userWritten = line.unitPriceLabel?.trim()
                    priceTextRaw = userWritten && userWritten !== 'as per project design' ? userWritten : '--'
                  } else {
                    priceTextRaw = formatDetailUnitPriceCurrency(line)
                  }

                  const priceLines = isPkg
                    ? splitPdfTableLines(priceTextRaw, 18)
                    : splitPdfTableLines(priceTextRaw, 9)

                  const isFinishingElectricalEntry =
                    Boolean(line.isFinishingElectrical) ||
                    entry.floor.sectionType === 'FINISHING_ELECTRICAL' ||
                    entry.floor.id === 'finishing-electrical-works-section' ||
                    Boolean(entry.floor.name && /finishing|electrical/i.test(entry.floor.name)) ||
                    Boolean(area.name && /finishing|electrical/i.test(area.name))

                  // FE case 3: total entered directly (amount > 0) AND no rate or no qty → merge Qty/UP cols → "Package"
                  const feRate = Number.isFinite(line.rate) ? line.rate : 0
                  const feQty = Number.isFinite(line.quantity) ? line.quantity : 0
                  const isFEPackageMode = isFinishingElectricalEntry && (line.amount > 0) && !(feRate > 0 && feQty > 0)

                  let totalTextRaw = ''
                  if (isFinishingElectricalEntry) {
                    if (line.amount && line.amount > 0) {
                      totalTextRaw = `${formatDetailTableAmount(line.amount)}\n(approx.)`
                    } else {
                      totalTextRaw = '---'
                    }
                  } else if (isPkg) {
                    if (line.amount && line.amount > 0) {
                      totalTextRaw = formatDetailTableAmount(line.amount)
                    } else {
                      totalTextRaw = '---'
                    }
                  } else {
                    totalTextRaw = formatDetailTotalCurrency(line)
                  }
                  const totalLines = splitPdfTableLines(totalTextRaw, 9)

                  const tableLineCount = Math.max(nameLines.length, materialLines.length, priceLines.length, totalLines.length)
                  const rowCellStyle = {
                    paddingTop: DETAIL_ROW_VERTICAL_PADDING,
                    paddingBottom: DETAIL_ROW_VERTICAL_PADDING,
                  }
                  const slNumber = String(lineSlMap.get(line.id) ?? lineIndex + 1).padStart(2, '0')

                  return Array.from({ length: tableLineCount }, (_, rowIndex) => {
                    const isFirstMaterialRow = rowIndex === 0
                    const isLastSubRow = rowIndex === tableLineCount - 1
                    const nameText = nameLines[rowIndex] ?? ''
                    const matText = materialLines[rowIndex] ?? ''
                    const priceText = priceLines[rowIndex] ?? ''
                    const totalText = totalLines[rowIndex] ?? ''

                    return (
                      <View key={`${line.id}-${rowIndex}`} wrap={false} style={[styles.tRow, lineIndex % 2 === 1 ? styles.tRowAlt : {}, !isLastSubRow ? { borderBottomWidth: 0 } : {}]}>
                        <Text style={[styles.tdCol, styles.wSl, styles.bold, rowCellStyle]}>{isFirstMaterialRow ? slNumber : ''}</Text>
                        <Text wrap={false} style={[styles.tdCol, styles.wName, rowCellStyle]}>{nameText ? softWrapPdfText(nameText) : ''}</Text>
                        <View style={[styles.tdCol, styles.wMats, styles.matCell, rowCellStyle]}><SingleMaterialLine text={matText} isFirstRowAndEmpty={isFirstMaterialRow && !line.materials?.trim()} /></View>
                        {isFEPackageMode ? (
                          // Case 3: merge Qty/UP into single "Package" cell
                          <Text style={[styles.tdCol, { width: '22%', textAlign: 'center' }, rowCellStyle, { fontSize: 9 }]}>
                            {isFirstMaterialRow ? (isBlank ? '' : 'Package') : ''}
                          </Text>
                        ) : (
                          // Cases 1, 2, 4: show Qty/SFT and Unit Price columns separately
                          <>
                            <Text style={[styles.tdCol, styles.wQty, rowCellStyle, { fontSize: 9 }]}>
                              {isFirstMaterialRow ? (isBlank ? '' : isPkg ? 'Package' : formatDetailQtyCell(line)) : ''}
                            </Text>
                            <Text style={[styles.tdCol, styles.wPrice, rowCellStyle, { fontSize: 9 }]}>
                              {isFirstMaterialRow ? (isBlank ? '' : priceText ? softWrapPdfText(priceText) : '') : ''}
                            </Text>
                          </>
                        )}
                        <Text style={[styles.tdCol, styles.wTotal, styles.tdColLast, styles.bold, { color: PRIMARY }, rowCellStyle]}>
                          {isBlank ? '' : totalText ? softWrapPdfText(totalText) : ''}
                        </Text>
                      </View>
                    )
                  })
                })}
                {area.name && area.name !== 'Finishing & Electrical Works' && area.name !== 'Finishing & Electrical' ? (
                  <View style={[styles.tRow, styles.areaTotalRow]} wrap={false}>
                    <Text style={[styles.tdCol, styles.wSl]} />
                    <Text style={[styles.tdCol, styles.wName]} />
                    <Text style={[styles.tdCol, styles.wMats, styles.bold, styles.areaTotalLabel]}>TOTAL FOR {softWrapPdfText(area.name).toUpperCase()}</Text>
                    <Text style={[styles.tdCol, styles.wQty]} />
                    <Text style={[styles.tdCol, styles.wPrice]} />
                    <Text style={[styles.tdCol, styles.wTotal, styles.tdColLast, styles.bold, { color: PRIMARY }]}>{isBlank ? '' : formatDetailCurrency(getDetailAreaTotal(area.lines))}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>

          {entry.total > 0 ? (
            <>
              <View style={[styles.grandTotalRow, { marginTop: 15 }]} wrap={false}>
                <Text style={styles.grandTotalLabel}>
                  TOTAL FOR {softWrapPdfText(entry.floor.name).toUpperCase()}
                </Text>
                <Text style={styles.grandTotalValue}>
                  {isBlank ? '' : formatDetailCurrency(entry.total)}
                  {!isBlank && (entry.floor.sectionType === 'FINISHING_ELECTRICAL' || entry.floor.name === 'Finishing & Electrical Works') ? ' (approx.)' : ''}
                </Text>
              </View>
              {isBlank ? null : <Text style={styles.inWords}>In Words: {amountInWordsTaka(entry.total)}</Text>}
            </>
          ) : null}

          <FooterFixed content={content} />
        </Page>
      ))}

      {/* TERMS PAGE (STANDARD LAYOUT ONLY) */}
      {layout === 'standard' ? (
        <Page size="A4" style={styles.page}>
          <WatermarkBackground />
          <GlobalHeader
            date={content.quotationDate ?? ''}
            expiryMonth={content.expiryMonth}
            subject={content.subject ?? ''}
            clientName={clientName}
            clientAddress={clientAddress || ''}
            showDate={false}
          />

          <Text style={styles.sectionTitle}>Terms &amp; Signatures</Text>

          <View style={{ marginTop: 10 }}>
            {content.terms ? (
              <View style={{ marginBottom: 8 }}>
                <Text style={styles.termTitle}>Terms &amp; Conditions</Text>
                {content.terms
                  .split('\n')
                  .filter((line) => line.trim().length > 0)
                  .map((line, index) => {
                    const colonIndex = line.indexOf(':')
                    let header = ''
                    let body = line.trim()
                    if (colonIndex > 0 && colonIndex < 35) {
                      header = line.slice(0, colonIndex + 1).trim()
                      body = line.slice(colonIndex + 1).trim()
                    }
                    return (
                      <View key={index} style={{ marginTop: index > 0 ? 3 : 0 }}>
                        {header ? (
                          <Text style={[styles.termContent, { color: '#333333' }]}>
                            <Text style={[styles.bold, { color: PRIMARY }]}>{header} </Text>
                            {softWrapPdfText(body)}
                          </Text>
                        ) : (
                          <Text style={[styles.termContent, { color: '#444444' }]}>
                            {softWrapPdfText(body)}
                          </Text>
                        )}
                      </View>
                    )
                  })}
              </View>
            ) : null}

            {content.notes ? (
              <View style={{ marginBottom: 8 }}>
                <Text style={styles.termTitle}>Notes</Text>
                {content.notes
                  .split('\n')
                  .filter((line) => line.trim().length > 0)
                  .map((line, index) => (
                    <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                      {softWrapPdfText(line.trim())}
                    </Text>
                  ))}
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ width: '48%' }}>
                {content.paymentTerms ? (
                  <View>
                    <Text style={styles.termTitle}>Mode of Payment</Text>
                    {content.paymentTerms
                      .split('\n')
                      .filter((line) => line.trim().length > 0)
                      .map((line, index) => (
                        <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                          {softWrapPdfText(line.trim())}
                        </Text>
                      ))}
                  </View>
                ) : null}
              </View>
              <View style={{ width: '48%' }}>
                {content.durationNotes ? (
                  <View>
                    <Text style={styles.termTitle}>Duration of Work</Text>
                    {content.durationNotes
                      .split('\n')
                      .filter((line) => line.trim().length > 0)
                      .map((line, index) => (
                        <Text key={index} style={[styles.termContent, { marginTop: index > 0 ? 2 : 0 }]}>
                          {softWrapPdfText(line.trim())}
                        </Text>
                      ))}
                  </View>
                ) : null}
              </View>
            </View>

            {content.drawingDesign ? (
              <Text style={[styles.termContent, { color: '#d32f2f', fontWeight: 'bold', marginTop: 10 }]}>
                {softWrapPdfText(content.drawingDesign)}
              </Text>
            ) : null}
          </View>

          <View wrap={false} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 30 }}>
            <View>
              <View style={styles.sigLine} />
              <Text style={[styles.metaText, styles.bold, { marginTop: 4 }]}>Customer Approval</Text>
              <Text style={styles.metaText}>Sign &amp; Date</Text>
            </View>

            <View>
              <View style={styles.sigLine} />
              <Text style={[styles.metaText, styles.bold, { marginTop: 4 }]}>{content.signatoryName || 'Authorized Signature'}</Text>
              <Text style={styles.metaText}>{content.signatoryTitle || 'Aesthetic Interior'}</Text>
            </View>
          </View>

          <FooterFixed content={content} />
        </Page>
      ) : null}

    </Document>
  )
}

