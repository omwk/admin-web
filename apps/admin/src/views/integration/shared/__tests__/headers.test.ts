import { describe, expect, it } from 'vitest';

import { collectHeaders, headerRows, MAX_HEADER_ROWS } from '../headers';

describe('custom headers', () => {
  it('ignores blank rows, trims names and preserves values', () => {
    expect(
      collectHeaders([
        { name: ' ', value: '' },
        { name: ' Accept ', value: 'application/json' },
        { name: 'X-Empty', value: '' },
      ]),
    ).toEqual({
      error: '',
      headers: { Accept: 'application/json', 'X-Empty': '' },
    });
    expect(headerRows()).toEqual([]);
  });

  it('rejects duplicate names regardless of case', () => {
    expect(
      collectHeaders(headerRows({ Accept: 'first', accept: 'second' })).error,
    ).toContain('名称重复');
  });

  it('enforces the row limit and validates formats', () => {
    expect(
      collectHeaders(
        Array.from({ length: MAX_HEADER_ROWS + 1 }, () => ({
          name: '',
          value: '',
        })),
      ).error,
    ).toContain('20');
    expect(
      collectHeaders([{ name: 'Bad Name', value: 'value' }]).error,
    ).toContain('格式');
    expect(
      collectHeaders([{ name: 'X-Test', value: 'one\ntwo' }]).error,
    ).toContain('换行');
    expect(collectHeaders([{ name: '', value: 'value' }]).error).toContain(
      '名称',
    );
  });

  it('leaves reserved-name validation to the backend and redirects API key headers', () => {
    expect(
      collectHeaders([{ name: 'Authorization', value: 'fixture' }]).error,
    ).toBe('');
    expect(
      collectHeaders([{ name: 'X-Api-Key', value: 'fixture' }]).error,
    ).toContain('认证配置');
  });
});
