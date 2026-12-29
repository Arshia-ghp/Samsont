import { describe, expect, it } from 'vitest';
import { categoryTotals, incomeSourceStats, sourceTotals, summarizeTransactions, sortTransactionsNewestFirst } from './ledger';
import type { Transaction } from './types';

const rows: Transaction[] = [
  { id: 'income-1', kind: 'income', amount: 1_000_000, date: '2026-12-01', createdAt: '2026-12-01T08:00:00.000Z', source: 'معدن' },
  { id: 'deposit-1', kind: 'deposit', amount: 500_000, date: '2026-12-02', createdAt: '2026-12-02T08:00:00.000Z', source: 'بازپرداخت قرض', counterparty: 'همکار' },
  { id: 'expense-1', kind: 'expense', amount: 300_000, date: '2026-12-03', createdAt: '2026-12-03T08:00:00.000Z', categoryId: 'food' },
  { id: 'transfer-1', kind: 'transfer', amount: 200_000, date: '2026-12-04', createdAt: '2026-12-04T08:00:00.000Z' },
  { id: 'outside', kind: 'income', amount: 9_000_000, date: '2026-11-30', createdAt: '2026-11-30T08:00:00.000Z', source: 'قدیمی' }
];

describe('ledger reporting', () => {
  it('keeps earned income, non-income deposits and expenses distinct', () => {
    expect(summarizeTransactions(rows, '2026-12-01', '2026-12-31')).toEqual({
      income: 1_000_000,
      expense: 300_000,
      deposits: 500_000,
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

  it('analyzes earned income by source, transaction count, average and share', () => {
    const stats = incomeSourceStats([
      ...rows,
      { id: 'income-2', kind: 'income', amount: 290_000, date: '2026-12-05', createdAt: '2026-12-05T08:00:00.000Z', source: 'فروش اپ' },
      { id: 'income-3', kind: 'income', amount: 290_000, date: '2026-12-06', createdAt: '2026-12-06T08:00:00.000Z', source: 'فروش اپ' }
    ], '2026-12-01', '2026-12-31');
    expect(stats).toEqual([
      { source: 'معدن', total: 1_000_000, count: 1, average: 1_000_000, share: 1_000_000 / 1_580_000 * 100 },
      { source: 'فروش اپ', total: 580_000, count: 2, average: 290_000, share: 580_000 / 1_580_000 * 100 }
    ]);
  });
  it('orders transactions by transaction date and then actual creation time', () => {
    const unordered: Transaction[] = [
      { id: 'older-same-day', kind: 'expense', amount: 10, date: '2026-12-29', createdAt: '2026-12-29T08:00:00.000Z' },
      { id: 'newer-same-day', kind: 'income', amount: 20, date: '2026-12-29', createdAt: '2026-12-29T09:00:00.000Z' },
      { id: 'yesterday', kind: 'deposit', amount: 30, date: '2026-12-28', createdAt: '2026-12-28T15:00:00.000Z' }
    ];
    expect(sortTransactionsNewestFirst(unordered).map(row => row.id))
      .toEqual(['newer-same-day', 'older-same-day', 'yesterday']);
    expect(unordered[0].id).toBe('older-same-day');
  });

});
