import type { Transaction } from './types';
export interface LedgerSummary { income:number; expense:number; deposits:number; net:number; }

export function sortTransactionsNewestFirst(items: Transaction[]): Transaction[] {
 return [...items].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
}
export function summarizeTransactions(items:Transaction[],from:string,to:string):LedgerSummary {
 const rows=items.filter(x=>x.date>=from&&x.date<=to);
 const sum=(kind:Transaction['kind'])=>rows.filter(x=>x.kind===kind).reduce((a,x)=>a+x.amount,0);
 const income=sum('income'), expense=sum('expense'), deposits=sum('deposit');
 return {income,expense,deposits,net:income+deposits-expense};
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
export interface IncomeSourceStat { source:string; total:number; count:number; average:number; share:number; }
export function incomeSourceStats(items:Transaction[],from:string,to:string):IncomeSourceStat[] {
 const map=new Map<string,{total:number;count:number}>();
 for(const t of items) if(t.kind==='income'&&t.date>=from&&t.date<=to) {
  const source=t.source?.trim()||'بدون منبع';
  const current=map.get(source)||{total:0,count:0};
  current.total+=t.amount;current.count+=1;map.set(source,current);
 }
 const totalIncome=[...map.values()].reduce((sum,row)=>sum+row.total,0);
 return [...map.entries()]
  .map(([source,row])=>({source,total:row.total,count:row.count,average:Math.round(row.total/row.count),share:totalIncome?row.total/totalIncome*100:0}))
  .sort((a,b)=>b.total-a.total);
}
