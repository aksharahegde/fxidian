import type { DiffModel, DiffRow } from './diff-render';

type LineRow = Exclude<DiffRow, { kind: 'collapsed' }>;
type CollapsedRow = Extract<DiffRow, { kind: 'collapsed' }>;

const MARKERS = { add: '+', del: '-', ctx: ' ' } as const;

function place(parent: HTMLElement, el: HTMLElement, before: Element | null): void {
  if (before) parent.insertBefore(el, before);
}

function renderLine(parent: HTMLElement, row: LineRow, before: Element | null): void {
  const line = parent.createDiv({ cls: `fxidian-diff-row fxidian-diff-${row.kind}` });
  line.createSpan({ cls: 'fxidian-diff-marker', text: MARKERS[row.kind] });
  const text = line.createSpan({ cls: 'fxidian-diff-text' });
  if (row.segments) {
    for (const seg of row.segments) {
      text.createSpan({ cls: seg.changed ? 'fxidian-diff-word' : undefined, text: seg.text });
    }
  } else {
    text.setText(row.text);
  }
  place(parent, line, before);
}

function renderCollapsed(parent: HTMLElement, row: CollapsedRow, label: string, before: Element | null): void {
  const el = parent.createDiv({ cls: 'fxidian-diff-row fxidian-diff-collapsed', text: label });
  el.setAttr('role', 'button');
  el.setAttr('tabindex', '0');
  const expand = (): void => {
    const next = el.nextElementSibling;
    for (const child of row.rows) renderRow(parent, child, next);
    el.remove();
  };
  el.addEventListener('click', expand);
  el.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    ev.stopPropagation();
    expand();
  });
  place(parent, el, before);
}

function renderRow(parent: HTMLElement, row: DiffRow, before: Element | null): void {
  if (row.kind === 'collapsed') {
    renderCollapsed(parent, row, `\u{22ef} ${String(row.count)} unchanged lines`, before);
  } else {
    renderLine(parent, row, before);
  }
}

export function renderDiff(parent: HTMLElement, model: DiffModel): void {
  const last = model.rows.length - 1;
  model.rows.forEach((row, i) => {
    if (row.kind === 'collapsed' && model.truncatedLines > 0 && i === last) {
      parent.createDiv({
        cls: 'fxidian-diff-row fxidian-diff-truncated',
        text: `Diff truncated, ${String(model.truncatedLines)} more lines`,
      });
    } else {
      renderRow(parent, row, null);
    }
  });
}
