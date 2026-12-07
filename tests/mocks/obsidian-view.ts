import { Component } from './obsidian-ui';

export class WorkspaceLeaf {
  app: unknown = {};
}

export class ItemView extends Component {
  app: unknown;
  containerEl = document.createElement('div');
  contentEl: HTMLElement;

  constructor(public leaf: WorkspaceLeaf) {
    super();
    this.app = leaf.app;
    this.containerEl.appendChild(document.createElement('div'));
    this.contentEl = this.containerEl.appendChild(document.createElement('div'));
  }
  getViewType(): string {
    return '';
  }
  getDisplayText(): string {
    return '';
  }
  getIcon(): string {
    return '';
  }
  onOpen(): Promise<void> {
    return Promise.resolve();
  }
  onClose(): Promise<void> {
    return Promise.resolve();
  }
}
