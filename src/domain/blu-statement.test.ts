import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  classifyBluStatementRow,
  findBluStatementManualCandidates,
  matchBluStatementNotifications,
  parseBluStatementBytes,
} from './blu-statement';
import type { BluBankEvent, Transaction } from './types';

const headers = [
  'مانده (ریال)', 'برداشت (ریال)', 'واریز (ریال)', 'نوع تراکنش',
  'شرح سند', 'شماره سند', 'تاریخ', 'ردیف',
];

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function workbookBytes(closingBalance = 1100): Uint8Array {
  const strings = [
    'مانده از قبل: 1,000 (ریال)',
    'جمع کل واریز: 300 (ریال)',
    'جمع کل برداشت: 200 (ریال)',
    'مانده: ' + closingBalance.toLocaleString('en-US') + ' (ریال)',
    'صورتحساب از تاریخ 1405/02/19 00:00 تا تاریخ 1405/02/20 12:06',
    ...headers,
    'دریافت از کارت',
    'انتقال به کارت',
    'کارمزد',
    'واریز آزمایشی از کارت',
    'انتقال آزمایشی به کارت',
    'کارمزد انتقال',
    '7001',
    '7002',
    '1405/02/20 12:05:00',
    '1405/02/20 12:00:00',
  ];
  const sharedIndex = new Map(strings.map((value, index) => [value, index]));
  const shared = (ref: string, value: string) =>
    '<c r="' + ref + '" t="s"><v>' + sharedIndex.get(value) + '</v></c>';
  const numeric = (ref: string, value: number) => {
    const serialized = ref.startsWith('B') ? value.toExponential() : value.toFixed(1);
    return '<c r="' + ref + '" t="n"><v>' + serialized + '</v></c>';
  };
  const row = (number: number, cells: string[]) =>
    '<row r="' + number + '">' + cells.join('') + '</row>';

  const sheetRows = [
    row(2, [shared('B2', strings[0])]),
    row(4, [shared('B4', strings[1])]),
    row(6, [shared('B6', strings[2])]),
    row(7, [shared('B7', strings[3])]),
    row(8, [shared('F8', strings[4])]),
    row(11, [
      shared('B11', headers[0]), shared('C11', headers[1]), shared('D11', headers[2]),
      shared('G11', headers[3]), shared('K11', headers[4]), shared('P11', headers[5]),
      shared('R11', headers[6]), shared('S11', headers[7]),
    ]),
    row(12, [
      numeric('B12', 1300), numeric('C12', 0), numeric('D12', 300),
      shared('G12', strings[13]), shared('K12', strings[16]), shared('P12', strings[19]),
      shared('R12', strings[21]), numeric('S12', 1),
    ]),
    row(13, [
      numeric('B13', 1110), numeric('C13', 190), numeric('D13', 0),
      shared('G13', strings[14]), shared('K13', strings[17]), shared('P13', strings[20]),
      shared('R13', strings[22]), numeric('S13', 2),
    ]),
    row(14, [
      numeric('B14', 1100), numeric('C14', 10), numeric('D14', 0),
      shared('G14', strings[15]), shared('K14', strings[18]), shared('P14', strings[20]),
      shared('R14', strings[22]), numeric('S14', 3),
    ]),
  ];

  const sharedXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + strings.length + '" uniqueCount="' + strings.length + '">' +
    strings.map(value => '<si><t>' + escapeXml(value) + '</t></si>').join('') + '</sst>';
  const worksheetXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetData>' + sheetRows.join('') + '</sheetData></worksheet>';
  const workbookXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="transaction" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const relationsXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '</Relationships>';

  return zipSync({
    'xl/workbook.xml': strToU8(workbookXml),
    'xl/_rels/workbook.xml.rels': strToU8(relationsXml),
    'xl/sharedStrings.xml': strToU8(sharedXml),
    'xl/worksheets/sheet1.xml': strToU8(worksheetXml),
  });
}

describe('Blu Excel statement parser', () => {
  it('reads the statement summary, Jalali timestamps and distinct rows sharing a document number', async () => {
    const report = await parseBluStatementBytes(workbookBytes());
    expect(report.totalRows).toBe(3);
    expect(report.rows).toHaveLength(3);
    expect(report.duplicateRows).toBe(0);
    expect(report.summary).toMatchObject({
      openingBalance: 1000,
      totalCredit: 300,
      totalDebit: 200,
      closingBalance: 1100,
      rowCount: 3,
    });
    const sameDocument = report.rows.filter(row => row.documentNumber === '7002');
    expect(sameDocument).toHaveLength(2);
    expect(sameDocument[0].id).not.toBe(sameDocument[1].id);
    expect(sameDocument.map(row => row.transactionType).sort()).toEqual(['انتقال به کارت', 'کارمزد']);
    expect(report.rows.find(row => row.transactionType === 'انتقال به کارت')?.date).toBe('2026-05-10');
  });

  it('classifies known expenses and transfers without treating incoming card movements as income', async () => {
    const report = await parseBluStatementBytes(workbookBytes());
    const transfer = report.rows.find(row => row.transactionType === 'انتقال به کارت')!;
    const fee = report.rows.find(row => row.transactionType === 'کارمزد')!;
    const credit = report.rows.find(row => row.transactionType === 'دریافت از کارت')!;
    expect(classifyBluStatementRow(transfer)).toEqual({ kind: 'transfer', reviewRequired: false });
    expect(classifyBluStatementRow(fee)).toEqual({ kind: 'expense', categoryId: 'other', reviewRequired: false });
    expect(classifyBluStatementRow(credit)).toEqual({ kind: 'deposit', reviewRequired: false });
  });


  it('flags matching manual ledger entries as candidates rather than silently adding a duplicate', async () => {
    const report = await parseBluStatementBytes(workbookBytes());
    const transfer = report.rows.find(row => row.transactionType === 'انتقال به کارت')!;
    const existing: Transaction = {
      id: 'manual-transfer-1', kind: 'transfer', amount: transfer.amount,
      date: transfer.date, createdAt: '2026-05-10T13:00:00.000Z',
      note: 'انتقال دستی',
    };
    const candidates = findBluStatementManualCandidates([transfer], [existing]);
    expect(candidates.get(transfer.id)).toEqual([existing.id]);
  });

  it('matches a notification using date, direction, amount and minute without comparing balance', async () => {
    const report = await parseBluStatementBytes(workbookBytes());
    const transfer = report.rows.find(row => row.transactionType === 'انتقال به کارت')!;
    const event: BluBankEvent = {
      id: 'notice-1', source: 'blu', sourcePackage: 'com.samanpr.blu',
      direction: 'debit', amount: 190, balance: 1090, jalaliDate: '1405/02/20',
      time: '12:00', date: transfer.date, receivedAt: '2026-05-10T08:30:00.000Z',
      description: 'برداشت پول', status: 'pending',
    };
    expect(matchBluStatementNotifications([transfer], [event]).matches)
      .toEqual([{ rowId: transfer.id, eventId: event.id }]);
  });


  it('leaves non-unique notification matches ambiguous instead of guessing', async () => {
    const report = await parseBluStatementBytes(workbookBytes());
    const transfer = report.rows.find(row => row.transactionType === 'انتقال به کارت')!;
    const event: BluBankEvent = {
      id: 'notice-ambiguous', source: 'blu', sourcePackage: 'com.samanpr.blu',
      direction: 'debit', amount: 190, balance: 1090, jalaliDate: '1405/02/20',
      time: '12:00', date: transfer.date, receivedAt: '2026-05-10T08:30:00.000Z',
      description: 'برداشت پول', status: 'pending',
    };
    const secondEvent = { ...event, id: 'notice-ambiguous-2' };
    const result = matchBluStatementNotifications([transfer], [event, secondEvent]);
    expect(result.matches).toEqual([]);
    expect(result.ambiguousRowIds).toEqual([transfer.id]);
  });

  it('blocks import when the bank summary does not reconcile to the statement rows', async () => {
    await expect(parseBluStatementBytes(workbookBytes(1101)))
      .rejects.toThrow('معادلهٔ مانده');
  });

  it('rejects non-XLSX input', async () => {
    await expect(parseBluStatementBytes(new Uint8Array([1, 2, 3])))
      .rejects.toThrow('XLSX نیست');
  });
});
