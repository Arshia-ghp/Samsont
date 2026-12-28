import type { TransactionKind } from './types';

const DEFAULT_INCOME_SOURCE = 'فروش اپ';

const normalizeDigits = (value: string): string =>
  value.replace(/[۰-۹٠-٩]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
  });

const clean = (value: string): string =>
  normalizeDigits(value)
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('fa-IR');

export interface SmartEntryResult {
  kind: Exclude<TransactionKind, 'transfer'>;
  amount: number;
  source: string;
  sourceInferred: boolean;
}

export function parseSmartEntry(text: string, knownSources: string[] = [], lastUsedSource = ''): SmartEntryResult | null {
  const normalized = clean(text);
  const amountMatch = normalized.match(/(\d+(?:[,.٬،٫]\d+)*)\s*(میلیارد|میلیون|ملیون|هزار)?\s*(ریال|تومان|تومن)?/);
  if (!amountMatch) return null;

  const numericText = amountMatch[1].replace(/[,٬،]/g, '').replace(/٫/g, '.');
  const numeric = Number(numericText);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const multiplier = amountMatch[2] === 'هزار' ? 1_000
    : amountMatch[2] === 'میلیون' || amountMatch[2] === 'ملیون' ? 1_000_000
    : amountMatch[2] === 'میلیارد' ? 1_000_000_000 : 1;
  const currencyMultiplier = amountMatch[3] === 'تومان' || amountMatch[3] === 'تومن' ? 10 : 1;
  const amount = Math.round(numeric * multiplier * currencyMultiplier);
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;

  const isDeposit = /غیر\s*درآمدی|واریزی|بازپرداخت|برگشت\s*وجه|پس\s*دادن\s*قرض/.test(normalized);
  const isIncome = /درآمد|فروش|دریافت|حقوق|دستمزد|سود/.test(normalized);
  const isExpense = /هزینه|خرید|پرداخت|خرج/.test(normalized);
  const kind: SmartEntryResult['kind'] = isDeposit ? 'deposit' : isIncome ? 'income' : isExpense ? 'expense' : 'income';

  let source = '';
  let sourceInferred = false;
  const sortedKnown = [...new Set(knownSources.map(s => s.trim()).filter(Boolean))]
    .sort((a, b) => clean(b).length - clean(a).length);
  const matchedKnown = sortedKnown.find(candidate => normalized.includes(clean(candidate)));
  if (matchedKnown && kind !== 'expense') {
    source = matchedKnown;
    sourceInferred = true;
  } else if (kind !== 'expense') {
    const afterPreposition = normalized.match(/(?:از|بابت|برای|مال)\s+(.+?)(?=\s+(?:برای|بابت|توضیح|که)\b|$)/);
    if (afterPreposition) {
      source = afterPreposition[1]
        .replace(/^(درآمد|دریافتی|واریزی)\s+/, '')
        .replace(/[.!،؛]+$/g, '')
        .trim();
    } else {
      const remainder = normalized
        .replace(amountMatch[0], ' ')
        .replace(/تومان|تومن|ریال|درآمد|دریافتی|واریزی|غیر\s*درآمدی|از|بابت|مال|دریافت|حقوق|دستمزد|سود/g, ' ')
        .replace(/[.!،؛]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      source = remainder;
    }
    if (source) sourceInferred = true;
  }

  // Normalize common descriptions of app sales to one stable source label.
  const mentionsAppSale = /فروش\s*(?:اپ(?:لیکیشن)?|برنامه|گام)|(?:اپ(?:لیکیشن)?|برنامه)\s*(?:فروخت|فروختم)/.test(normalized);
  if (kind === 'income' && mentionsAppSale) {
    source = normalized.includes('گام') ? 'فروش اپ گام' : 'فروش اپ';
    sourceInferred = true;
  }

  if (kind === 'income' && !source) {
    source = lastUsedSource.trim() || DEFAULT_INCOME_SOURCE;
    sourceInferred = true;
  }

  return { kind, amount, source, sourceInferred };
}
