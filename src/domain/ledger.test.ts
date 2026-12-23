import { describe, expect, it } from 'vitest';
import { categoryTotals, sourceTotals, summarizeTransactions } from './ledger';
import type { Transaction } from './types';

const rows: Transaction[] = [
  { id: 'income-1', kind: 'income', amount: 1_000_000, date: '2026-12-01', createdAt: '2026-12-01T08:00:00.000Z', source: 'معدن', accountId: 'main-card' },
  { id: 'deposit-1', kind: 'deposit', amount: 500_000, date: '2026-12-02', createdAt: '2026-12-02T08:00:00.000Z', source: 'بازپرداخت قرض', counterparty: 'همکار', accountId: 'main-card' },
  { id: 'expense-1', kind: 'expense', amount: 300_000, date: '2026-12-03', createdAt: '2026-12-03T08:00:00.000Z', categoryId: 'food', accountId: 'main-card' },
  { id: 'transfer-1', kind: 'transfer', amount: 200_000, date: '2026-12-04', createdAt: '2026-12-04T08:00:00.000Z', accountId: 'main-card', destinationAccountId: 'cash' },
  { id: 'outside', kind: 'income', amount: 9_000_000, date: '2026-11-30', createdAt: '2026-11-30T08:00:00.000Z', source: 'قدیمی' }
];

describe('ledger reporting', () => {
  it('keeps income, deposits, expenses and transfers distinct', () => {
    expect(summarizeTransactions(rows, '2026-12-01', '2026-12-31')).toEqual({
      income: 1_000_000,
      expense: 300_000,
      deposits: 500_000,
      transfers: 200_000,
      net: 1_200_000
    });
  });

  it('keeps non-income receipt origin and payer data out of earned-income totals', () => {
    expect(sourceTotals(rows, '2026-12-01', '2026-12-31')).toEqual([
      { source: 'معدن', amount: 1_000_000 }
    ]);
  });

  it('groups expenses by category and ignores rows outside the selected period', () => {
    expect(categoryTotals(rows, '2026-12-01', '2026-12-31')).toEqual([
      { categoryId: 'food', amount: 300_000 }
    ]);
  });
});
