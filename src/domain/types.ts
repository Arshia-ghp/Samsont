export type TransactionKind = 'expense' | 'income' | 'deposit' | 'transfer';
export interface Transaction {
  id: string; kind: TransactionKind; amount: number; date: string; createdAt: string;
  categoryId?: string; source?: string; counterparty?: string; accountId?: string; destinationAccountId?: string;
  note?: string; investmentId?: string;
}
export interface Category { id: string; name: string; icon: string; color: string; active: boolean }
export interface Account { id: string; name: string; openingBalance: number; color: string }
export interface InvestmentTrade {
  id: string; assetId: string; date: string; createdAt: string; accountId?: string; side: 'buy'|'sell'; quantity: number;
  unitPrice: number; fee: number; tax: number; note?: string;
}
export interface InvestmentAsset { id: string; name: string; symbol?: string; kind: 'stock'|'gold'|'other'; unit: string; currentPrice?: number }
export interface AppSettings { messagesEnabled: boolean; accountingMethod: 'FIFO'|'AVERAGE'; minDate: string; currency: 'IRR'; paletteId: string; darkMode: boolean }
