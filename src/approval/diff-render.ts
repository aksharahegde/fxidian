import { diffLines, diffWordsWithSpace } from 'diff';

export interface Segment {
  text: string;
  changed: boolean;
}
export type DiffRow =
  | { kind: 'add' | 'del' | 'ctx'; text: string; segments?: Segment[] }
  | { kind: 'collapsed'; count: number; rows: DiffRow[] };
export interface DiffModel {
  added: number;
  removed: number;
  rows: DiffRow[];
  truncatedLines: number;
}
export const DIFF_DEFAULTS = { context: 3, collapseOver: 6, maxLines: 2000 } as const;

type LineRow = Exclude<DiffRow, { kind: 'collapsed' }>;
type LinePart = { value: string; added?: boolean; removed?: boolean };

const MAX_WORD_DIFF_LINE = 2000;
const MAX_WORD_DIFF_CHARS = 20000;
const MAX_EDIT_LENGTH = 2000;
const MAX_WORD_EDIT_LENGTH = 500;

function lineParts(before: string, after: string): LinePart[] {
  const parts = diffLines(before, after, { ignoreNewlineAtEof: true, maxEditLength: MAX_EDIT_LENGTH });
  if (parts) return parts;
  return [
    ...(before ? [{ value: before, removed: true }] : []),
    ...(after ? [{ value: after, added: true }] : []),
  ];
}

function splitLines(value: string): string[] {
  const lines = value.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function wordSegments(del: string, add: string): { del: Segment[]; add: Segment[] } | undefined {
  const parts = diffWordsWithSpace(del, add, { maxEditLength: MAX_WORD_EDIT_LENGTH });
  if (!parts) return undefined;
  const result: { del: Segment[]; add: Segment[] } = { del: [], add: [] };
  for (const part of parts) {
    if (!part.added) result.del.push({ text: part.value, changed: part.removed });
    if (!part.removed) result.add.push({ text: part.value, changed: part.added });
  }
  return result;
}

function pairWords(dels: LineRow[], adds: LineRow[], budget: { chars: number }): void {
  const pairs = Math.min(dels.length, adds.length);
  for (let i = 0; i < pairs; i++) {
    const del = dels[i];
    const add = adds[i];
    if (!del || !add) continue;
    const size = del.text.length + add.text.length;
    if (del.text.length > MAX_WORD_DIFF_LINE || add.text.length > MAX_WORD_DIFF_LINE) continue;
    if (size > budget.chars) return;
    budget.chars -= size;
    const segments = wordSegments(del.text, add.text);
    if (!segments) continue;
    del.segments = segments.del;
    add.segments = segments.add;
  }
}

function collapse(flat: LineRow[], context: number, collapseOver: number): DiffRow[] {
  const rows: DiffRow[] = [];
  let i = 0;
  while (i < flat.length) {
    const current = flat[i];
    if (!current) break;
    if (current.kind !== 'ctx') {
      rows.push(current);
      i++;
      continue;
    }
    let end = i;
    while (flat[end]?.kind === 'ctx') end++;
    const run = flat.slice(i, end);
    const head = i > 0 ? context : 0;
    const tail = end < flat.length ? context : 0;
    const hidden = run.length - head - tail;
    const isolated = i === 0 && end === flat.length;
    if (isolated || run.length <= collapseOver || hidden <= 1) {
      rows.push(...run);
    } else {
      rows.push(...run.slice(0, head), { kind: 'collapsed', count: hidden, rows: run.slice(head, run.length - tail) }, ...run.slice(run.length - tail));
    }
    i = end;
  }
  return rows;
}

const lineCount = (row: DiffRow): number => (row.kind === 'collapsed' ? row.count : 1);

function capRows(rows: DiffRow[], maxLines: number): { rows: DiffRow[]; hidden: number } {
  if (rows.length <= maxLines) return { rows, hidden: 0 };
  const dels = rows.filter((r) => r.kind === 'del').length;
  const adds = rows.filter((r) => r.kind === 'add').length;
  const delQuota = Math.min(dels, Math.max(Math.floor(maxLines / 2), maxLines - adds));
  const addQuota = Math.min(adds, maxLines - delQuota);
  const otherQuota = Math.max(0, maxLines - delQuota - addQuota);
  const used = { del: 0, add: 0, other: 0 };
  const kept: DiffRow[] = [];
  const dropped: DiffRow[] = [];
  for (const row of rows) {
    const key = row.kind === 'del' ? 'del' : row.kind === 'add' ? 'add' : 'other';
    const quota = key === 'del' ? delQuota : key === 'add' ? addQuota : otherQuota;
    if (used[key] < quota) {
      used[key]++;
      kept.push(row);
    } else dropped.push(row);
  }
  const hidden = dropped.reduce((sum, row) => sum + lineCount(row), 0);
  return { rows: [...kept, { kind: 'collapsed', count: hidden, rows: dropped }], hidden };
}

export function buildDiff(before: string, after: string, opts: Partial<typeof DIFF_DEFAULTS> = {}): DiffModel {
  const { context, collapseOver, maxLines } = { ...DIFF_DEFAULTS, ...opts };
  const flat: LineRow[] = [];
  const budget = { chars: MAX_WORD_DIFF_CHARS };
  let added = 0;
  let removed = 0;
  let pendingDels: LineRow[] = [];

  for (const part of lineParts(before, after)) {
    const kind = part.added ? 'add' : part.removed ? 'del' : 'ctx';
    const rows: LineRow[] = splitLines(part.value).map((text) => ({ kind, text }));
    if (kind === 'add') added += rows.length;
    if (kind === 'del') removed += rows.length;
    for (const row of rows) flat.push(row);
    if (kind === 'del') pendingDels = rows;
    else {
      if (kind === 'add') pairWords(pendingDels, rows, budget);
      pendingDels = [];
    }
  }

  const { rows, hidden } = capRows(collapse(flat, context, collapseOver), maxLines);
  return { added, removed, rows, truncatedLines: hidden };
}
