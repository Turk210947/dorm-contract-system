/**
 * Input validation helpers for Thai dormitory tenant onboarding forms.
 */

/**
 * Validate Thai mobile phone numbers (06/08/09 + 8 digits) or landline numbers (02-09 + 7-8 digits).
 * Accepts optional spaces, dashes, or parentheses around digits.
 */
export function validatePhone(phone: string): boolean {
  const cleaned = String(phone ?? '').replace(/[\s\-()]/g, '');
  if (/^0[689][0-9]{8}$/.test(cleaned)) return true;
  if (/^0[2-9][0-9]{7,8}$/.test(cleaned)) return true;
  return false;
}

/**
 * Validate email address. Accepts "-" when tenant chooses not to provide an email.
 */
export function validateEmail(email: string): boolean {
  const trimmed = String(email ?? '').trim();
  if (!trimmed) return false;
  if (trimmed === '-') return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

/**
 * Validate strict ISO calendar date in YYYY-MM-DD format (rejecting impossible dates like 2027-02-30).
 */
export function validateIsoDate(dateStr: string): boolean {
  const trimmed = String(dateStr ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}
