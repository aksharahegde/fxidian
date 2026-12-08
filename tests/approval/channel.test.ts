import { describe, expect, it, vi } from 'vitest';
import { SessionApprover } from '../../src/approval/approver';
import type { ApprovalDecision, ApprovalRequest } from '../../src/approval/approver';
import { ApprovalChannel } from '../../src/approval/channel';

const req: ApprovalRequest = { tool: 'edit_note', path: 'A.md', before: 'a', after: 'b', callId: 'c1' };

const noop = (): void => undefined;

function modalReturning(decision: ApprovalDecision) {
  return vi.fn<(req: ApprovalRequest) => Promise<ApprovalDecision>>(() => Promise.resolve(decision));
}

describe('ApprovalChannel', () => {
  it('delivers reports and supports unsubscribe', () => {
    const channel = new ApprovalChannel();
    const fn = vi.fn();
    const off = channel.onReport(fn);
    channel.report({ callId: 'c1', name: 'edit_note', outcome: 'applied' });
    off();
    channel.report({ callId: 'c1', name: 'edit_note', outcome: 'rejected' });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ callId: 'c1', name: 'edit_note', outcome: 'applied' });
  });

  it('keeps delivering when one listener throws', () => {
    const channel = new ApprovalChannel();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fn = vi.fn();
    channel.onReport(() => {
      throw new Error('boom');
    });
    channel.onReport(fn);
    channel.report({ callId: null, name: 'create_note', outcome: 'applied' });
    expect(fn).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('SessionApprover', () => {
  it('skips the modal under global auto-apply', async () => {
    const modal = modalReturning({ approved: false, autoApplyRest: false });
    const onPrompt = vi.fn();
    const approver = new SessionApprover(modal, () => true, onPrompt);
    expect(await approver.confirm(req)).toEqual({ approved: true, autoApplyRest: false });
    expect(modal).not.toHaveBeenCalled();
    expect(onPrompt).not.toHaveBeenCalled();
  });

  it('calls onPrompt before the modal', async () => {
    const order: string[] = [];
    const modal = vi.fn(() => {
      order.push('modal');
      return Promise.resolve({ approved: true, autoApplyRest: false });
    });
    const approver = new SessionApprover(modal, () => false, () => {
      order.push('prompt');
    });
    await approver.confirm(req);
    expect(order).toEqual(['prompt', 'modal']);
  });

  it('auto-applies the rest of the session until reset', async () => {
    const modal = modalReturning({ approved: true, autoApplyRest: true });
    const approver = new SessionApprover(modal, () => false, noop);
    await approver.confirm(req);
    expect(await approver.confirm(req)).toEqual({ approved: true, autoApplyRest: false });
    expect(modal).toHaveBeenCalledTimes(1);
    approver.resetSession();
    await approver.confirm(req);
    expect(modal).toHaveBeenCalledTimes(2);
  });

  it('does not enable session auto-apply when rejected', async () => {
    const modal = modalReturning({ approved: false, autoApplyRest: true });
    const approver = new SessionApprover(modal, () => false, noop);
    await approver.confirm(req);
    await approver.confirm(req);
    expect(modal).toHaveBeenCalledTimes(2);
  });
});
