import { describe, expect, it } from 'vitest';
import { getPersianRange, isAllowedDate, MIN_DATE, toIsoFromJalali, toJalaliLabel } from './date';

describe('Persian date handling', () => {
  it('maps the configured minimum Jalali date to the correct ISO date', () => {
    expect(toIsoFromJalali(1405, 2, 19)).toBe(MIN_DATE);
    expect(toJalaliLabel(MIN_DATE)).toBe('1405/02/19');
    expect(isAllowedDate(MIN_DATE)).toBe(true);
    expect(isAllowedDate('2026-05-08')).toBe(false);
  });

  it('rejects invalid Jalali calendar dates', () => {
    expect(() => toIsoFromJalali(1405, 13, 1)).toThrow();
    expect(() => toIsoFromJalali(1405, 2, 32)).toThrow();
  });

  it('creates a Saturday-to-Friday week range', () => {
    const [start, end] = getPersianRange('week', '2026-12-23');
    expect(new Date(`${start}T12:00:00`).getDay()).toBe(6);
    expect(new Date(`${end}T12:00:00`).getDay()).toBe(5);
    expect((new Date(`${end}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime()) / 86_400_000).toBe(6);
  });

  it('creates Jalali month and year boundaries', () => {
    const [monthStart, monthEnd] = getPersianRange('month', '2026-12-23');
    const [yearStart, yearEnd] = getPersianRange('year', '2026-12-23');
    expect(toJalaliLabel(monthStart).endsWith('/01')).toBe(true);
    expect(toJalaliLabel(monthEnd).slice(0, 7)).toBe(toJalaliLabel(monthStart).slice(0, 7));
    expect(toJalaliLabel(yearStart).endsWith('/01/01')).toBe(true);
    expect(toJalaliLabel(yearEnd).startsWith(toJalaliLabel(yearStart).slice(0, 4))).toBe(true);
  });
});
