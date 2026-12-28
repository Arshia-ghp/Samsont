import { describe, expect, it } from 'vitest';
import { parseSmartEntry } from './smart-entry';

describe('smart transaction entry', () => {
  it('parses Persian amount units and an explicit income source', () => {
    expect(parseSmartEntry('۲۹۰ هزار تومان درآمد از فروش اپ')).toEqual({
      kind: 'income', amount: 290_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('keeps the sale source when the user omits the word from', () => {
    expect(parseSmartEntry('درآمد ۲۹۰ هزار تومان فروش اپ')).toEqual({
      kind: 'income', amount: 290_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('reuses the last income source when the user omits it', () => {
    expect(parseSmartEntry('290 هزار تومن درآمد', ['فروش اپ'], 'فروش اپ')).toEqual({
      kind: 'income', amount: 290_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('matches a previously saved source without duplicating its spelling', () => {
    expect(parseSmartEntry('درآمد ۲۹۰۰۰۰ تومان بابت فروش اپ', ['فروش اپ'])).toEqual({
      kind: 'income', amount: 290_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('recognizes expense and non-income deposits', () => {
    expect(parseSmartEntry('هزینه ۱۲۵ هزار تومان خرید غذا')?.kind).toBe('expense');
    expect(parseSmartEntry('۵۰۰ هزار تومان واریزی غیر درآمدی بابت برگشت وجه')?.kind).toBe('deposit');
  });

  it('supports grouped amounts and million units', () => {
    expect(parseSmartEntry('درآمد 2,900,000 تومان از مشاوره')?.amount).toBe(2_900_000);
    expect(parseSmartEntry('درآمد ۲.۵ میلیون تومان از پروژه')?.amount).toBe(2_500_000);
  });

  it('rejects missing or invalid amounts', () => {
    expect(parseSmartEntry('درآمد از فروش اپ')).toBeNull();
    expect(parseSmartEntry('۰ تومان درآمد')).toBeNull();
  });
});
