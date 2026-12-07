import { describe, expect, it } from 'vitest';
import type { ToolStatus } from '../../src/chat/events';
import { renderPill, updatePill } from '../../src/ui/tool-pills';
import { pillState } from './message-helpers';

const icon = (el: HTMLElement): string | null => el.querySelector('.fxidian-pill-icon')?.getAttribute('data-icon') ?? null;
const outcome = (el: HTMLElement): string => el.querySelector('.fxidian-pill-outcome')?.textContent ?? '';

describe('tool pills', () => {
  const cases: [ToolStatus, string, string][] = [
    ['running', 'loader-2', ''],
    ['awaiting-approval', 'shield-question', 'waiting for approval'],
    ['applied', 'check', 'applied'],
    ['rejected', 'ban', 'rejected'],
    ['error', 'x', 'boom'],
  ];
  it.each(cases)('status %s maps to icon and outcome', (status, expectedIcon, text) => {
    const pill = renderPill(document.body, pillState('a', { name: 'edit_note', status, error: 'boom' }));
    expect(icon(pill)).toBe(expectedIcon);
    expect(outcome(pill)).toBe(text);
    expect(pill.querySelector('.is-spinning') !== null).toBe(status === 'running');
  });

  it('done shows applied for writes and nothing for reads', () => {
    expect(outcome(renderPill(document.body, pillState('w', { name: 'create_note', status: 'done' })))).toBe('applied');
    expect(outcome(renderPill(document.body, pillState('r', { name: 'read_note', status: 'done' })))).toBe('');
  });

  it('uses the human label, basename target with full-path title, and query for search', () => {
    const read = renderPill(document.body, pillState('a', { target: 'dir/note.md' }));
    expect(read.querySelector('.fxidian-pill-label')?.textContent).toBe('Read note');
    const link = read.querySelector('a.internal-link');
    expect(link?.textContent).toBe('note.md');
    expect(link?.getAttribute('title')).toBe('dir/note.md');
    const search = renderPill(document.body, pillState('s', { name: 'search_notes', target: 'my query' }));
    expect(search.querySelector('.fxidian-pill-target')?.textContent).toBe('my query');
    expect(search.querySelector('a')).toBeNull();
  });

  it('truncates the short error and keeps the full error in details; click toggles', () => {
    const long = 'x'.repeat(100);
    const pill = renderPill(document.body, pillState('a', { status: 'error', error: long }));
    expect(outcome(pill).length).toBe(60);
    const details = pill.querySelector<HTMLElement>('.fxidian-pill-details');
    expect(details?.hidden).toBe(true);
    pill.querySelector<HTMLElement>('.fxidian-pill-head')?.click();
    expect(details?.hidden).toBe(false);
    expect(details?.textContent).toContain(long);
  });

  it('updatePill changes state in place', () => {
    const pill = renderPill(document.body, pillState('a'));
    updatePill(pill, pillState('a', { status: 'rejected' }));
    expect(pill.getAttribute('data-status')).toBe('rejected');
    expect(icon(pill)).toBe('ban');
  });
});
