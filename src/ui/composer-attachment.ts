import type { ChatControllerPort } from '../chat/port';
import type { SelectionAttachment } from '../chat/events';
import { iconButton, type Part } from './dom';

const preview = (text: string): string => text.split('\n').slice(0, 2).join('\n');

export function mountAttachment(parent: HTMLElement, port: ChatControllerPort): Part {
  const root = parent.createDiv({ cls: 'fxidian-attachment' });
  const quote = root.createDiv({ cls: 'fxidian-attachment-text' });
  iconButton(root, 'x', 'Remove selection', () => {
    port.attachSelection(null);
  });
  const render = (selection: SelectionAttachment | null): void => {
    root.hidden = selection === null;
    quote.setText(selection === null ? '' : preview(selection.text));
  };
  render(port.snapshot().selection);
  const off = port.events.on('selection', (e) => {
    render(e.selection);
  });
  return {
    dispose: () => {
      off();
      root.remove();
    },
  };
}
