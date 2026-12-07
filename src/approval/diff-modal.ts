import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import type { ApprovalDecision, ApprovalRequest } from './approver';
import { buildDiff } from './diff-render';
import { renderDiff } from './diff-view';

class DiffModal extends Modal {
  private decided = false;
  private autoApplyRest = false;
  private applyBtn: HTMLElement | null = null;

  constructor(
    app: App,
    private readonly req: ApprovalRequest,
    private readonly settle: (decision: ApprovalDecision) => void,
  ) {
    super(app);
    this.scope.register([], 'Enter', () => {
      if (!this.enterTargetsApply()) return true;
      this.decide(true);
      return false;
    });
    this.scope.register([], 'Escape', () => {
      this.decide(false);
      return false;
    });
  }

  override onOpen(): void {
    const { req, contentEl } = this;
    this.modalEl.addClass('fxidian-diff-modal');
    this.titleEl.setText(`${req.tool === 'create_note' ? 'Create' : 'Edit'} ${req.path}`);
    contentEl.empty();
    let failure: string | null = null;
    try {
      const model = buildDiff(req.before, req.after);
      contentEl.createDiv({ cls: 'fxidian-diff-stats', text: `+${String(model.added)} \u{2212}${String(model.removed)}` });
      renderDiff(contentEl.createDiv({ cls: 'fxidian-diff-body' }), model);
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
      contentEl.createDiv({ cls: 'fxidian-diff-error', text: `Could not render diff: ${failure}` });
    }

    const label = contentEl.createEl('label', { cls: 'fxidian-diff-auto' });
    const box = label.createEl('input', { attr: { type: 'checkbox' } });
    box.addEventListener('change', () => {
      this.autoApplyRest = box.checked;
    });
    label.createSpan({ text: 'Apply future edits in this chat without asking' });

    const buttons = contentEl.createDiv({ cls: 'fxidian-diff-buttons' });
    const reject = buttons.createEl('button', { text: 'Reject' });
    reject.addEventListener('click', () => {
      this.decide(false);
    });
    const apply = buttons.createEl('button', { cls: 'mod-cta', text: 'Apply' });
    this.applyBtn = apply;
    if (failure !== null) apply.disabled = true;
    apply.addEventListener('click', () => {
      this.decide(true);
    });
    apply.focus();
  }

  override onClose(): void {
    this.decide(false);
  }

  private enterTargetsApply(): boolean {
    const active = document.activeElement;
    if (this.applyBtn === null || (this.applyBtn as HTMLButtonElement).disabled) return false;
    return active === this.applyBtn || active === this.modalEl || active === this.contentEl || active === document.body;
  }

  private decide(approved: boolean): void {
    if (this.decided) return;
    this.decided = true;
    this.settle({ approved, autoApplyRest: approved && this.autoApplyRest });
    this.close();
  }
}

export function createModalPrompt(app: App): (req: ApprovalRequest) => Promise<ApprovalDecision> {
  let queue: Promise<unknown> = Promise.resolve();
  return (req) => {
    const run = (): Promise<ApprovalDecision> =>
      new Promise((resolve) => {
        new DiffModal(app, req, resolve).open();
      });
    const result = queue.then(run);
    queue = result.catch(() => undefined);
    return result;
  };
}
