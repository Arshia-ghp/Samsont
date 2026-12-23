import { toGregorian, toJalaali, isValidJalaaliDate, jalaaliMonthLength } from 'jalaali-js';
export const MIN_DATE = '2026-05-09'; // 1405/02/19
export function toIsoFromJalali(jy:number,jm:number,jd:number): string {
 if (!isValidJalaaliDate(jy,jm,jd)) throw new Error('تاریخ شمسی معتبر نیست');
 const g=toGregorian(jy,jm,jd); return `${g.gy}-${String(g.gm).padStart(2,'0')}-${String(g.gd).padStart(2,'0')}`;
}
export function toJalaliLabel(iso:string): string {
 const [gy,gm,gd]=iso.slice(0,10).split('-').map(Number); const j=toJalaali(gy,gm,gd);
 return `${j.jy}/${String(j.jm).padStart(2,'0')}/${String(j.jd).padStart(2,'0')}`;
}
export function isAllowedDate(iso:string): boolean { return iso >= MIN_DATE; }
export function todayIso(): string { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
export type PersianPeriod = 'day' | 'week' | 'month' | 'year';
export function getPersianRange(period: PersianPeriod, base = todayIso()): readonly [string, string] {
  const [gy, gm, gd] = base.slice(0, 10).split('-').map(Number);
  if (period === 'day') return [base, base];
  if (period === 'week') {
    const d = new Date(`${base}T12:00:00`);
    const offset = (d.getDay() + 1) % 7; // Saturday is the first day of the week.
    const start = new Date(d); start.setDate(d.getDate() - offset);
    const end = new Date(start); end.setDate(start.getDate() + 6);
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
    return [iso(start), iso(end)];
  }
  const j = toJalaali(gy, gm, gd);
  const start = toGregorian(j.jy, period === 'month' ? j.jm : 1, 1);
  const endMonth = period === 'month' ? j.jm : 12;
  const end = toGregorian(j.jy, endMonth, jalaaliMonthLength(j.jy, endMonth));
  const iso = (x: {gy:number;gm:number;gd:number}) => `${x.gy}-${String(x.gm).padStart(2,'0')}-${String(x.gd).padStart(2,'0')}`;
  return [iso(start), iso(end)];
}
