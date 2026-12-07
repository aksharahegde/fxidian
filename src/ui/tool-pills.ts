import { setIcon } from 'obsidian';
import type { ToolPillState, ToolStatus } from '../chat/events';
import type { ToolName } from '../tools/names';

const LABELS: Record<ToolName, string> = {
  get_active_note: 'Read active note',
  read_note: 'Read note',
  search_notes: 'Search notes',
  edit_note: 'Edit note',
  create_note: 'Create note',
};

const ICONS: Record<ToolStatus, string> = {
  running: 'loader-2',
  'awaiting-approval': 'shield-question',
  done: 'check',
  applied: 'check',
  rejected: 'ban',
  error: 'x',
};

const MAX_ERROR = 60;

const isWrite = (name: ToolName): boolean => name === 'edit_note' || name === 'create_note';
const basename = (path: string): string => path.split('/').pop() ?? path;

function shortError(error: string | undefined): string {
  const line = (error ?? '').split('\n')[0]?.trim() ?? '';
  if (line === '') return 'failed';
  return line.length > MAX_ERROR ? `${line.slice(0, MAX_ERROR - 1)}…` : line;
}

export function outcomeText(t: ToolPillState): string {
  switch (t.status) {
    case 'awaiting-approval':
      return 'waiting for approval';
    case 'applied':
      return 'applied';
    case 'done':
      return isWrite(t.name) ? 'applied' : '';
    case 'rejected':
      return 'rejected';
    case 'error':
      return shortError(t.error);
    case 'running':
      return '';
  }
}

function renderTarget(el: HTMLElement, t: ToolPillState): void {
  el.empty();
  if (!t.target) return;
  if (t.name === 'search_notes') {
    el.setText(t.target);
    return;
  }
  el.createEl('a', {
    cls: 'internal-link',
    text: basename(t.target),
    title: t.target,
    attr: { 'data-href': t.target, href: t.target },
  });
}

function renderDetails(el: HTMLElement, t: ToolPillState): void {
  el.empty();
  if (t.detail) el.createDiv({ cls: 'fxidian-pill-detail', text: t.detail });
  if (t.error) el.createDiv({ cls: 'fxidian-pill-error', text: t.error });
}

function toggle(el: HTMLElement, evt: Event): void {
  if ((evt.target as HTMLElement | null)?.closest('a.internal-link')) return;
  const head = el.querySelector('.fxidian-pill-head');
  const details = el.querySelector<HTMLElement>('.fxidian-pill-details');
  if (!head || !details) return;
  details.hidden = !details.hidden;
  head.setAttribute('aria-expanded', String(!details.hidden));
}

export function renderPill(parent: HTMLElement, t: ToolPillState): HTMLElement {
  const el = parent.createDiv({ cls: 'fxidian-pill', attr: { 'data-call-id': t.callId } });
  const head = el.createDiv({
    cls: 'fxidian-pill-head',
    attr: { role: 'button', tabindex: '0', 'aria-expanded': 'false' },
  });
  head.createSpan({ cls: 'fxidian-pill-icon' });
  head.createSpan({ cls: 'fxidian-pill-label', text: LABELS[t.name] });
  head.createSpan({ cls: 'fxidian-pill-target' });
  head.createSpan({ cls: 'fxidian-pill-outcome' });
  el.createDiv({ cls: 'fxidian-pill-details' }).hidden = true;
  head.addEventListener('click', (evt) => {
    toggle(el, evt);
  });
  head.addEventListener('keydown', (evt) => {
    if (evt.key !== 'Enter' && evt.key !== ' ') return;
    evt.preventDefault();
    toggle(el, evt);
  });
  updatePill(el, t);
  return el;
}

export function updatePill(el: HTMLElement, t: ToolPillState): void {
  el.setAttribute('data-status', t.status);
  const icon = el.querySelector<HTMLElement>('.fxidian-pill-icon');
  if (icon) {
    setIcon(icon, ICONS[t.status]);
    icon.toggleClass('is-spinning', t.status === 'running');
  }
  const target = el.querySelector<HTMLElement>('.fxidian-pill-target');
  if (target) renderTarget(target, t);
  el.querySelector('.fxidian-pill-outcome')?.setText(outcomeText(t));
  const details = el.querySelector<HTMLElement>('.fxidian-pill-details');
  if (details) renderDetails(details, t);
}
