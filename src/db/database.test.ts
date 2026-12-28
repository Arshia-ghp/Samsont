import { describe, expect, it } from 'vitest';
import { db } from './database';

describe('Samsont database schema', () => {
  it('indexes receivedAt for chronological Blu notification inbox reads', () => {
    const eventTable = db.table('bankEvents');
    expect(eventTable.schema.indexes.some(index => index.name === 'receivedAt')).toBe(true);
  });

  it('keeps the existing local statement indexes when adding receivedAt', () => {
    const statementTable = db.table('bankStatementRows');
    const indexNames = statementTable.schema.indexes.map(index => index.name);
    expect(indexNames).toContain('date');
    expect(indexNames).toContain('transactionId');
    expect(indexNames).toContain('matchedNotificationId');
  });
});
