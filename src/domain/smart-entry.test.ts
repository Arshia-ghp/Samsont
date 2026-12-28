import { describe, expect, it } from 'vitest';
import { parseSmartEntry } from './smart-entry';

describe('smart transaction entry', () => {
  it('parses Persian amount units and an explicit income source', () => {
    expect(parseSmartEntry('۲۹۰ هزار تومان درآمد از فروش اپ')).toEqual({
      kind: 'income', amount: 2_900_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('keeps the sale source when the user omits the word from', () => {
    expect(parseSmartEntry('درآمد ۲۹۰ هزار تومان فروش اپ')).toEqual({
      kind: 'income', amount: 2_900_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('infers app sales for a first income-only entry when no history exists', () => {
    expect(parseSmartEntry('۲۹۰ هزار تومان درآمد')).toEqual({
      kind: 'income', amount: 2_900_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('uses the last saved income source before the first-entry default', () => {
    expect(parseSmartEntry('290 هزار تومن درآمد', ['فروش اپ'], 'مشاوره')).toEqual({
      kind: 'income', amount: 2_900_000, source: 'مشاوره', sourceInferred: true
    });
  });

  it('matches a previously saved source without duplicating its spelling', () => {
    expect(parseSmartEntry('درآمد ۲۹۰۰۰۰ تومان بابت فروش اپ', ['فروش اپ'])).toEqual({
      kind: 'income', amount: 2_900_000, source: 'فروش اپ', sourceInferred: true
    });
  });

  it('normalizes Gaam sales to the dedicated app-sales source', () => {
    expect(parseSmartEntry('۲۹۰ هزار تومان درآمد از فروش گام')).toEqual({
      kind: 'income', amount: 2_900_000, source: 'فروش اپ گام', sourceInferred: true
    });
  });

  it('recognizes expense and non-income deposits', () => {
    expect(parseSmartEntry('هزینه ۱۲۵ هزار تومان خرید غذا')?.kind).toBe('expense');
    expect(parseSmartEntry('۵۰۰ هزار تومان واریزی غیر درآمدی بابت برگشت وجه')?.kind).toBe('deposit');
  });

  it('supports grouped amounts and million units', () => {
    expect(parseSmartEntry('درآمد 2,900,000 تومان از مشاوره')?.amount).toBe(29_000_000);
    expect(parseSmartEntry('درآمد ۲.۵ میلیون تومان از پروژه')?.amount).toBe(25_000_000);
  });


  it('treats explicit Rial amounts as Rial without conversion', () => {
    expect(parseSmartEntry('۲۹۰ هزار ریال درآمد از مشاوره')).toEqual({
      kind: 'income', amount: 290_000, source: 'مشاوره', sourceInferred: true
    });
  });

  it('assumes Rial when a natural-language amount has no currency suffix', () => {
    expect(parseSmartEntry('۲۹۰ هزار درآمد از مشاوره')?.amount).toBe(290_000);
  });

  it('converts explicit Toman amounts to Rial', () => {
    expect(parseSmartEntry('۲.۵ میلیون تومان درآمد از پروژه')?.amount).toBe(25_000_000);
  });

  it('rejects missing or invalid amounts', () => {
    expect(parseSmartEntry('درآمد از فروش اپ')).toBeNull();
    expect(parseSmartEntry('۰ تومان درآمد')).toBeNull();
  });
});
