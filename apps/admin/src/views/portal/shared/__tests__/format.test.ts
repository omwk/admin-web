import { describe, expect, it } from 'vitest';

import { formatPortalMoney, formatPortalRate, yuanToCents } from '../format';

describe('portal display formatting', () => {
  it('formats cents as yuan with two decimal places', () => {
    expect(formatPortalMoney(1234)).toBe('¥12.34');
    expect(formatPortalMoney(0)).toBe('¥0.00');
  });

  it('converts yuan input to integer cents and rejects invalid values', () => {
    expect(yuanToCents('12.34')).toBe(1234);
    expect(yuanToCents(0)).toBe(0);
    expect(yuanToCents(-1)).toBeUndefined();
    expect(yuanToCents('invalid')).toBeUndefined();
  });

  it('formats fractional success rates as percentages', () => {
    expect(formatPortalRate(0.975)).toBe('97.50%');
  });
});
