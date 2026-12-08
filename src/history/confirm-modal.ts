import { Modal } from 'obsidian';
import type { App } from 'obsidian';

class ConfirmModal extends Modal {
  private settled = false;

  constructor(
    app: App,
    private readonly title: string,
    private readonly settle: (confirmed: boolean) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl('p', { text: `Delete chat ${this.title}? This removes the file.` });
    const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
    buttons.createEl('button', { text: 'Cancel' }).addEventListener('click', () => {
      this.decide(false);
    });
    buttons.createEl('button', { cls: 'mod-warning', text: 'Delete' }).addEventListener('click', () => {
      this.decide(true);
    });
  }

  override onClose(): void {
    this.decide(false);
  }

  private decide(confirmed: boolean): void {
    if (this.settled) return;
    this.settled = true;
    this.settle(confirmed);
    this.close();
  }
}

export function confirmDelete(app: App, title: string): Promise<boolean> {
  return new Promise((resolve) => {
    new ConfirmModal(app, title, resolve).open();
  });
}
