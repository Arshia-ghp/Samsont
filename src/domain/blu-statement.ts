import { strFromU8, unzipSync } from 'fflate';
import { toIsoFromJalali } from '../lib/date';
import type { BluBankEvent, BluStatementRow, Transaction, TransactionKind } from './types';

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 400;
const MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;

export interface BluStatementSummary {
  openingBalance: number;
  totalCredit: number;
  totalDebit: number;
  closingBalance: number;
  rowCount: number;
  reportPeriod: string | null;
}

export interface ParsedBluStatement {
  rows: BluStatementRow[];
  summary: BluStatementSummary;
  totalRows: number;
  duplicateRows: number;
}

export interface BluStatementMatch {
  rowId: string;
  eventId: string;
}

export interface BluStatementMatchResult {
  matches: BluStatementMatch[];
  ambiguousRowIds: string[];
}

function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

function normalizeText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi, (entity, token: string) => {
    const key = token.toLowerCase();
    if (key === 'amp') return '&';
    if (key === 'lt') return '<';
    if (key === 'gt') return '>';
    if (key === 'quot') return '"';
    if (key === 'apos') return "'";
    const point = key.startsWith('#x')
      ? Number.parseInt(key.slice(2), 16)
      : Number.parseInt(key.slice(1), 10);
    if (!Number.isInteger(point) || point < 0 || point > 0x10ffff) return entity;
    try {
      return String.fromCodePoint(point);
    } catch {
      return entity;
    }
  });
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp("\\b" + name + "=\"([^\"]*)\"", 'i').exec(tag);
  return match ? decodeXml(match[1]) : null;
}

function verifyZipEnvelope(bytes: Uint8Array): void {
  if (bytes.length < 22) throw new Error('فایل انتخاب‌شده ساختار معتبر XLSX ندارد.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimum = Math.max(0, bytes.length - 65557);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= minimum; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('ساختار ZIP فایل اکسل قابل شناسایی نیست.');

  const diskNumber = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const commentLength = view.getUint16(eocd + 20, true);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount ||
      entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('فایل اکسل چندبخشی یا ZIP64 پشتیبانی نمی‌شود.');
  }
  if (entryCount > MAX_ARCHIVE_ENTRIES ||
      eocd + 22 + commentLength > bytes.length ||
      centralOffset + centralSize > eocd) {
    throw new Error('ساختار فایل اکسل غیرعادی است یا از محدودیت ایمنی عبور می‌کند.');
  }

  let cursor = centralOffset;
  let uncompressedTotal = 0;
  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > centralOffset + centralSize ||
        view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('فهرست داخلی فایل اکسل ناقص یا خراب است.');
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const entryCommentLength = view.getUint16(cursor + 32, true);
    const entryLength = 46 + nameLength + extraLength + entryCommentLength;

    if (cursor + entryLength > centralOffset + centralSize ||
        (flags & 1) !== 0 || (flags & 0x40) !== 0 ||
        (method !== 0 && method !== 8) ||
        compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error('فایل اکسل رمزگذاری‌شده، ناقص یا با روش فشرده‌سازی پشتیبانی‌نشده است.');
    }
    uncompressedTotal += uncompressedSize;
    if (uncompressedSize > MAX_UNCOMPRESSED_BYTES ||
        uncompressedTotal > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('حجم بازشدهٔ فایل اکسل از حد ایمن بیشتر است.');
    }
    cursor += entryLength;
  }
  if (cursor !== centralOffset + centralSize) {
    throw new Error('فهرست فایل‌های داخلی اکسل با اندازهٔ اعلام‌شده سازگار نیست.');
  }
}

function normalizeZipPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (parts.length) parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join('/');
}

function readSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const values: string[] = [];
  for (const item of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const textParts = [...item[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
      .map(match => decodeXml(match[1]));
    values.push(textParts.join(''));
  }
  return values;
}

function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/i.exec(reference)?.[1]?.toUpperCase();
  if (!letters) return -1;
  let value = 0;
  for (const letter of letters) value = value * 26 + letter.charCodeAt(0) - 64;
  return value - 1;
}

function parseSheetRows(xml: string, sharedStrings: string[]): Map<number, string>[] {
  const rows: Map<number, string>[] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<number, string>();
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attribute(cellMatch[1], 'r');
      if (!ref) continue;
      const column = columnIndex(ref);
      if (column < 0) continue;
      const type = attribute(cellMatch[1], 't');
      const inner = cellMatch[2] || '';
      let value = '';
      if (type === 'inlineStr') {
        value = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
          .map(match => decodeXml(match[1])).join('');
      } else {
        const valueMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        if (valueMatch) {
          const raw = decodeXml(valueMatch[1]);
          if (type === 's') {
            const sharedIndex = Number(raw);
            value = Number.isInteger(sharedIndex) ? sharedStrings[sharedIndex] ?? '' : '';
          } else {
            value = raw;
          }
        }
      }
      cells.set(column, value);
    }
    if (cells.size) rows.push(cells);
  }
  return rows;
}

function getWorksheetPath(files: Record<string, Uint8Array>): string {
  const workbookBytes = files['xl/workbook.xml'];
  const relationsBytes = files['xl/_rels/workbook.xml.rels'];
  if (!workbookBytes || !relationsBytes) {
    throw new Error('ساختار استاندارد گزارش اکسل بلو پیدا نشد.');
  }
  const workbook = strFromU8(workbookBytes);
  const relationId = /<sheet\b[^>]*\br:id="([^"]+)"/i.exec(workbook)?.[1];
  if (!relationId) throw new Error('برگهٔ اصلی گزارش اکسل پیدا نشد.');

  const relations = strFromU8(relationsBytes);
  const relation = [...relations.matchAll(/<Relationship\b[^>]*\/?>/g)]
    .map(match => match[0])
    .find(tag => attribute(tag, 'Id') === relationId);
  const target = relation ? attribute(relation, 'Target') : null;
  if (!target) throw new Error('مسیر برگهٔ اصلی در فایل اکسل معتبر نیست.');
  return target.startsWith('/')
    ? normalizeZipPath(target)
    : normalizeZipPath('xl/' + target);
}

function rialValue(value: string | undefined, label: string): number {
  if (value === undefined || value.trim() === '') {
    throw new Error('مقدار «' + label + '» در خلاصهٔ گزارش بلو پیدا نشد.');
  }
  const normalized = normalizeDigits(value).trim();
  // XLSX numeric cells may be serialized as decimal or scientific notation (e.g. 11000.0 or 8.9251793E7).
  // Parse those as actual numbers; only strip separators from bank-formatted text such as "11,392,453 (ریال)".
  const isRawNumber = /^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(normalized);
  const amount = isRawNumber
    ? Number(normalized)
    : Number(normalized.replace(/[^\d]/g, ''));
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error('مقدار «' + label + '» در گزارش بلو معتبر نیست.');
  }
  return amount;
}

function summaryAmount(rows: Map<number, string>[], label: string): number {
  const expression = new RegExp(label + '\\s*[:：]\\s*([0-9۰-۹٠-٩][0-9۰-۹٠-٩,٬،\\s]*)');
  for (const row of rows) {
    for (const value of row.values()) {
      const match = expression.exec(value);
      if (match) return rialValue(match[1], label);
    }
  }
  return rialValue(undefined, label);
}

function parseDateTime(value: string): { date: string; jalaliDate: string; time: string } {
  const normalized = normalizeDigits(value.trim());
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(normalized);
  if (!match) throw new Error('تاریخ یا ساعت یکی از ردیف‌های گزارش معتبر نیست: ' + value);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  if (hour > 23 || minute > 59 || second > 59) {
    throw new Error('ساعت یکی از ردیف‌های گزارش معتبر نیست: ' + value);
  }
  const date = toIsoFromJalali(year, month, day);
  return {
    date,
    jalaliDate: String(year) + '/' + String(month).padStart(2, '0') + '/' + String(day).padStart(2, '0'),
    time: String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':' + String(second).padStart(2, '0'),
  };
}

async function fingerprint(parts: string[]): Promise<string> {
  const canonical = parts.map(value => normalizeText(value)).join('\u001f');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function requiredColumn(headers: Map<number, string>, name: string): number {
  const normalizedName = normalizeText(name).replace(/\s/g, '');
  for (const [index, value] of headers) {
    if (normalizeText(value).replace(/\s/g, '') === normalizedName) return index;
  }
  throw new Error('ستون «' + name + '» در گزارش بلو پیدا نشد.');
}

export async function parseBluStatementBytes(
  bytes: Uint8Array,
  fileName = 'گزارش بلو.xlsx',
): Promise<ParsedBluStatement> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error('حجم فایل باید بیشتر از صفر و حداکثر ۱۲ مگابایت باشد.');
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('فایل انتخاب‌شده XLSX نیست. فایل اصلی Excel بلو را انتخاب کن.');
  }
  verifyZipEnvelope(bytes);

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('بازکردن فایل اکسل ناموفق بود؛ ممکن است فایل ناقص یا آسیب‌دیده باشد.');
  }
  const worksheetPath = getWorksheetPath(files);
  const worksheetBytes = files[worksheetPath];
  if (!worksheetBytes) throw new Error('محتوای برگهٔ گزارش اکسل پیدا نشد.');

  const sharedStrings = readSharedStrings(
    files['xl/sharedStrings.xml'] ? strFromU8(files['xl/sharedStrings.xml']) : undefined,
  );
  const rows = parseSheetRows(strFromU8(worksheetBytes), sharedStrings);
  if (!rows.length) throw new Error('برگهٔ گزارش اکسل خالی است.');

  const openingBalance = summaryAmount(rows, 'مانده از قبل');
  const totalCredit = summaryAmount(rows, 'جمع کل واریز');
  const totalDebit = summaryAmount(rows, 'جمع کل برداشت');
  const closingBalance = summaryAmount(rows, 'مانده');

  const headerIndex = rows.findIndex(row => {
    const normalized = [...row.values()].map(value => normalizeText(value).replace(/\s/g, ''));
    return normalized.includes('مانده(ریال)') &&
      normalized.includes('برداشت(ریال)') &&
      normalized.includes('واریز(ریال)') &&
      normalized.includes('نوعتراکنش') &&
      normalized.includes('شرحسند') &&
      normalized.includes('شمارهسند') &&
      normalized.includes('تاریخ');
  });
  if (headerIndex < 0) throw new Error('ردیف عنوان ستون‌های گزارش بلو شناسایی نشد.');

  const header = rows[headerIndex];
  const columns = {
    balance: requiredColumn(header, 'مانده (ریال)'),
    debit: requiredColumn(header, 'برداشت (ریال)'),
    credit: requiredColumn(header, 'واریز (ریال)'),
    type: requiredColumn(header, 'نوع تراکنش'),
    description: requiredColumn(header, 'شرح سند'),
    documentNumber: requiredColumn(header, 'شماره سند'),
    date: requiredColumn(header, 'تاریخ'),
  };

  const rawRows: BluStatementRow[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const value = (column: number) => row.get(column) ?? '';
    const debit = rialValue(value(columns.debit) || '0', 'برداشت');
    const credit = rialValue(value(columns.credit) || '0', 'واریز');
    if (debit === 0 && credit === 0) continue;
    if (debit > 0 && credit > 0) {
      throw new Error('یک ردیف گزارش هم‌زمان مبلغ واریز و برداشت دارد؛ ورود برای جلوگیری از ثبت اشتباه متوقف شد.');
    }

    const dateTime = parseDateTime(value(columns.date));
    const direction = credit > 0 ? 'credit' : 'debit';
    const amount = credit > 0 ? credit : debit;
    const balanceText = value(columns.balance);
    const balance = balanceText.trim() ? rialValue(balanceText, 'مانده ردیف') : null;
    const transactionType = value(columns.type).trim() || null;
    const description = value(columns.description).trim();
    const documentNumber = value(columns.documentNumber).trim() || null;
    const id = await fingerprint([
      documentNumber ?? '',
      dateTime.date,
      dateTime.time,
      direction,
      String(amount),
      balance === null ? '' : String(balance),
      transactionType ?? '',
      description,
    ]);

    rawRows.push({
      id,
      documentNumber,
      transactionType,
      description,
      direction,
      amount,
      balance,
      jalaliDate: dateTime.jalaliDate,
      time: dateTime.time,
      date: dateTime.date,
      importedAt: '',
      status: 'needs_review',
      reviewRequired: true,
    });
  }

  if (!rawRows.length) throw new Error('هیچ ردیف تراکنش معتبری در گزارش پیدا نشد.');
  const sumCredit = rawRows.filter(row => row.direction === 'credit').reduce((sum, row) => sum + row.amount, 0);
  const sumDebit = rawRows.filter(row => row.direction === 'debit').reduce((sum, row) => sum + row.amount, 0);
  if (sumCredit !== totalCredit || sumDebit !== totalDebit) {
    throw new Error(
      'جمع ردیف‌های گزارش با خلاصهٔ بانک تطبیق ندارد. واریز ' + sumCredit + ' از ' + totalCredit +
      ' ریال و برداشت ' + sumDebit + ' از ' + totalDebit + ' ریال است. ورود متوقف شد.',
    );
  }
  if (openingBalance + sumCredit - sumDebit !== closingBalance) {
    throw new Error('معادلهٔ ماندهٔ ابتدای دوره، واریزها، برداشت‌ها و ماندهٔ پایان دوره با هم سازگار نیست؛ ورود متوقف شد.');
  }

  const uniqueRows: BluStatementRow[] = [];
  const seen = new Set<string>();
  for (const row of rawRows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    uniqueRows.push(row);
  }

  const allText = rows.slice(0, headerIndex).flatMap(row => [...row.values()]).join(' ');
  const periodMatch = /صورتحساب\s+از\s+تاریخ\s+(.+?)\s+تا\s+تاریخ\s+(.+?)(?:\s|$)/.exec(allText);
  const reportPeriod = periodMatch ? periodMatch[1] + ' تا ' + periodMatch[2] : null;

  if (fileName && fileName.length > 180) {
    throw new Error('نام فایل انتخاب‌شده غیرعادی است.');
  }

  return {
    rows: uniqueRows,
    summary: {
      openingBalance,
      totalCredit,
      totalDebit,
      closingBalance,
      rowCount: rawRows.length,
      reportPeriod,
    },
    totalRows: rawRows.length,
    duplicateRows: rawRows.length - uniqueRows.length,
  };
}

export function classifyBluStatementRow(row: BluStatementRow): {
  kind?: TransactionKind;
  categoryId?: string;
  reviewRequired: boolean;
} {
  const type = normalizeText(row.transactionType ?? '');

  const expenses: Record<string, string> = {
    'خرید اینترنتی': 'shopping',
    'خرید از فروشگاه': 'shopping',
    'شارژ سیم‌کارت': 'internet',
    'قبض': 'home',
    'اینترنت': 'internet',
    'کارمزد': 'other',
  };
  if (row.direction === 'debit' && expenses[type]) {
    return { kind: 'expense', categoryId: expenses[type], reviewRequired: false };
  }

  if (row.direction === 'debit' &&
      ['انتقال به کارت', 'انتقال به سپرده', 'انتقال پل', 'برداشت نقدی'].includes(type)) {
    return { kind: 'transfer', reviewRequired: false };
  }

  if (row.direction === 'credit' &&
      ['دریافت از کارت', 'دریافت از سپرده'].includes(type)) {
    // Incoming card/deposit movements are not automatically treated as income.
    return { kind: 'deposit', reviewRequired: false };
  }

  if (row.direction === 'credit' &&
      ['دریافت پایا', 'دریافت پل', 'هدیه دعوت از دوستان'].includes(type)) {
    return { kind: 'deposit', reviewRequired: true };
  }

  return { reviewRequired: true };
}


export function findBluStatementManualCandidates(
  rows: BluStatementRow[],
  transactions: Transaction[],
): Map<string, string[]> {
  const candidates = new Map<string, string[]>();
  for (const row of rows) {
    // A user may previously have entered the same bank movement under a different
    // accounting label (e.g. a transfer as an expense). Treat all direction-compatible
    // kinds as candidates; the user explicitly confirms whether these are duplicates.
    const compatibleKinds: TransactionKind[] = row.direction === 'credit'
      ? ['income', 'deposit', 'transfer']
      : ['expense', 'transfer'];
    const matches = transactions
      .filter(transaction =>
        transaction.date === row.date &&
        transaction.amount === row.amount &&
        compatibleKinds.includes(transaction.kind),
      )
      .map(transaction => transaction.id);
    if (matches.length) candidates.set(row.id, matches);
  }
  return candidates;
}

export function matchBluStatementNotifications(
  rows: BluStatementRow[],
  events: BluBankEvent[],
): BluStatementMatchResult {
  const rowGroups = new Map<string, BluStatementRow[]>();
  const eventGroups = new Map<string, BluBankEvent[]>();
  const keyOf = (date: string, direction: string, amount: number, time: string) =>
    date + '|' + direction + '|' + amount + '|' + time.slice(0, 5);

  for (const row of rows) {
    const key = keyOf(row.date, row.direction, row.amount, row.time);
    rowGroups.set(key, [...(rowGroups.get(key) ?? []), row]);
  }
  for (const event of events) {
    if (event.amount === null || !event.time) continue;
    const key = keyOf(event.date, event.direction, event.amount, event.time);
    eventGroups.set(key, [...(eventGroups.get(key) ?? []), event]);
  }

  const matches: BluStatementMatch[] = [];
  const ambiguousRowIds: string[] = [];
  for (const [key, groupedRows] of rowGroups) {
    const groupedEvents = eventGroups.get(key) ?? [];
    if (!groupedEvents.length) continue;
    if (groupedRows.length === 1 && groupedEvents.length === 1) {
      matches.push({ rowId: groupedRows[0].id, eventId: groupedEvents[0].id });
    } else {
      ambiguousRowIds.push(...groupedRows.map(row => row.id));
    }
  }
  return { matches, ambiguousRowIds };
}
