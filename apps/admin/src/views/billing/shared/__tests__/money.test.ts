import { describe, expect, it } from 'vitest';

import { formatCents, parseCents } from '../money';

describe('billing money', () => {
  it.each([
    ['10', 1000],
    ['0.01', 1],
    ['9.9', 990],
  ])('converts %s yuan to integer cents', (value, expected) => {
    expect(parseCents(value)).toBe(expected);
  });

  it.each(['0', '-1', '1.001', '1.', '.5', '90071992547410.00'])(
    'rejects invalid yuan value %s',
    (value) => {
      expect(parseCents(value)).toBeUndefined();
    },
  );

  it('formats cents to two decimal places', () => {
    expect(formatCents(1234)).toBe('12.34');
  });

  it('accepts zero only for unlimited quota fields', () => {
    expect(parseCents('0')).toBeUndefined();
    expect(parseCents('0', true)).toBe(0);
  });
});
