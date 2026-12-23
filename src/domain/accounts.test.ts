import { describe, expect, it } from 'vitest';
import { calculateAccountBalance, calculateTotalBalance } from './accounts';
import type { Account, InvestmentTrade, Transaction } from './types';

const account: Account = { id: 'card-a', name: 'کارت اول', openingBalance: 1_000, color: '#fff' };
const transactions: Transaction[] = [
  { id: 'in', kind: 'income', amount: 500, date: '2026-12-01', createdAt: '', accountId: 'card-a' },
  { id: 'deposit', kind: 'deposit', amount: 300, date: '2026-12-01', createdAt: '', accountId: 'card-a' },
  { id: 'expense', kind: 'expense', amount: 200, date: '2026-12-01', createdAt: '', accountId: 'card-a' },
  { id: 'out', kind: 'transfer', amount: 100, date: '2026-12-01', createdAt: '', accountId: 'card-a', destinationAccountId: 'card-b' },
  { id: 'in-transfer', kind: 'transfer', amount: 50, date: '2026-12-01', createdAt: '', accountId: 'card-b', destinationAccountId: 'card-a' }
];
const trades: InvestmentTrade[] = [
  { id: 'buy', assetId: 'gold', date: '2026-12-01', createdAt: '', accountId: 'card-a', side: 'buy', quantity: 2, unitPrice: 100, fee: 10, tax: 5 },
  { id: 'sell', assetId: 'gold', date: '2026-12-02', createdAt: '', accountId: 'card-a', side: 'sell', quantity: 1, unitPrice: 160, fee: 4, tax: 1 }
];

describe('account balance calculation', () => {
  it('includes opening balance, cash flow, transfers and net investment cash flow', () => {
    expect(calculateAccountBalance(account, transactions, trades)).toBe(1_490);
  });

  it('treats a transfer as zero-sum across the involved accounts', () => {
    const second: Account = { id: 'card-b', name: 'کارت دوم', openingBalance: 0, color: '#000' };
    expect(calculateTotalBalance([account, second], transactions, [])).toBe(1_550);
  });

  it('does not count another account transactions or investments', () => {
    const other: Account = { id: 'card-c', name: 'کارت سوم', openingBalance: 250, color: '#000' };
    expect(calculateAccountBalance(other, transactions, trades)).toBe(250);
  });
});
