import { describe, expect, it } from 'vitest';
import { buildDiff, type DiffRow } from '../../src/approval/diff-render';

const lines = (n: number, prefix = 'line'): string[] => Array.from({ length: n }, (_, i) => `${prefix} ${String(i)}`);
const kinds = (rows: DiffRow[]): string[] => rows.map((r) => r.kind);

const changedWords = (row: DiffRow | undefined): string[] => {
  if (!row || row.kind === 'collapsed') throw new Error('expected a line row');
  return (row.segments ?? []).filter((s) => s.changed).map((s) => s.text);
};

describe('buildDiff', () => {
  it('collapses long unchanged runs around a single changed line', () => {
    const before = [...lines(11, 'a'), 'the quick fox', ...lines(11, 'b')].join('\n');
    const after = [...lines(11, 'a'), 'the slow fox', ...lines(11, 'b')].join('\n');
    const diff = buildDiff(before, after);
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    expect(kinds(diff.rows)).toEqual(['collapsed', 'ctx', 'ctx', 'ctx', 'del', 'add', 'ctx', 'ctx', 'ctx', 'collapsed']);
    expect(diff.rows[0]).toMatchObject({ kind: 'collapsed', count: 8 });
    expect(diff.rows[9]).toMatchObject({ kind: 'collapsed', count: 8 });
    const del = diff.rows[4];
    const add = diff.rows[5];
    expect(changedWords(del)).toEqual(['quick']);
    expect(changedWords(add)).toEqual(['slow']);
  });

  it('collapses only runs longer than collapseOver', () => {
    const make = (n: number): string[] => kinds(buildDiff(['x', ...lines(n), 'y'].join('\n'), ['x2', ...lines(n), 'y2'].join('\n')).rows);
    expect(make(6)).not.toContain('collapsed');
    expect(make(7)).toContain('collapsed');
  });

  it('treats creation as pure additions', () => {
    const diff = buildDiff('', 'a\nb');
    expect(diff.removed).toBe(0);
    expect(diff.added).toBe(2);
    expect(kinds(diff.rows)).toEqual(['add', 'add']);
  });

  it('caps rendered rows for huge diffs quickly', () => {
    const before = lines(10000, 'old').join('\n');
    const after = lines(10000, 'new').join('\n');
    const start = performance.now();
    const diff = buildDiff(before, after);
    expect(performance.now() - start).toBeLessThan(500);
    const rendered = diff.rows.filter((r) => r.kind !== 'collapsed').length;
    expect(rendered).toBeLessThanOrEqual(2000);
    expect(diff.truncatedLines).toBe(20000 - 2000);
  });

  it('skips word diff for very long lines', () => {
    const start = performance.now();
    const diff = buildDiff('a'.repeat(200000), 'b'.repeat(200000));
    expect(performance.now() - start).toBeLessThan(500);
    expect(diff.rows).toHaveLength(2);
    for (const row of diff.rows) expect(row.kind === 'collapsed' ? undefined : row.segments).toBeUndefined();
  });
});
