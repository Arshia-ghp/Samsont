import { describe, it, expect } from 'vitest';
import { calculatePosition } from './investments';
import type { InvestmentTrade } from './types';

const dates: Record<string, string> = { '1': '2026-05-10', '2': '2026-05-12', '3': '2026-05-20' };
const t = (
  id: string,
  side: 'buy' | 'sell',
  quantity: number,
  unitPrice: number,
  fee = 0,
  tax = 0
): InvestmentTrade => ({
  id,
  assetId: 'a',
  date: dates[id] ?? '2026-05-21',
  createdAt: `${dates[id] ?? '2026-05-21'}T00:00:00.000Z`,
  accountId: 'main-card',
  side,
  quantity,
  unitPrice,
  fee,
  tax
});

describe('investment engine', () => {
  it('calculates FIFO realized profit across older purchases', () => {
    const p = calculatePosition([t('1', 'buy', 10, 100), t('2', 'buy', 10, 120), t('3', 'sell', 12, 150)]);
    expect(p.quantity).toBe(8);
    expect(p.realizedPnl).toBe(560);
    expect(p.cost).toBe(960);
  });

  it('rejects selling more than the current position', () => {
    expect(() => calculatePosition([t('1', 'buy', 2, 100), t('3', 'sell', 3, 110)])).toThrow();
  });

  it('includes purchase fees and taxes in the cost basis', () => {
    const p = calculatePosition([t('1', 'buy', 2, 100, 10, 4)]);
    expect(p.cost).toBe(214);
    expect(p.averageCost).toBe(107);
  });

  it('supports weighted-average realized profit with sale costs', () => {
    const p = calculatePosition([
      t('1', 'buy', 10, 100, 10),
      t('2', 'buy', 10, 120, 20),
      t('3', 'sell', 5, 150, 5, 5)
    ], 'AVERAGE');
    expect(p.quantity).toBe(15);
    expect(p.realizedPnl).toBe(182.5);
    expect(p.cost).toBe(1672.5);
    expect(p.averageCost).toBe(111.5);
  });

  it('rejects invalid quantities and negative commissions', () => {
    expect(() => calculatePosition([t('1', 'buy', 0, 100)])).toThrow();
    expect(() => calculatePosition([t('1', 'buy', 2, 100, -1)])).toThrow();
  });
});
