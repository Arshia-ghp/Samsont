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

describe('backup validation and currency migration', () => {
  it('converts every legacy Toman money field to Rial and strips legacy account references', () => {
    const parsed = parseBackup(validBackup());
    expect(parsed.transactions[0].amount).toBe(1250000);
    expect(parsed.transactions[0]).not.toHaveProperty('accountId');
    expect(parsed.assets[0].kind).toBe('gold');
    expect(parsed.assets[0].currentPrice).toBe(50000000);
    expect(parsed.trades[0].unitPrice).toBe(45000000);
    expect(parsed.trades[0].fee).toBe(100000);
    expect(parsed.trades[0].tax).toBe(0);
    expect(parsed.settings.accountingMethod).toBe('AVERAGE');
    expect(parsed.settings.messagesEnabled).toBe(false);
  });

  it('restores legacy backups with an empty Blu notification inbox', () => {
    expect(parseBackup(validBackup()).bankEvents).toEqual([]);
  });

  it('validates and restores local Blu notification events in schema version 4', () => {
    const event = {
      id: 'blu-1', source: 'blu', sourcePackage: 'com.samanpr.blu',
      direction: 'credit', amount: 120000, balance: 89251793,
      jalaliDate: '1405/10/07', time: '11:44', date: '2026-12-28',
      receivedAt: '2026-12-28T08:14:00.000Z', description: 'واریز پول', status: 'pending',
    };
    const backup = { ...validBackup(), schemaVersion: 4, currency: 'IRR', bankEvents: [event] };
    expect(parseBackup(backup).bankEvents).toEqual([event]);
  });

  it('validates and restores schema-v5 Blu statement rows', () => {
    const backup = {
      ...validBackup(),
      schemaVersion: 5,
      currency: 'IRR',
      bankEvents: [],
      bankStatementRows: [{"id":"statement-row-1","documentNumber":"7002","transactionType":"انتقال به کارت","description":"انتقال آزمایشی","direction":"debit","amount":190,"balance":1110,"jalaliDate":"1405/02/20","time":"12:00:00","date":"2026-05-10","importedAt":"2026-05-10T09:00:00.000Z","status":"matched","reviewRequired":false,"transactionId":"tx-1","matchedNotificationId":"notice-1","suggestedKind":"transfer"}],
    };
    expect(parseBackup(backup).bankStatementRows).toEqual([{"id":"statement-row-1","documentNumber":"7002","transactionType":"انتقال به کارت","description":"انتقال آزمایشی","direction":"debit","amount":190,"balance":1110,"jalaliDate":"1405/02/20","time":"12:00:00","date":"2026-05-10","importedAt":"2026-05-10T09:00:00.000Z","status":"matched","reviewRequired":false,"transactionId":"tx-1","matchedNotificationId":"notice-1","suggestedKind":"transfer"}]);
  });

  it('defaults statement rows to an empty list in older schema-v4 backups', () => {
    const backup = { ...validBackup(), schemaVersion: 4, currency: 'IRR', bankEvents: [] };
    expect(parseBackup(backup).bankStatementRows).toEqual([]);
  });

  it('rejects bank events from packages other than Blu', () => {
    const backup = { ...validBackup(), schemaVersion: 4, currency: 'IRR', bankEvents: [{
      id: 'other-app', source: 'blu', sourcePackage: 'com.example.other',
      direction: 'credit', amount: 1000, balance: null, jalaliDate: null, time: null,
      date: '2026-12-28', receivedAt: '2026-12-28T08:14:00.000Z',
      description: 'واریز پول', status: 'needs_review',
    }] };
    expect(() => parseBackup(backup)).toThrow('منبع اعلان بانکی');
  });

  it('does not convert amounts in a version 3 Rial backup', () => {
    const backup = { ...validBackup(), schemaVersion: 3, currency: 'IRR' };
    const parsed = parseBackup(backup);
    expect(parsed.transactions[0].amount).toBe(125000);
    expect(parsed.assets[0].currentPrice).toBe(5000000);
    expect(parsed.trades[0].unitPrice).toBe(4500000);
    expect(parsed.trades[0].fee).toBe(10000);
  });

  it('treats a backup without a schema version as a legacy Toman backup', () => {
    const backup = validBackup() as Record<string, unknown>;
    delete backup.schemaVersion;
    const parsed = parseBackup(backup);
    expect(parsed.transactions[0].amount).toBe(1250000);
  });

  it('rejects unsupported future backup schema versions', () => {
    const backup = { ...validBackup(), schemaVersion: 99, currency: 'IRR' };
    expect(() => parseBackup(backup)).toThrow('نسخه ساختار');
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

  it('rejects legacy amounts that cannot be represented safely in Rial', () => {
    const backup = validBackup();
    backup.transactions[0].amount = Number.MAX_SAFE_INTEGER;
    expect(() => parseBackup(backup)).toThrow('محدوده عدد امن');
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
