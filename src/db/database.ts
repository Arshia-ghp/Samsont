import Dexie, { type Table } from 'dexie';
import type { Transaction, Category, InvestmentAsset, InvestmentTrade, AppSettings } from '../domain/types';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../domain/defaults';
class SamsontDatabase extends Dexie {
 transactions!:Table<Transaction,string>; categories!:Table<Category,string>;
 assets!:Table<InvestmentAsset,string>; trades!:Table<InvestmentTrade,string>; settings!:Table<{id:string;value:AppSettings},string>;
 constructor(){super('samsont-finance');this.version(1).stores({transactions:'id,date,kind,categoryId,source,accountId',categories:'id,name,active',accounts:'id,name',assets:'id,name,kind',trades:'id,assetId,date,side',settings:'id'});this.version(2).stores({transactions:'id,date,kind,categoryId,source',categories:'id,name,active',assets:'id,name,kind',trades:'id,assetId,date,side',settings:'id'}).upgrade(tx=>Promise.all([tx.table('transactions').toCollection().modify((row:any)=>{delete row.accountId;delete row.destinationAccountId;}),tx.table('trades').toCollection().modify((row:any)=>{delete row.accountId;})]));}
}
export const db=new SamsontDatabase();
export async function initializeDatabase(){
 if((await db.categories.count())===0) await db.categories.bulkAdd(DEFAULT_CATEGORIES);
 if(!(await db.settings.get('main'))) await db.settings.put({id:'main',value:DEFAULT_SETTINGS});
}
