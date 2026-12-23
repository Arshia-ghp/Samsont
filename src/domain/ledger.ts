import type { Transaction } from './types';
export interface LedgerSummary { income:number; expense:number; deposits:number; transfers:number; net:number; }
export function summarizeTransactions(items:Transaction[],from:string,to:string):LedgerSummary {
 const rows=items.filter(x=>x.date>=from&&x.date<=to);
 const sum=(kind:Transaction['kind'])=>rows.filter(x=>x.kind===kind).reduce((a,x)=>a+x.amount,0);
 const income=sum('income'), expense=sum('expense'), deposits=sum('deposit'), transfers=sum('transfer');
 return {income,expense,deposits,transfers,net:income+deposits-expense};
}
export function categoryTotals(items:Transaction[],from:string,to:string) {
 const map=new Map<string,number>();
 for(const t of items) if(t.kind==='expense'&&t.date>=from&&t.date<=to&&t.categoryId) map.set(t.categoryId,(map.get(t.categoryId)||0)+t.amount);
 return [...map.entries()].map(([categoryId,amount])=>({categoryId,amount})).sort((a,b)=>b.amount-a.amount);
}
export function sourceTotals(items:Transaction[],from:string,to:string) {
 const map=new Map<string,number>();
 for(const t of items) if(t.kind==='income'&&t.date>=from&&t.date<=to) { const k=t.source?.trim()||'بدون منبع'; map.set(k,(map.get(k)||0)+t.amount); }
 return [...map.entries()].map(([source,amount])=>({source,amount})).sort((a,b)=>b.amount-a.amount);
}
