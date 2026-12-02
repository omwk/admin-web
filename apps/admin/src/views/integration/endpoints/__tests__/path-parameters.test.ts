import type { IntegrationParameter } from '#/api/model/integration';

import { describe, expect, it } from 'vitest';

import { derivePathParameters } from '../path-parameters';

const parameter: IntegrationParameter = {
  description: '订单编号',
  example: '42',
  in: 'query',
  name: ' id ',
  required: false,
  type: 'integer',
};

describe('derivePathParameters', () => {
  it('derives one required string row per distinct placeholder', () => {
    expect(derivePathParameters('/api/x/{id}/{type}/{id}', [])).toEqual({
      converted: [],
      rows: [
        { in: 'path', name: 'id', required: true, type: 'string' },
        { in: 'path', name: 'type', required: true, type: 'string' },
      ],
    });
  });

  it('promotes an existing parameter once and preserves its metadata and type', () => {
    const derived = derivePathParameters('/{id}', [parameter]);
    expect(derived).toEqual({
      converted: ['id'],
      rows: [{ ...parameter, in: 'path', name: 'id', required: true }],
    });
    expect(derivePathParameters('/{id}', derived.rows)).toEqual({
      converted: [],
      rows: derived.rows,
    });
  });

  it('removes obsolete path rows and retains other parameters', () => {
    const { rows } = derivePathParameters('/{type}/{item-id}/{未完成', [
      { ...parameter, in: 'path', name: 'id' },
      { ...parameter, in: 'path', name: 'type' },
      { ...parameter, in: 'body', name: 'filter' },
    ]);
    expect(rows).toEqual([
      { ...parameter, in: 'path', name: 'type', required: true },
      { ...parameter, in: 'body', name: 'filter' },
      { in: 'path', name: 'item-id', required: true, type: 'string' },
    ]);
  });
});
