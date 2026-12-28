import { describe, expect, it } from 'vitest';
import { toBluBankEvent } from './blu-bank-events';
import type { NativeBluNotification } from '../plugins/blu-notifications';

function notification(overrides: Partial<NativeBluNotification> = {}): NativeBluNotification {
  return {
    id: 'blu-event-1',
    sourcePackage: 'com.samanpr.blu',
    direction: 'credit',
    amount: 120000,
    balance: 89251793,
    jalaliDate: '۱۴۰۵.۱۰.۰۷',
    time: '11:44',
    description: 'واریز پول',
    postedAt: new Date('2026-12-28T08:14:00.000Z').getTime(),
    parseStatus: 'parsed',
    ...overrides,
  };
}

describe('toBluBankEvent', () => {
  it('converts a complete Persian Blu notice to a local event', () => {
    const event = toBluBankEvent(notification());
    expect(event.date).toBe('2026-12-28');
    expect(event.jalaliDate).toBe('1405/10/07');
    expect(event.amount).toBe(120000);
    expect(event.balance).toBe(89251793);
    expect(event.direction).toBe('credit');
    expect(event.status).toBe('pending');
    expect(event.sourcePackage).toBe('com.samanpr.blu');
  });

  it('keeps incomplete notices for manual review instead of inventing details', () => {
    const event = toBluBankEvent(notification({ amount: null, jalaliDate: null, time: null, parseStatus: 'needs_review' }));
    expect(event.amount).toBeNull();
    expect(event.status).toBe('needs_review');
    expect(event.date).toBe('2026-12-28');
  });

  it('rejects invalid Jalali dates and uses notification receipt date as a fallback', () => {
    const event = toBluBankEvent(notification({ jalaliDate: '۱۴۰۵/۱۳/۴۵' }));
    expect(event.status).toBe('needs_review');
    expect(event.jalaliDate).toBe('۱۴۰۵/۱۳/۴۵');
    expect(event.date).toBe('2026-12-28');
  });

  it('does not accept unsafe or zero transaction amounts', () => {
    expect(toBluBankEvent(notification({ amount: 0 })).amount).toBeNull();
    expect(toBluBankEvent(notification({ amount: Number.MAX_SAFE_INTEGER + 1 })).amount).toBeNull();
  });
});
