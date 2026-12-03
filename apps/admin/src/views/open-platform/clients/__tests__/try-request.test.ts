import { describe, expect, it } from 'vitest';

import {
  buildTryQuery,
  parseTryBody,
  resolveTryPath,
  tryBodyExample,
  tryPathParameters,
} from '../try-request';

describe('gateway trial request', () => {
  it('resolves repeated path parameters as URL segments', () => {
    const path = '/open/v1/:id/:id/status';
    expect(tryPathParameters(path)).toEqual(['id']);
    expect(resolveTryPath(path, { id: ' item&17 ' })).toBe(
      '/open/v1/item%2617/item%2617/status',
    );
    expect(() => resolveTryPath(path, { id: '  ' })).toThrow(
      '请填写路径参数：id',
    );
    expect(() => resolveTryPath(path, { id: '..' })).toThrow('不能是 . 或 ..');
  });

  it('omits empty optional proxy parameters and requires declared values', () => {
    const required = { id: 1, name: 'page', required: true, value: '0' };
    const rows = [required, { id: 2, name: 'limit', value: ' ' }];
    expect(buildTryQuery(rows, true)).toEqual({ page: '0' });
    expect(() => buildTryQuery([{ ...required, value: '' }], true)).toThrow(
      '请填写必填 Query 参数：page',
    );
  });

  it('keeps custom keys and detects duplicates or unnamed values', () => {
    const row = { id: 1, name: '__proto__', value: 'a=b' };
    const query = buildTryQuery(
      [row, { id: 2, name: 'empty', value: '' }],
      false,
    );
    expect(Object.hasOwn(query, '__proto__')).toBe(true);
    expect(JSON.stringify(query)).toBe('{"__proto__":"a=b","empty":""}');
    expect(() => buildTryQuery([row, { ...row, id: 2 }], false)).toThrow(
      '参数名重复',
    );
    expect(() => buildTryQuery([{ ...row, name: '' }], false)).toThrow(
      '第 1 行',
    );
  });

  it('prefills typed body examples, including false and zero', () => {
    const body = tryBodyExample([
      {
        name: 'count',
        in: 'body',
        type: 'integer',
        example: '0',
        required: true,
      },
      {
        name: 'dryRun',
        in: 'body',
        type: 'boolean',
        example: 'false',
        required: false,
      },
      {
        name: 'code',
        in: 'body',
        type: 'string',
        example: '001',
        required: true,
      },
      { name: 'missing', in: 'body', type: 'string', required: false },
      {
        name: 'query',
        in: 'query',
        type: 'string',
        example: 'skip',
        required: false,
      },
    ]);
    expect(parseTryBody(body)).toEqual({
      value: { count: 0, dryRun: false, code: '001' },
    });
  });

  it('accepts empty or valid JSON and returns the syntax error for malformed JSON', () => {
    expect(parseTryBody('   ')).toEqual({ value: undefined });
    expect(parseTryBody('false')).toEqual({ value: false });
    expect(parseTryBody('{\n  "page":,\n}').error).toContain(
      'Body 必须是有效 JSON',
    );
  });
});
