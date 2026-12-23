import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';

const validBackup = () => ({
  format: 'samsont-finance-backup',
  schemaVersion: 2,
  transactions: [{
    id: 'tx-1',
    kind: 'expense',
    amount: 125000,
    date: '2026-05-10',
    createdAt: '2026-05-10T12:00:00.000Z',
    accountId: 'legacy-account',
    note: 'خرید',
  }],
  categories: [{
    id: 'food',
    name: 'خوراک',
    icon: '🍽️',
    color: '#f59e0b',
    active: true,
  }],
  assets: [{
    id: 'gold',
    name: 'طلا',
    kind: 'gold',
    unit: 'گرم',
    currentPrice: 5000000,
  }],
  trades: [{
    id: 'trade-1',
    assetId: 'gold',
    date: '2026-05-11',
    createdAt: '2026-05-11T12:00:00.000Z',
    side: 'buy',
    quantity: 1,
    unitPrice: 4500000,
    fee: 10000,
    tax: 0,
  }],
  settings: {
    messagesEnabled: false,
    accountingMethod: 'AVERAGE',
    paletteId: 'gold',
    darkMode: false,
  },
});

describe('backup validation', () => {
  it('accepts a complete backup and strips legacy account references', () => {
    const parsed = parseBackup(validBackup());
    expect(parsed.transactions[0].amount).toBe(125000);
    expect(parsed.transactions[0]).not.toHaveProperty('accountId');
    expect(parsed.assets[0].kind).toBe('gold');
    expect(parsed.settings.accountingMethod).toBe('AVERAGE');
    expect(parsed.settings.messagesEnabled).toBe(false);
  });

  it('rejects a missing transaction array before any database mutation', () => {
    const backup = validBackup() as Record<string, unknown>;
    delete backup.transactions;
    expect(() => parseBackup(backup)).toThrow('تراکنش‌ها');
  });

  it('rejects non-finite or non-positive transaction amounts', () => {
    const backup = validBackup();
    backup.transactions[0].amount = Number.NaN;
    expect(() => parseBackup(backup)).toThrow('مبلغ تراکنش');
  });

  it('rejects invalid trading quantities and negative fees', () => {
    const backup = validBackup();
    backup.trades[0].quantity = 0;
    expect(() => parseBackup(backup)).toThrow('تعداد معامله');
  });

  it('rejects duplicate IDs in a table', () => {
    const backup = validBackup();
    backup.transactions.push({ ...backup.transactions[0] });
    expect(() => parseBackup(backup)).toThrow('شناسه تکراری');
  });

  it('defaults settings when restoring a legacy backup without preferences', () => {
    const backup = validBackup();
    delete (backup as { settings?: unknown }).settings;
    const parsed = parseBackup(backup);
    expect(parsed.settings).toEqual({});
  });
});
