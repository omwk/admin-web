import type { IntegrationDebugResult } from '#/api/model/integration';

import { describe, expect, it } from 'vitest';

import { prepareResponseSample } from '../response-sample';

const debugResult: IntegrationDebugResult = {
  latency_ms: 1,
  request: { method: 'GET', path: '/sample' },
  status_code: 200,
  truncated: false,
};
const limit = 32 * 1024;

describe('prepareResponseSample', () => {
  it('rejects failed, empty and non-JSON results', () => {
    expect(
      prepareResponseSample({ ...debugResult, response: {}, status_code: 404 }),
    ).toBeUndefined();
    expect(
      prepareResponseSample({ ...debugResult, response: {}, status_code: 500 }),
    ).toBeUndefined();
    expect(prepareResponseSample(debugResult)).toBeUndefined();
    expect(
      prepareResponseSample({ ...debugResult, response_text: 'plain text' }),
    ).toBeUndefined();
  });

  it('preserves JSON scalars and parses JSON text when present', () => {
    for (const response of [null, false, 0, '', 'string']) {
      expect(prepareResponseSample({ ...debugResult, response })).toMatchObject(
        {
          kind: 'ready',
          truncated: false,
          value: response,
        },
      );
    }
    expect(
      prepareResponseSample({ ...debugResult, response_text: '{"ok":true}' }),
    ).toMatchObject({ kind: 'ready', value: { ok: true } });
  });

  it('accepts exactly 32 KiB of formatted UTF-8 JSON', () => {
    const response = 'a'.repeat(limit - 2);
    expect(prepareResponseSample({ ...debugResult, response })).toEqual({
      bytes: limit,
      kind: 'ready',
      truncated: false,
      value: response,
    });
  });

  it('retains the largest JSON prefix of complete nested entries', () => {
    const item = { id: 1, text: '参数🙂'.repeat(2000) };
    const response = { data: { items: [item, item, item] }, tail: true };
    const value = { data: { items: [item] } };
    const bytes = new TextEncoder().encode(
      JSON.stringify(value, null, 2),
    ).length;
    expect(prepareResponseSample({ ...debugResult, response })).toEqual({
      bytes,
      kind: 'ready',
      truncated: true,
      value,
    });
    expect(bytes).toBeLessThanOrEqual(limit);
  });

  it('requires manual reduction when no complete first value fits', () => {
    const response = { oversized: '字'.repeat(limit / 2), later: 1 };
    expect(prepareResponseSample({ ...debugResult, response })).toEqual({
      kind: 'too-large',
    });
    expect(
      prepareResponseSample({
        ...debugResult,
        response_text: '["incomplete',
        truncated: true,
      }),
    ).toEqual({ kind: 'too-large' });
  });
});
