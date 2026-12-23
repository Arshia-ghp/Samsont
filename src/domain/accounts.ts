import type { Account, InvestmentTrade, Transaction } from './types';

/**
 * Calculates the cash balance of one account.
 * Transfers are movements between accounts, not income or expenses.
 * Investment purchases reduce cash; sales increase cash after fees and taxes.
 */
export function calculateAccountBalance(
  account: Account,
  transactions: Transaction[],
  trades: InvestmentTrade[]
): number {
  const transactionBalance = transactions.reduce((balance, transaction) => {
    if (transaction.kind === 'transfer') {
      if (transaction.accountId === account.id) return balance - transaction.amount;
      if (transaction.destinationAccountId === account.id) return balance + transaction.amount;
      return balance;
    }

    if (transaction.accountId !== account.id) return balance;
    if (transaction.kind === 'income' || transaction.kind === 'deposit') return balance + transaction.amount;
    if (transaction.kind === 'expense') return balance - transaction.amount;
    return balance;
  }, account.openingBalance);

  const investmentCashFlow = trades
    .filter(trade => trade.accountId === account.id)
    .reduce((balance, trade) => {
      const gross = trade.quantity * trade.unitPrice;
      return balance + (trade.side === 'buy'
        ? -(gross + trade.fee + trade.tax)
        : gross - trade.fee - trade.tax);
    }, 0);

  return transactionBalance + investmentCashFlow;
}

export function calculateTotalBalance(
  accounts: Account[],
  transactions: Transaction[],
  trades: InvestmentTrade[]
): number {
  return accounts.reduce(
    (total, account) => total + calculateAccountBalance(account, transactions, trades),
    0
  );
}
