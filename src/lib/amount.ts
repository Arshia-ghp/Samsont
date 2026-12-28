const normalizeDigits = (value: string | number): string =>
  String(value).replace(/[۰-۹٠-٩]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
  });

/** Keep only whole-number digits and format them for Iranian Rial entry fields. */
export function formatGroupedAmount(value: string | number): string {
  const digits = normalizeDigits(value).replace(/[^0-9]/g, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Convert a grouped Persian/Arabic/Latin currency input to a JavaScript number. */
export function parseGroupedAmount(value: string | number): number {
  const digits = normalizeDigits(value).replace(/[^0-9]/g, '');
  return digits.length > 0 ? Number(digits) : Number.NaN;
}

/** Blank optional fee/tax fields are treated as zero rather than NaN. */
export function parseOptionalGroupedAmount(value: string | number): number {
  const parsed = parseGroupedAmount(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Convert legacy whole-Toman values to whole Rial values.
 * Reject values that cannot be represented safely instead of silently rounding.
 */
export function tomanToRial(amount: number): number {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError('مبلغ قدیمی برای تبدیل به ریال معتبر نیست.');
  }
  const rial = amount * 10;
  if (!Number.isSafeInteger(rial)) {
    throw new RangeError('مبلغ پس از تبدیل به ریال از محدوده عدد امن خارج می‌شود.');
  }
  return rial;
}
