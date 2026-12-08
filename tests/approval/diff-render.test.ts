import { describe, expect, it } from 'vitest';
import { buildDiff, type DiffRow } from '../../src/approval/diff-render';

const PERF_BUDGET_MS = process.env.CI ? 3000 : 500;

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

  it('collapses only edge runs longer than collapseOver and interior runs hiding more than one line', () => {
    const edge = (n: number): DiffRow[] => buildDiff([...lines(n), 'y'].join('\n'), [...lines(n), 'y2'].join('\n')).rows;
    expect(kinds(edge(6))).not.toContain('collapsed');
    expect(edge(7)[0]).toMatchObject({ kind: 'collapsed', count: 4 });
    const interior = (n: number): DiffRow[] => buildDiff(['x', ...lines(n), 'y'].join('\n'), ['x2', ...lines(n), 'y2'].join('\n')).rows;
    expect(kinds(interior(7))).not.toContain('collapsed');
    expect(interior(8).find((r) => r.kind === 'collapsed')).toMatchObject({ count: 2 });
  });

  it('treats creation as pure additions', () => {
    const diff = buildDiff('', 'a\nb');
    expect(diff.removed).toBe(0);
    expect(diff.added).toBe(2);
    expect(kinds(diff.rows)).toEqual(['add', 'add']);
  });

  it('caps rendered rows for huge full replaces and keeps both sides visible', () => {
    const before = lines(10000, 'old').join('\n');
    const after = lines(10000, 'new').join('\n');
    const start = performance.now();
    const diff = buildDiff(before, after);
    expect(performance.now() - start).toBeLessThan(PERF_BUDGET_MS);
    const rendered = diff.rows.filter((r) => r.kind !== 'collapsed');
    expect(rendered.length).toBeLessThanOrEqual(2000);
    expect(rendered.some((r) => r.kind === 'del')).toBe(true);
    expect(rendered.some((r) => r.kind === 'add')).toBe(true);
    expect(diff.truncatedLines).toBe(20000 - 2000);
    expect(diff.rows[diff.rows.length - 1]).toMatchObject({ kind: 'collapsed', count: 18000 });
  });

  it('keeps edits far apart in a large note visible', () => {
    const base = lines(10000);
    const edited = [...base];
    edited[0] = 'first changed';
    edited[5000] = 'middle changed';
    edited[9000] = 'late changed';
    const diff = buildDiff(base.join('\n'), edited.join('\n'));
    expect(diff.added).toBe(3);
    expect(diff.truncatedLines).toBe(0);
    expect(diff.rows.filter((r) => r.kind === 'add').map((r) => (r.kind === 'add' ? r.text : ''))).toEqual(['first changed', 'middle changed', 'late changed']);
  });

  it('bounds total word diff work across many long paired lines', () => {
    const make = (tag: string): string => Array.from({ length: 1000 }, (_, i) => `${tag}${String(i)} ${'word '.repeat(380)}`).join('\n');
    const start = performance.now();
    const diff = buildDiff(make('a'), make('b'));
    expect(performance.now() - start).toBeLessThan(PERF_BUDGET_MS);
    expect(diff.rows.length).toBeGreaterThan(0);
  });

  it('skips word diff for very long lines', () => {
    const start = performance.now();
    const diff = buildDiff('a'.repeat(200000), 'b'.repeat(200000));
    expect(performance.now() - start).toBeLessThan(PERF_BUDGET_MS);
    expect(diff.rows).toHaveLength(2);
    for (const row of diff.rows) expect(row.kind === 'collapsed' ? undefined : row.segments).toBeUndefined();
  });
});
