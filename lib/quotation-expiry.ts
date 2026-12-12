/**
 * Display-only quotation expiry date helpers.
 * Default expiry period is always 1 month from the quotation date,
 * unless overridden by a Month Picker value (`YYYY-MM`).
 */

export function parseQuotationDate(value?: string | null): Date | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    const day = Number(isoMatch[3])
    const parsed = new Date(year, month - 1, day)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed)
  if (dmyMatch) {
    const day = Number(dmyMatch[1])
    const month = Number(dmyMatch[2])
    const year = Number(dmyMatch[3])
    const parsed = new Date(year, month - 1, day)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }

  const timestamp = Date.parse(trimmed)
  if (Number.isNaN(timestamp)) return null
  const parsed = new Date(timestamp)
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

function clampDayToMonth(year: number, monthOneBased: number, day: number): Date {
  const lastDay = new Date(year, monthOneBased, 0).getDate()
  return new Date(year, monthOneBased - 1, Math.min(Math.max(day, 1), lastDay))
}

export function addMonthsClamped(date: Date, months: number): Date {
  const totalMonths = date.getFullYear() * 12 + date.getMonth() + months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthZeroBased = ((totalMonths % 12) + 12) % 12
  return clampDayToMonth(targetYear, targetMonthZeroBased + 1, date.getDate())
}

export function toYearMonth(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function toIsoDateString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function resolveQuotationExpiryDate(
  quotationDate?: string | null,
  expiryMonth?: string | null,
): Date {
  const baseDate = parseQuotationDate(quotationDate) ?? new Date()
  if (expiryMonth && /^\d{4}-\d{2}$/.test(expiryMonth.trim())) {
    const [yearStr, monthStr] = expiryMonth.trim().split('-')
    const year = Number(yearStr)
    const month = Number(monthStr)
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      return clampDayToMonth(year, month, baseDate.getDate())
    }
  }
  return addMonthsClamped(baseDate, 1)
}

export function resolveQuotationExpiryIso(
  quotationDate?: string | null,
  expiryMonth?: string | null,
): string {
  return toIsoDateString(resolveQuotationExpiryDate(quotationDate, expiryMonth))
}

export function getExpiryMonthPickerValue(
  quotationDate?: string | null,
  expiryMonth?: string | null,
): string {
  if (expiryMonth && /^\d{4}-\d{2}$/.test(expiryMonth.trim())) {
    return expiryMonth.trim()
  }
  return toYearMonth(resolveQuotationExpiryDate(quotationDate, null))
}
