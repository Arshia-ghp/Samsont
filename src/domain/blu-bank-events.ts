import { toIsoFromJalali, todayIso } from '../lib/date';
import type { NativeBluNotification } from '../plugins/blu-notifications';
import type { BluBankEvent } from './types';

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function localDateFromTimestamp(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return todayIso();
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return todayIso();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function normalizeJalaliDate(value: string | null): { label: string; iso: string } | null {
  if (!value) return null;
  const normalized = normalizeDigits(value).replace(/[.-]/g, '/');
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  try {
    const iso = toIsoFromJalali(year, month, day);
    return { label: `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`, iso };
  } catch {
    return null;
  }
}

export function toBluBankEvent(notification: NativeBluNotification): BluBankEvent {
  if (notification.sourcePackage !== 'com.samanpr.blu') throw new Error('اعلان از بستهٔ معتبر بلو دریافت نشده است.');
  const validDate = normalizeJalaliDate(notification.jalaliDate);
  const amount = typeof notification.amount === 'number'
    && Number.isSafeInteger(notification.amount)
    && notification.amount > 0
    ? notification.amount
    : null;
  const balance = typeof notification.balance === 'number'
    && Number.isSafeInteger(notification.balance)
    && notification.balance >= 0
    ? notification.balance
    : null;
  const postedAt = Number.isFinite(notification.postedAt) && notification.postedAt > 0 && notification.postedAt <= 8.64e15 ? notification.postedAt : Date.now();
  const complete = notification.direction !== 'unknown'
    && amount !== null && validDate !== null && /^\d{2}:\d{2}$/.test(notification.time || '');

  return {
    id: notification.id,
    source: 'blu',
    sourcePackage: notification.sourcePackage,
    direction: notification.direction,
    amount,
    balance,
    jalaliDate: validDate?.label ?? notification.jalaliDate,
    time: notification.time,
    date: validDate?.iso ?? localDateFromTimestamp(postedAt),
    receivedAt: new Date(postedAt).toISOString(),
    description: notification.description,
    status: complete && notification.parseStatus === 'parsed' ? 'pending' : 'needs_review',
  };
}
