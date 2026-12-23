import { describe, it, expect } from 'vitest';
import { calculatePosition } from './investments';
import type { InvestmentTrade } from './types';
const t = (id: string, side: 'buy' | 'sell', quantity: number, unitPrice: number, fee = 0): InvestmentTrade => ({
  id, assetId: 'a', date: `2026-05-${id === '1' ? '10' : id === '2' ? '12' : '20'}`, createdAt: `2026-05-${id === '1' ? '10' : id === '2' ? '12' : '20'}T00:00:00.000Z`, accountId: 'main-card', side, quantity, unitPrice, fee, tax: 0
});
describe('investment engine', () => {
  it('calculates FIFO realized profit across older purchases', () => {
    const p = calculatePosition([t('1', 'buy', 10, 100), t('2', 'buy', 10, 120), t('3', 'sell', 12, 150)]);
    expect(p.quantity).toBe(8); expect(p.realizedPnl).toBe(560); expect(p.cost).toBe(960);
  });
  it('rejects selling more than the current position', () => {
    expect(() => calculatePosition([t('1', 'buy', 2, 100), t('3', 'sell', 3, 110)])).toThrow();
  });
  it('includes purchase fees in cost basis', () => {
    const p = calculatePosition([t('1', 'buy', 2, 100, 10)]);
    expect(p.cost).toBe(210); expect(p.averageCost).toBe(105);
  });
});
