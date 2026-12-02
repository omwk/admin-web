import { describe, expect, it } from 'vitest';

import { extractResponseNoteRows, responseNoteRows } from '../response-notes';

describe('response notes', () => {
  it('loads notes in stable key order and supports array paths', () => {
    expect(responseNoteRows()).toEqual([]);
    expect(
      responseNoteRows({ 'items[].title': '商品标题', id: '订单编号' }),
    ).toEqual([
      { description: '订单编号', path: 'id' },
      { description: '商品标题', path: 'items[].title' },
    ]);
  });

  it('extracts only new top-level object keys', () => {
    const rows = [{ description: '订单编号', path: 'id' }];
    expect(
      extractResponseNoteRows({ id: 42, order: { status: 'paid' } }, rows),
    ).toEqual([{ description: '', path: 'order' }]);
    expect(rows).toEqual([{ description: '订单编号', path: 'id' }]);
  });

  it('uses only the first array item', () => {
    expect(
      extractResponseNoteRows([{ label: 'first' }, { later: true }], []),
    ).toEqual([{ description: '', path: 'label' }]);
  });

  it('ignores scalars, empty arrays, and first items without keys', () => {
    for (const sample of [
      null,
      42,
      'text',
      [],
      [null, { ignored: true }],
      [[1]],
    ]) {
      expect(extractResponseNoteRows(sample, [])).toEqual([]);
    }
  });
});
