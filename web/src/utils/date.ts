import type { ContractRecord } from '../types/contract';

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Calculate lease end date in YYYY-MM-DD format.
 * Example: calculateLeaseEndDate('2027-01-01', 12) => '2027-12-31'
 */
export function calculateLeaseEndDate(startDateIso: string, leaseMonths: number): string {
  const parts = parseIsoDateParts(startDateIso);
  if (!parts) {
    throw new Error(`Invalid start date ISO string: ${startDateIso}`);
  }
  const months = Number(leaseMonths);
  if (!Number.isFinite(months) || months <= 0) {
    throw new Error(`Invalid leaseMonths: ${leaseMonths}`);
  }

  const wholeMonths = Math.round(months);
  const targetMonthIndex = parts.month - 1 + wholeMonths;
  const targetYear = parts.year + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(parts.day, lastDayOfTargetMonth);

  const endUtc = new Date(Date.UTC(targetYear, targetMonth, clampedDay) - MS_PER_DAY);
  return `${endUtc.getUTCFullYear()}-${pad2(endUtc.getUTCMonth() + 1)}-${pad2(endUtc.getUTCDate())}`;
}

/**
 * Extract date/time components in Asia/Bangkok timezone (UTC+7) so timestamps
 * always render consistently in Thai local time regardless of host timezone.
 */
function getBangkokParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const bkkMs = date.getTime() + 7 * 60 * 60 * 1000;
  const bkkDate = new Date(bkkMs);
  return {
    year: bkkDate.getUTCFullYear(),
    month: bkkDate.getUTCMonth() + 1,
    day: bkkDate.getUTCDate(),
    hour: bkkDate.getUTCHours(),
    minute: bkkDate.getUTCMinutes(),
  };
}

/**
 * Format an ISO date (`YYYY-MM-DD`) or ISO timestamp into Thai Buddhist Era (พ.ศ.).
 * Examples:
 *  - `2027-01-01` -> `1 มกราคม พ.ศ. 2570`
 *  - `2026-12-25T07:30:00Z` (includeTime: true) -> `25 ธันวาคม พ.ศ. 2569 เวลา 14:30 น.`
 */
export function formatThaiDate(isoDateOrTimestamp: string, includeTime = false): string {
  const raw = String(isoDateOrTimestamp ?? '').trim();
  if (!raw) return '-';

  const dateOnly = parseIsoDateParts(raw);
  if (dateOnly) {
    const beYear = dateOnly.year + 543;
    const base = `${dateOnly.day} ${THAI_MONTHS[dateOnly.month - 1]} พ.ศ. ${beYear}`;
    return includeTime ? `${base} เวลา 00:00 น.` : base;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }

  const bkk = getBangkokParts(parsed);
  const beYear = bkk.year + 543;
  const base = `${bkk.day} ${THAI_MONTHS[bkk.month - 1]} พ.ศ. ${beYear}`;
  if (!includeTime) {
    return base;
  }
  return `${base} เวลา ${pad2(bkk.hour)}:${pad2(bkk.minute)} น.`;
}

function toUtcMidnightMs(isoOrTimestamp: string): number {
  const dateOnly = parseIsoDateParts(isoOrTimestamp);
  if (dateOnly) {
    return Date.UTC(dateOnly.year, dateOnly.month - 1, dateOnly.day);
  }
  const parsed = new Date(isoOrTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return NaN;
  }
  const bkk = getBangkokParts(parsed);
  return Date.UTC(bkk.year, bkk.month - 1, bkk.day);
}

/**
 * Compute remaining whole calendar days until `endDateIso` relative to `referenceDateIso`
 * (defaults to today in Asia/Bangkok timezone). Negative values mean already expired.
 */
export function daysUntilExpiry(endDateIso: string, referenceDateIso?: string): number {
  const endMs = toUtcMidnightMs(endDateIso);
  if (Number.isNaN(endMs)) return 0;

  const refMs = referenceDateIso
    ? toUtcMidnightMs(referenceDateIso)
    : toUtcMidnightMs(new Date().toISOString());
  if (Number.isNaN(refMs)) return 0;

  return Math.round((endMs - refMs) / MS_PER_DAY);
}

/**
 * Return a new array of contracts sorted ascending by `end_date` (expiring soonest first).
 * Contracts with status `'purged'` are always pushed to the bottom.
 */
export function sortContractsByExpiry(contracts: ContractRecord[]): ContractRecord[] {
  return [...contracts].sort((a, b) => {
    const aPurged = a.status === 'purged' ? 1 : 0;
    const bPurged = b.status === 'purged' ? 1 : 0;
    if (aPurged !== bPurged) {
      return aPurged - bPurged;
    }

    const aMs = toUtcMidnightMs(a.end_date);
    const bMs = toUtcMidnightMs(b.end_date);
    const aInvalid = Number.isNaN(aMs);
    const bInvalid = Number.isNaN(bMs);

    if (aInvalid && bInvalid) return 0;
    if (aInvalid) return 1;
    if (bInvalid) return -1;
    if (aMs !== bMs) return aMs - bMs;

    return a.contract_id.localeCompare(b.contract_id);
  });
}
