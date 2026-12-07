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
const MAX_WORD_DIFF_LINE = 2000;
const MAX_EDIT_LENGTH = 2000;

type LinePart = { value: string; added?: boolean; removed?: boolean };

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
  if (del.length > MAX_WORD_DIFF_LINE || add.length > MAX_WORD_DIFF_LINE) return undefined;
  const result: { del: Segment[]; add: Segment[] } = { del: [], add: [] };
  for (const part of diffWordsWithSpace(del, add)) {
    if (!part.added) result.del.push({ text: part.value, changed: part.removed });
    if (!part.removed) result.add.push({ text: part.value, changed: part.added });
  }
  return result;
}

function pairWords(dels: LineRow[], adds: LineRow[]): void {
  const pairs = Math.min(dels.length, adds.length);
  for (let i = 0; i < pairs; i++) {
    const del = dels[i];
    const add = adds[i];
    if (!del || !add) continue;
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
    if (isolated || run.length <= collapseOver || hidden <= 0) {
      rows.push(...run);
    } else {
      rows.push(...run.slice(0, head), { kind: 'collapsed', count: hidden, rows: run.slice(head, run.length - tail) }, ...run.slice(run.length - tail));
    }
    i = end;
  }
  return rows;
}

export function buildDiff(before: string, after: string, opts: Partial<typeof DIFF_DEFAULTS> = {}): DiffModel {
  const { context, collapseOver, maxLines } = { ...DIFF_DEFAULTS, ...opts };
  const flat: LineRow[] = [];
  let total = 0;
  let added = 0;
  let removed = 0;
  let pendingDels: LineRow[] = [];

  for (const part of lineParts(before, after)) {
    const kind = part.added ? 'add' : part.removed ? 'del' : 'ctx';
    const lines = splitLines(part.value);
    total += lines.length;
    if (kind === 'add') added += lines.length;
    if (kind === 'del') removed += lines.length;
    const room = Math.max(0, maxLines - flat.length);
    const rows: LineRow[] = lines.slice(0, room).map((text) => ({ kind, text }));
    flat.push(...rows);
    if (kind === 'del') pendingDels = rows;
    else {
      if (kind === 'add') pairWords(pendingDels, rows);
      pendingDels = [];
    }
  }

  return { added, removed, rows: collapse(flat, context, collapseOver), truncatedLines: total - flat.length };
}
