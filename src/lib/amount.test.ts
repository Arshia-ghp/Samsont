import { describe, expect, it } from 'vitest';
import { formatGroupedAmount, parseGroupedAmount, parseOptionalGroupedAmount, tomanToRial } from './amount';

describe('grouped currency input', () => {
  it('groups Latin digits in thousands', () => {
    expect(formatGroupedAmount('2500000')).toBe('2,500,000');
  });

  it('normalizes Persian and Arabic-Indic digits', () => {
    expect(formatGroupedAmount('۲۵۰۰۰۰۰')).toBe('2,500,000');
    expect(formatGroupedAmount('٢٥٠٠٠٠٠')).toBe('2,500,000');
  });

  it('removes old separators before regrouping', () => {
    expect(formatGroupedAmount('2,500,000')).toBe('2,500,000');
    expect(formatGroupedAmount('۲۵۰٬۰۰۰')).toBe('250,000');
  });

  it('parses formatted values back to the original integer', () => {
    expect(parseGroupedAmount('2,500,000')).toBe(2500000);
    expect(parseGroupedAmount('۲٬۵۰۰٬۰۰۰')).toBe(2500000);
    expect(parseGroupedAmount('٢٬٥٠٠٬٠٠٠')).toBe(2500000);
  });

  it('returns an empty string for empty input and NaN for a required empty amount', () => {
    expect(formatGroupedAmount('')).toBe('');
    expect(parseGroupedAmount('')).toBeNaN();
    expect(parseGroupedAmount('abc')).toBeNaN();
  });

  it('treats a cleared optional fee or tax input as zero', () => {
    expect(parseOptionalGroupedAmount('')).toBe(0);
    expect(parseOptionalGroupedAmount('۰')).toBe(0);
    expect(parseOptionalGroupedAmount('12,500')).toBe(12500);
  });
  it('converts legacy whole-Toman values to Rial without rounding', () => {
    expect(tomanToRial(290000)).toBe(2900000);
    expect(tomanToRial(0)).toBe(0);
    expect(() => tomanToRial(1.5)).toThrow();
    expect(() => tomanToRial(Number.MAX_SAFE_INTEGER)).toThrow();
  });

});
