import { describe, expect, it } from 'vitest';
import { applyEdits } from '../../src/tools/edits';

describe('applyEdits', () => {
  it('rejects ambiguous matches', () => {
    expect(applyEdits('a b a', [{ find: 'a', replace: 'x' }])).toEqual({
      ok: false,
      error: 'Edit 1: text matches 2 places; include more surrounding text.',
    });
  });
  it('applies edits sequentially', () => {
    expect(applyEdits('b', [{ find: 'b', replace: 'c' }, { find: 'c', replace: 'd' }])).toEqual({ ok: true, after: 'd' });
  });
  it('reports missing text with a 1-based index', () => {
    expect(applyEdits('b', [{ find: 'b', replace: 'c' }, { find: 'z', replace: 'q' }])).toEqual({
      ok: false,
      error: 'Edit 2: text not found.',
    });
    expect(applyEdits('b', [{ find: 'z', replace: 'q' }])).toEqual({ ok: false, error: 'Edit 1: text not found.' });
  });
});
