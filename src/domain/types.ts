export type TransactionKind = 'expense' | 'income' | 'deposit' | 'transfer';
export interface Transaction {
  id: string; kind: TransactionKind; amount: number; date: string; createdAt: string;
  categoryId?: string; source?: string; counterparty?: string;
  note?: string; investmentId?: string;
}
export interface Category { id: string; name: string; icon: string; color: string; active: boolean }
export interface InvestmentTrade {
  id: string; assetId: string; date: string; createdAt: string; side: 'buy'|'sell'; quantity: number;
  unitPrice: number; fee: number; tax: number; note?: string;
}
export interface InvestmentAsset { id: string; name: string; symbol?: string; kind: 'stock'|'gold'|'other'; unit: string; currentPrice?: number }
export interface AppSettings { messagesEnabled: boolean; accountingMethod: 'FIFO'|'AVERAGE'; minDate: string; currency: 'IRR'; paletteId: string; darkMode: boolean }

export type BluBankEventDirection = 'credit' | 'debit' | 'unknown';
export type BluStatementRowStatus = 'matched' | 'imported' | 'needs_review' | 'out_of_range' | 'ignored';
export interface BluStatementRow {
  id: string;
  documentNumber: string | null;
  transactionType: string | null;
  description: string;
  direction: BluBankEventDirection;
  amount: number;
  balance: number | null;
  jalaliDate: string;
  time: string;
  date: string;
  importedAt: string;
  status: BluStatementRowStatus;
  reviewRequired: boolean;
  transactionId?: string;
  matchedNotificationId?: string;
  suggestedKind?: TransactionKind;
  suggestedCategoryId?: string;
  possibleTransactionIds?: string[];
}
export type BluBankEventStatus = 'pending' | 'needs_review' | 'imported' | 'ignored';
export interface BluBankEvent {
  id: string;
  source: 'blu';
  sourcePackage: string;
  direction: BluBankEventDirection;
  amount: number | null;
  balance: number | null;
  jalaliDate: string | null;
  time: string | null;
  date: string;
  receivedAt: string;
  description: string;
  status: BluBankEventStatus;
  transactionId?: string;
}
