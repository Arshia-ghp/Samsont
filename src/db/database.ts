import Dexie, { type Table } from 'dexie';
import type { Transaction, Category, Account, InvestmentAsset, InvestmentTrade, AppSettings } from '../domain/types';
import { DEFAULT_CATEGORIES, DEFAULT_ACCOUNTS, DEFAULT_SETTINGS } from '../domain/defaults';
class SamsontDatabase extends Dexie {
 transactions!:Table<Transaction,string>; categories!:Table<Category,string>; accounts!:Table<Account,string>;
 assets!:Table<InvestmentAsset,string>; trades!:Table<InvestmentTrade,string>; settings!:Table<{id:string;value:AppSettings},string>;
 constructor(){super('samsont-finance');this.version(1).stores({transactions:'id,date,kind,categoryId,source,accountId',categories:'id,name,active',accounts:'id,name',assets:'id,name,kind',trades:'id,assetId,date,side',settings:'id'});}
}
export const db=new SamsontDatabase();
export async function initializeDatabase(){
 if((await db.categories.count())===0) await db.categories.bulkAdd(DEFAULT_CATEGORIES);
 if((await db.accounts.count())===0) await db.accounts.bulkAdd(DEFAULT_ACCOUNTS);
 if(!(await db.settings.get('main'))) await db.settings.put({id:'main',value:DEFAULT_SETTINGS});
}
