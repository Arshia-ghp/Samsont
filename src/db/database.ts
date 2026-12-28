import Dexie, { type Table } from 'dexie';
import type { Transaction, Category, InvestmentAsset, InvestmentTrade, AppSettings, BluBankEvent, BluStatementRow } from '../domain/types';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../domain/defaults';
import { tomanToRial } from '../lib/amount';

class SamsontDatabase extends Dexie {
  transactions!: Table<Transaction, string>;
  categories!: Table<Category, string>;
  assets!: Table<InvestmentAsset, string>;
  trades!: Table<InvestmentTrade, string>;
  settings!: Table<{ id: string; value: AppSettings }, string>;
  bankEvents!: Table<BluBankEvent, string>;
  bankStatementRows!: Table<BluStatementRow, string>;

  constructor() {
    super('samsont-finance');

    this.version(1).stores({
      transactions: 'id,date,kind,categoryId,source,accountId',
      categories: 'id,name,active',
      accounts: 'id,name',
      assets: 'id,name,kind',
      trades: 'id,assetId,date,side',
      settings: 'id',
    });

    this.version(2)
      .stores({
        transactions: 'id,date,kind,categoryId,source',
        categories: 'id,name,active',
        assets: 'id,name,kind',
        trades: 'id,assetId,date,side',
        settings: 'id',
      })
      .upgrade(tx =>
        Promise.all([
          tx.table('transactions').toCollection().modify((row: any) => {
            delete row.accountId;
            delete row.destinationAccountId;
          }),
          tx.table('trades').toCollection().modify((row: any) => {
            delete row.accountId;
          }),
        ]),
      );

    // Version 2 stored every monetary value as Toman even though settings used IRR.
    // Upgrade each persisted monetary field exactly once when moving the database to version 3.
    this.version(3)
      .stores({
        transactions: 'id,date,kind,categoryId,source',
        categories: 'id,name,active',
        assets: 'id,name,kind',
        trades: 'id,assetId,date,side',
        settings: 'id',
      })
      .upgrade(tx =>
        Promise.all([
          tx.table('transactions').toCollection().modify((row: Transaction) => {
            row.amount = tomanToRial(row.amount);
          }),
          tx.table('assets').toCollection().modify((row: InvestmentAsset) => {
            if (row.currentPrice !== undefined) {
              row.currentPrice = tomanToRial(row.currentPrice);
            }
          }),
          tx.table('trades').toCollection().modify((row: InvestmentTrade) => {
            row.unitPrice = tomanToRial(row.unitPrice);
            row.fee = tomanToRial(row.fee);
            row.tax = tomanToRial(row.tax);
          }),
          tx.table('settings').toCollection().modify((row: { id: string; value: AppSettings }) => {
            row.value = { ...row.value, currency: 'IRR' };
          }),
        ]),
      );

    // Version 4 adds the local inbox for notifications captured from Blu on Android.
    // Existing ledger records and settings are deliberately left untouched.
    this.version(4).stores({
      transactions: 'id,date,kind,categoryId,source',
      categories: 'id,name,active',
      assets: 'id,name,kind',
      trades: 'id,assetId,date,side',
      settings: 'id',
      bankEvents: 'id,date,direction,status,amount,balance,sourcePackage',
    });

    // Version 5 stores audited rows from local Blu Excel statements separately from live notices.
    this.version(5).stores({
      transactions: 'id,date,kind,categoryId,source',
      categories: 'id,name,active',
      assets: 'id,name,kind',
      trades: 'id,assetId,date,side',
      settings: 'id',
      bankEvents: 'id,date,direction,status,amount,balance,sourcePackage',
      bankStatementRows: 'id,date,direction,amount,documentNumber,status,transactionId,matchedNotificationId',
    });

    // Version 6 adds the missing receivedAt index required to sort the existing Blu inbox.
    // Dexie builds this index for every existing bankEvents row during the version upgrade;
    // no financial record or notification event is deleted or rewritten.
    this.version(6).stores({
      transactions: 'id,date,kind,categoryId,source',
      categories: 'id,name,active',
      assets: 'id,name,kind',
      trades: 'id,assetId,date,side',
      settings: 'id',
      bankEvents: 'id,date,direction,status,amount,balance,sourcePackage,receivedAt',
      bankStatementRows: 'id,date,direction,amount,documentNumber,status,transactionId,matchedNotificationId',
    });
  }
}

export const db = new SamsontDatabase();

export async function initializeDatabase() {
  if ((await db.categories.count()) === 0) {
    await db.categories.bulkAdd(DEFAULT_CATEGORIES);
  }
  if (!(await db.settings.get('main'))) {
    await db.settings.put({ id: 'main', value: DEFAULT_SETTINGS });
  }
}
