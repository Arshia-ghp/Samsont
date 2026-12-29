import { describe, expect, it } from 'vitest';
import { randomActionMessage, randomMessage } from './messages';

describe('gratitude messages', () => {
  it('keeps returning a non-empty existing gratitude message for general actions', () => {
    for (let index = 0; index < 40; index += 1) {
      expect(randomActionMessage().trim().length).toBeGreaterThan(0);
    }
  });

  it('retains the existing category-specific message pools', () => {
    expect(randomMessage('income').trim().length).toBeGreaterThan(0);
    expect(randomMessage('deposit').trim().length).toBeGreaterThan(0);
    expect(randomMessage('expense').trim().length).toBeGreaterThan(0);
  });
});
