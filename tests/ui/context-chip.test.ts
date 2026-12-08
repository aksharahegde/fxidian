import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { mountContextChip } from '../../src/ui/context-chip';
import { FakePort } from './fake-port';

let host: HTMLElement;
const openLinkText = vi.fn(() => Promise.resolve());
const app = { workspace: { openLinkText } } as unknown as App;
beforeEach(() => {
  document.body.empty();
  host = document.body.createDiv();
  openLinkText.mockClear();
});
const chip = (): HTMLElement => host.querySelector('.fxidian-chip') as HTMLElement;
const name = (): HTMLButtonElement => host.querySelector('.fxidian-chip-name') as HTMLButtonElement;
const toggle = (): HTMLButtonElement => host.querySelector('.clickable-icon') as HTMLButtonElement;

describe('context chip', () => {
  it('shows No note and disables the toggle when path is null', () => {
    mountContextChip(host, app, new FakePort());
    expect(name().textContent).toBe('No note');
    expect(toggle().disabled).toBe(true);
  });
  it('shows basename with full path tooltip and toggles is-excluded on context events', () => {
    const port = new FakePort({ context: { path: 'Projects/a.md', include: true } });
    mountContextChip(host, app, port);
    expect(name().textContent).toBe('a');
    expect(name().dataset.tooltip).toBe('Projects/a.md');
    expect(chip().classList.contains('is-excluded')).toBe(false);
    expect(toggle().dataset.icon).toBe('eye');
    expect(toggle().getAttribute('aria-label')).toBe('Exclude note');
    port.events.emit({ type: 'context', context: { path: 'Projects/a.md', include: false } });
    expect(chip().classList.contains('is-excluded')).toBe(true);
    expect(toggle().dataset.icon).toBe('eye-off');
    expect(toggle().getAttribute('aria-label')).toBe('Include note');
    port.events.emit({ type: 'context', context: { path: null, include: false } });
    expect(chip().classList.contains('is-excluded')).toBe(false);
    expect(name().textContent).toBe('No note');
  });
  it('toggle calls setIncludeNote with the opposite value', () => {
    const port = new FakePort({ context: { path: 'a.md', include: true } });
    mountContextChip(host, app, port);
    toggle().click();
    expect(port.setIncludeNote).toHaveBeenCalledWith(false);
  });
  it('clicking the name opens the note', () => {
    mountContextChip(host, app, new FakePort({ context: { path: 'Projects/a.md', include: true } }));
    name().click();
    expect(openLinkText).toHaveBeenCalledWith('Projects/a.md', '', false);
  });
});
