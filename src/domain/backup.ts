import { tomanToRial } from '../lib/amount';
import type {
  AppSettings,
  Category,
  InvestmentAsset,
  InvestmentTrade,
  Transaction,
  BluBankEvent,
  BluStatementRow,
} from './types';

export interface ParsedBackup {
  transactions: Transaction[];
  categories: Category[];
  assets: InvestmentAsset[];
  trades: InvestmentTrade[];
  bankEvents: BluBankEvent[];
  bankStatementRows: BluStatementRow[];
  settings: Partial<AppSettings>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`فیلد «${label}» در پشتیبان معتبر نیست.`);
  }
  return value;
}

function validDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`تاریخ «${label}» در پشتیبان معتبر نیست.`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`تاریخ «${label}» در پشتیبان معتبر نیست.`);
  }
  return value;
}

function finiteNumber(value: unknown, label: string, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) {
    throw new Error(`مقدار «${label}» در پشتیبان معتبر نیست.`);
  }
  return value;
}

function assertArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`بخش «${label}» در فایل پشتیبان وجود ندارد یا معتبر نیست؛ اطلاعات فعلی تغییر نکرد.`);
  }
  return value;
}

function assertUniqueIds<T extends { id: string }>(items: T[], label: string): void {
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) {
      throw new Error(`شناسه تکراری در بخش «${label}» پشتیبان پیدا شد.`);
    }
    ids.add(item.id);
  }
}

function parseTransaction(value: unknown, index: number): Transaction {
  if (!isRecord(value)) throw new Error(`تراکنش شماره ${index + 1} معتبر نیست.`);
  const id = requiredString(value.id, 'شناسه تراکنش');
  const kind = value.kind;
  if (!['expense', 'income', 'deposit', 'transfer'].includes(String(kind))) {
    throw new Error(`نوع تراکنش شماره ${index + 1} معتبر نیست.`);
  }
  const date = validDate(value.date, 'تراکنش');
  const createdAt = typeof value.createdAt === 'string' && value.createdAt.trim()
    ? value.createdAt
    : `${date}T12:00:00.000Z`;
  const amount = finiteNumber(value.amount, 'مبلغ تراکنش', Number.MIN_VALUE);
  const optionalString = (name: string): string | undefined => {
    const field = value[name];
    if (field === undefined || field === null || field === '') return undefined;
    if (typeof field !== 'string') throw new Error(`فیلد «${name}» در تراکنش معتبر نیست.`);
    return field;
  };
  return {
    id,
    kind: kind as Transaction['kind'],
    amount,
    date,
    createdAt,
    categoryId: optionalString('categoryId'),
    source: optionalString('source'),
    counterparty: optionalString('counterparty'),
    note: optionalString('note'),
    investmentId: optionalString('investmentId'),
  };
}

function parseCategory(value: unknown, index: number): Category {
  if (!isRecord(value)) throw new Error(`دسته‌بندی شماره ${index + 1} معتبر نیست.`);
  if (typeof value.active !== 'boolean') throw new Error(`وضعیت دسته‌بندی شماره ${index + 1} معتبر نیست.`);
  return {
    id: requiredString(value.id, 'شناسه دسته‌بندی'),
    name: requiredString(value.name, 'نام دسته‌بندی'),
    icon: requiredString(value.icon, 'نماد دسته‌بندی'),
    color: requiredString(value.color, 'رنگ دسته‌بندی'),
    active: value.active,
  };
}

function parseAsset(value: unknown, index: number): InvestmentAsset {
  if (!isRecord(value)) throw new Error(`دارایی شماره ${index + 1} معتبر نیست.`);
  const kind = value.kind;
  if (!['stock', 'gold', 'other'].includes(String(kind))) {
    throw new Error(`نوع دارایی شماره ${index + 1} معتبر نیست.`);
  }
  const price = value.currentPrice === undefined || value.currentPrice === null
    ? undefined
    : finiteNumber(value.currentPrice, 'قیمت روز دارایی');
  return {
    id: requiredString(value.id, 'شناسه دارایی'),
    name: requiredString(value.name, 'نام دارایی'),
    kind: kind as InvestmentAsset['kind'],
    unit: requiredString(value.unit, 'واحد دارایی'),
    ...(price === undefined ? {} : { currentPrice: price }),
    ...(typeof value.symbol === 'string' ? { symbol: value.symbol } : {}),
  };
}

function parseTrade(value: unknown, index: number): InvestmentTrade {
  if (!isRecord(value)) throw new Error(`معامله شماره ${index + 1} معتبر نیست.`);
  const side = value.side;
  if (side !== 'buy' && side !== 'sell') {
    throw new Error(`نوع معامله شماره ${index + 1} معتبر نیست.`);
  }
  const date = validDate(value.date, 'معامله');
  const createdAt = typeof value.createdAt === 'string' && value.createdAt.trim()
    ? value.createdAt
    : `${date}T12:00:00.000Z`;
  return {
    id: requiredString(value.id, 'شناسه معامله'),
    assetId: requiredString(value.assetId, 'شناسه دارایی معامله'),
    date,
    createdAt,
    side,
    quantity: finiteNumber(value.quantity, 'تعداد معامله', Number.MIN_VALUE),
    unitPrice: finiteNumber(value.unitPrice, 'قیمت واحد'),
    fee: finiteNumber(value.fee ?? 0, 'کارمزد'),
    tax: finiteNumber(value.tax ?? 0, 'مالیات'),
    ...(typeof value.note === 'string' ? { note: value.note } : {}),
  };
}

function parseBankEvent(value: unknown, index: number): BluBankEvent {
  if (!isRecord(value)) throw new Error(`اعلان بانکی شماره ${index + 1} معتبر نیست.`);
  const direction = value.direction;
  if (direction !== 'credit' && direction !== 'debit') throw new Error(`جهت اعلان بانکی شماره ${index + 1} معتبر نیست.`);
  const status = value.status;
  if (!['pending', 'needs_review', 'imported', 'ignored'].includes(String(status))) throw new Error(`وضعیت اعلان بانکی شماره ${index + 1} معتبر نیست.`);
  if (value.source !== 'blu' || value.sourcePackage !== 'com.samanpr.blu') throw new Error(`منبع اعلان بانکی شماره ${index + 1} معتبر نیست.`);
  const nullableMoney = (raw: unknown, label: string, minimum: number): number | null => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < minimum) throw new Error(`مقدار «${label}» در اعلان بانکی معتبر نیست.`);
    return raw;
  };
  const receivedAt = requiredString(value.receivedAt, 'زمان دریافت اعلان');
  if (Number.isNaN(Date.parse(receivedAt))) throw new Error('زمان دریافت اعلان بانکی معتبر نیست.');
  const nullableText = (raw: unknown, label: string): string | null => {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw !== 'string') throw new Error(`فیلد «${label}» در اعلان بانکی معتبر نیست.`);
    return raw;
  };
  return {
    id: requiredString(value.id, 'شناسه اعلان بانکی'),
    source: 'blu',
    sourcePackage: 'com.samanpr.blu',
    direction,
    amount: nullableMoney(value.amount, 'مبلغ اعلان', 1),
    balance: nullableMoney(value.balance, 'موجودی اعلان', 0),
    jalaliDate: nullableText(value.jalaliDate, 'تاریخ شمسی اعلان'),
    time: nullableText(value.time, 'ساعت اعلان'),
    date: validDate(value.date, 'اعلان بانکی'),
    receivedAt,
    description: requiredString(value.description, 'شرح اعلان بانکی'),
    status: status as BluBankEvent['status'],
    ...(typeof value.transactionId === 'string' ? { transactionId: value.transactionId } : {}),
  };
}

function parseBankStatementRow(value: unknown, index: number): BluStatementRow {
  if (!isRecord(value)) throw new Error(`ردیف گزارش بانکی شماره ${index + 1} معتبر نیست.`);
  const direction = value.direction;
  if (direction !== 'credit' && direction !== 'debit') throw new Error(`جهت ردیف گزارش بانکی شماره ${index + 1} معتبر نیست.`);
  const status = value.status;
  if (!['matched', 'imported', 'needs_review', 'out_of_range', 'ignored'].includes(String(status))) {
    throw new Error(`وضعیت ردیف گزارش بانکی شماره ${index + 1} معتبر نیست.`);
  }
  const nullableText = (raw: unknown, label: string): string | null => {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw !== 'string') throw new Error(`فیلد «${label}» در ردیف گزارش بانکی معتبر نیست.`);
    return raw;
  };
  const nullableMoney = (raw: unknown, label: string, minimum: number): number | null => {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < minimum) {
      throw new Error(`مقدار «${label}» در ردیف گزارش بانکی معتبر نیست.`);
    }
    return raw;
  };
  const importedAt = requiredString(value.importedAt, 'زمان ورود ردیف گزارش بانکی');
  if (Number.isNaN(Date.parse(importedAt))) throw new Error('زمان ورود ردیف گزارش بانکی معتبر نیست.');
  if (typeof value.reviewRequired !== 'boolean') throw new Error('وضعیت بررسی ردیف گزارش بانکی معتبر نیست.');
  if (typeof value.description !== 'string') throw new Error('شرح ردیف گزارش بانکی معتبر نیست.');
  if (typeof value.time !== 'string' || !/^\d{2}:\d{2}:\d{2}$/.test(value.time)) {
    throw new Error('ساعت ردیف گزارش بانکی معتبر نیست.');
  }
  if (typeof value.jalaliDate !== 'string' || !/^\d{4}\/\d{2}\/\d{2}$/.test(value.jalaliDate)) {
    throw new Error('تاریخ شمسی ردیف گزارش بانکی معتبر نیست.');
  }
  const suggestedKind = value.suggestedKind;
  if (suggestedKind !== undefined && !['expense', 'income', 'deposit', 'transfer'].includes(String(suggestedKind))) {
    throw new Error('نوع پیشنهادی ردیف گزارش بانکی معتبر نیست.');
  }
  const optionalString = (name: string): string | undefined => {
    const field = value[name];
    if (field === undefined || field === null || field === '') return undefined;
    if (typeof field !== 'string') throw new Error(`فیلد «${name}» در ردیف گزارش بانکی معتبر نیست.`);
    return field;
  };
  const possibleTransactionIds = value.possibleTransactionIds;
  if (possibleTransactionIds !== undefined &&
      (!Array.isArray(possibleTransactionIds) ||
       possibleTransactionIds.some(item => typeof item !== 'string' || item.trim().length === 0))) {
    throw new Error('فهرست ثبت‌های احتمالی تکراری در ردیف گزارش بانکی معتبر نیست.');
  }
  return {
    id: requiredString(value.id, 'شناسه ردیف گزارش بانکی'),
    documentNumber: nullableText(value.documentNumber, 'شماره سند'),
    transactionType: nullableText(value.transactionType, 'نوع تراکنش'),
    description: value.description,
    direction,
    amount: (() => {
      const amount = finiteNumber(value.amount, 'مبلغ ردیف گزارش بانکی', 1);
      if (!Number.isSafeInteger(amount)) throw new Error('مبلغ ردیف گزارش بانکی باید عدد صحیح امن باشد.');
      return amount;
    })(),
    balance: nullableMoney(value.balance, 'مانده ردیف گزارش بانکی', 0),
    jalaliDate: value.jalaliDate,
    time: value.time,
    date: validDate(value.date, 'ردیف گزارش بانکی'),
    importedAt,
    status: status as BluStatementRow['status'],
    reviewRequired: value.reviewRequired,
    ...(optionalString('transactionId') ? { transactionId: optionalString('transactionId') } : {}),
    ...(optionalString('matchedNotificationId') ? { matchedNotificationId: optionalString('matchedNotificationId') } : {}),
    ...(suggestedKind ? { suggestedKind: suggestedKind as BluStatementRow['suggestedKind'] } : {}),
    ...(optionalString('suggestedCategoryId') ? { suggestedCategoryId: optionalString('suggestedCategoryId') } : {}),
    ...(possibleTransactionIds ? { possibleTransactionIds: possibleTransactionIds as string[] } : {}),
  };
}

function parseSettings(value: unknown): Partial<AppSettings> {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) throw new Error('بخش تنظیمات فایل پشتیبان معتبر نیست.');
  const result: Partial<AppSettings> = {};
  if (value.messagesEnabled !== undefined) {
    if (typeof value.messagesEnabled !== 'boolean') throw new Error('تنظیم پیام‌ها در پشتیبان معتبر نیست.');
    result.messagesEnabled = value.messagesEnabled;
  }
  if (value.accountingMethod !== undefined) {
    if (value.accountingMethod !== 'FIFO' && value.accountingMethod !== 'AVERAGE') {
      throw new Error('روش محاسبه بهای تمام‌شده در پشتیبان معتبر نیست.');
    }
    result.accountingMethod = value.accountingMethod;
  }
  if (value.paletteId !== undefined) {
    result.paletteId = requiredString(value.paletteId, 'پالت رنگ');
  }
  if (value.darkMode !== undefined) {
    if (typeof value.darkMode !== 'boolean') throw new Error('حالت نمایش در پشتیبان معتبر نیست.');
    result.darkMode = value.darkMode;
  }
  if (value.currency !== undefined) {
    if (value.currency !== 'IRR') throw new Error('واحد پول فایل پشتیبان پشتیبانی نمی‌شود.');
    result.currency = 'IRR';
  }
  return result;
}

/**
 * Validates and sanitizes a backup completely before the caller mutates IndexedDB.
 * Legacy account fields are discarded, but all financial rows are preserved.
 */
export function parseBackup(value: unknown): ParsedBackup {
  if (!isRecord(value) || !['samsont-finance-backup', 'riz-finance-backup'].includes(String(value.format))) {
    throw new Error('فرمت فایل پشتیبان سامسونت معتبر نیست.');
  }

  // Backups before schema v3 stored monetary values in Toman. Older Riz backups
  // without a version are treated as legacy Toman backups for compatibility.
  const schemaVersion = value.schemaVersion === undefined ? 1 : value.schemaVersion;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isSafeInteger(schemaVersion) ||
    schemaVersion < 1 ||
    schemaVersion > 5
  ) {
    throw new Error('نسخه ساختار فایل پشتیبان پشتیبانی نمی‌شود.');
  }
  const isLegacyToman = schemaVersion <= 2;
  if (!isLegacyToman && value.currency !== 'IRR') {
    throw new Error('واحد پول فایل پشتیبان جدید باید ریال باشد.');
  }

  const parsedTransactions = assertArray(value.transactions, 'تراکنش‌ها')
    .map(parseTransaction);
  const transactions = isLegacyToman
    ? parsedTransactions.map(row => ({ ...row, amount: tomanToRial(row.amount) }))
    : parsedTransactions;

  const categories = assertArray(value.categories, 'دسته‌بندی‌ها')
    .map(parseCategory);

  const parsedAssets = assertArray(value.assets, 'دارایی‌ها')
    .map(parseAsset);
  const assets = isLegacyToman
    ? parsedAssets.map(row => ({
        ...row,
        ...(row.currentPrice === undefined ? {} : { currentPrice: tomanToRial(row.currentPrice) }),
      }))
    : parsedAssets;

  const parsedTrades = assertArray(value.trades, 'معاملات')
    .map(parseTrade);
  const trades = isLegacyToman
    ? parsedTrades.map(row => ({
        ...row,
        unitPrice: tomanToRial(row.unitPrice),
        fee: tomanToRial(row.fee),
        tax: tomanToRial(row.tax),
      }))
    : parsedTrades;

  const bankEvents = value.bankEvents === undefined && schemaVersion <= 3
    ? []
    : assertArray(value.bankEvents, 'اعلان‌های بانکی').map(parseBankEvent);

  const bankStatementRows = value.bankStatementRows === undefined && schemaVersion <= 4
    ? []
    : assertArray(value.bankStatementRows, 'ردیف‌های گزارش بانکی').map(parseBankStatementRow);

  assertUniqueIds(transactions, 'تراکنش‌ها');
  assertUniqueIds(categories, 'دسته‌بندی‌ها');
  assertUniqueIds(assets, 'دارایی‌ها');
  assertUniqueIds(trades, 'معاملات');
  assertUniqueIds(bankEvents, 'اعلان‌های بانکی');
  assertUniqueIds(bankStatementRows, 'ردیف‌های گزارش بانکی');

  return {
    transactions,
    categories,
    assets,
    trades,
    bankEvents,
    bankStatementRows,
    settings: parseSettings(value.settings),
  };
}
