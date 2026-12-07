import { beforeEach, expect, test, vi } from 'vitest';
import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import { createModalPrompt } from '../../src/approval/diff-modal';
import type { ApprovalRequest } from '../../src/approval/approver';

const app = {} as unknown as App;
const openSpy = vi.spyOn(Modal.prototype, 'open');
interface TestScope {
  trigger(key: string): void;
}
const scopeOf = (index: number): TestScope => {
  const modal = openSpy.mock.contexts[index] as Modal;
  return modal.scope as unknown as TestScope;
};
const req = (over: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  tool: 'edit_note',
  path: 'a.md',
  before: 'one\ntwo\nthree\n',
  after: 'one\nTWO\nthree\nfour\n',
  callId: 'c1',
  ...over,
});
const modals = (): HTMLElement[] => [...document.body.querySelectorAll<HTMLElement>('.fxidian-diff-modal')];
const title = (): string | null | undefined => document.body.querySelector('.modal-title')?.textContent;
const tick = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const button = (label: string): HTMLElement => {
  const found = [...document.body.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('missing button ' + label);
  return found;
};

beforeEach(() => {
  document.body.empty();
  openSpy.mockClear();
});

test('Apply resolves approved without auto-apply', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  button('Apply').click();
  expect(await p).toEqual({ approved: true, autoApplyRest: false });
  expect(modals()).toHaveLength(0);
});

test('checkbox then Apply sets autoApplyRest', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  const box = document.body.querySelector<HTMLInputElement>('input[type=checkbox]');
  if (!box) throw new Error('no checkbox');
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  button('Apply').click();
  expect(await p).toEqual({ approved: true, autoApplyRest: true });
});

test('Reject resolves not approved', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  button('Reject').click();
  expect(await p).toEqual({ approved: false, autoApplyRest: false });
});

test('title, stats and copy', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  expect(title()).toBe('Edit a.md');
  expect(document.body.querySelector('.fxidian-diff-stats')?.textContent).toBe('+2 \u{2212}1');
  expect(document.body.textContent).toContain('Apply future edits in this chat without asking');
  expect(button('Apply').classList.contains('mod-cta')).toBe(true);
  button('Reject').click();
  await p;
});

test('create title', async () => {
  const p = createModalPrompt(app)(req({ tool: 'create_note', path: 'n.md', before: '' }));
  await tick();
  expect(title()).toBe('Create n.md');
  button('Reject').click();
  await p;
});

test('Enter approves', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  scopeOf(0).trigger('Enter');
  expect(await p).toEqual({ approved: true, autoApplyRest: false });
  expect(modals()).toHaveLength(0);
});

test('Escape rejects', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  scopeOf(0).trigger('Escape');
  expect(await p).toEqual({ approved: false, autoApplyRest: false });
});

test('close without a choice rejects', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  (openSpy.mock.contexts[0] as Modal).close();
  expect(await p).toEqual({ approved: false, autoApplyRest: false });
});

test('collapsed row expands in place', async () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line${String(i)}`);
  const after = [...lines.slice(0, 15), 'changed', ...lines.slice(16)].join('\n');
  const p = createModalPrompt(app)(req({ before: lines.join('\n'), after }));
  await tick();
  const collapsed = document.body.querySelectorAll<HTMLElement>('.fxidian-diff-collapsed');
  expect(collapsed.length).toBeGreaterThan(0);
  expect(collapsed[0]?.textContent).toBe('\u{22ef} 12 unchanged lines');
  const rowsBefore = document.body.querySelectorAll('.fxidian-diff-row').length;
  collapsed[0]?.click();
  expect(document.body.querySelectorAll('.fxidian-diff-collapsed').length).toBe(collapsed.length - 1);
  expect(document.body.querySelectorAll('.fxidian-diff-row').length).toBeGreaterThan(rowsBefore);
  button('Reject').click();
  await p;
});

test('queued prompts open one at a time', async () => {
  const prompt = createModalPrompt(app);
  const first = prompt(req({ path: 'one.md' }));
  const second = prompt(req({ path: 'two.md' }));
  await tick();
  expect(modals()).toHaveLength(1);
  expect(title()).toBe('Edit one.md');
  button('Apply').click();
  await first;
  await tick();
  expect(modals()).toHaveLength(1);
  expect(title()).toBe('Edit two.md');
  button('Reject').click();
  expect(await second).toEqual({ approved: false, autoApplyRest: false });
});

test('Apply has focus after open', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  expect(document.activeElement).toBe(button('Apply'));
  button('Reject').click();
  await p;
});

test('truncated row is plain text and non-interactive', async () => {
  const after = Array.from({ length: 2500 }, (_, i) => `n${String(i)}`).join('\n');
  const p = createModalPrompt(app)(req({ before: '', after }));
  await tick();
  const cap = document.body.querySelector<HTMLElement>('.fxidian-diff-truncated');
  expect(cap?.textContent).toBe('Diff truncated, 500 more lines');
  expect(cap?.getAttribute('role')).toBeNull();
  expect(cap?.getAttribute('tabindex')).toBeNull();
  const rows = document.body.querySelectorAll('.fxidian-diff-row').length;
  cap?.click();
  cap?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(document.body.querySelectorAll('.fxidian-diff-row').length).toBe(rows);
  button('Reject').click();
  await p;
});

test('Enter with Reject focused never approves', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  button('Reject').focus();
  scopeOf(0).trigger('Enter');
  expect(modals()).toHaveLength(1);
  button('Reject').click();
  expect(await p).toEqual({ approved: false, autoApplyRest: false });
});

test('Enter with checkbox focused does not decide', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  document.body.querySelector<HTMLElement>('input[type=checkbox]')?.focus();
  scopeOf(0).trigger('Enter');
  expect(modals()).toHaveLength(1);
  button('Reject').click();
  await p;
});

test('Enter with Apply focused approves', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  button('Apply').focus();
  scopeOf(0).trigger('Enter');
  expect(await p).toEqual({ approved: true, autoApplyRest: false });
});

const bigReq = (): ApprovalRequest => {
  const lines = Array.from({ length: 30 }, (_, i) => `line${String(i)}`);
  return req({ before: lines.join('\n'), after: [...lines.slice(0, 15), 'changed', ...lines.slice(16)].join('\n') });
};

test.each(['Enter', ' '])('key %j on collapsed row expands without deciding', async (key) => {
  const p = createModalPrompt(app)(bigReq());
  await tick();
  const row = document.body.querySelector<HTMLElement>('.fxidian-diff-collapsed');
  const count = document.body.querySelectorAll('.fxidian-diff-collapsed').length;
  row?.focus();
  scopeOf(0).trigger('Enter');
  row?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  expect(document.body.querySelectorAll('.fxidian-diff-collapsed').length).toBe(count - 1);
  expect(modals()).toHaveLength(1);
  button('Reject').click();
  await p;
});

test('diff failure shows error, disables Apply, keeps Reject and queue moving', async () => {
  const prompt = createModalPrompt(app);
  const first = prompt({ ...req(), before: undefined as unknown as string });
  const second = prompt(req({ path: 'two.md' }));
  await tick();
  expect(document.body.querySelector('.fxidian-diff-error')?.textContent).toContain('Could not render diff');
  expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
  scopeOf(0).trigger('Enter');
  expect(modals()).toHaveLength(1);
  button('Reject').click();
  expect(await first).toEqual({ approved: false, autoApplyRest: false });
  await tick();
  expect(title()).toBe('Edit two.md');
  button('Reject').click();
  await second;
});

const ackBox = (): HTMLInputElement | null =>
  [...document.body.querySelectorAll<HTMLLabelElement>('label')]
    .find((l) => l.textContent === 'Apply changes not shown in this preview')
    ?.querySelector('input') ?? null;
const hugeReq = (): ApprovalRequest =>
  req({ before: '', after: Array.from({ length: 2500 }, (_, i) => `n${String(i)}`).join('\n') });

test('truncated diff gates Apply behind acknowledgement', async () => {
  const p = createModalPrompt(app)(hugeReq());
  await tick();
  const box = ackBox();
  expect(box?.checked).toBe(false);
  expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
  button('Apply').click();
  scopeOf(0).trigger('Enter');
  expect(modals()).toHaveLength(1);
  if (!box) throw new Error('no ack');
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  expect((button('Apply') as HTMLButtonElement).disabled).toBe(false);
  button('Apply').click();
  expect(await p).toEqual({ approved: true, autoApplyRest: false });
});

test('untruncated diff has no acknowledgement checkbox', async () => {
  const p = createModalPrompt(app)(req());
  await tick();
  expect(ackBox()).toBeNull();
  button('Reject').click();
  await p;
});
