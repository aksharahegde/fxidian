import { DropdownComponent } from 'obsidian';
import type { ChatControllerPort } from '../chat/port';
import type { ModelOption } from '../chat/events';
import { iconButton, mutedLine, type Part } from './dom';

const logError = (err: unknown): void => {
  console.error('fxidian:', err);
};

export function mountHeader(parent: HTMLElement, port: ChatControllerPort, openHistory: () => void): Part {
  const root = parent.createDiv({ cls: 'fxidian-header' });
  const bar = root.createDiv({ cls: 'fxidian-header-bar' });
  const dropdown = new DropdownComponent(bar);
  dropdown.selectEl.addClass('fxidian-model-select');
  const history = iconButton(bar, 'history', 'Chat history', openHistory);
  const create = iconButton(bar, 'plus', 'New chat', () => {
    void port.newChat().catch(logError);
  });
  const hint = mutedLine(root, '');
  dropdown.onChange((id) => {
    void port.setModel(id).catch(logError);
  });

  const initial = port.snapshot();
  let generating = initial.status === 'generating';
  let loading = initial.models.length === 0 && initial.status !== 'disabled';
  let models: ModelOption[] = initial.models;
  let selected = initial.selected;

  const renderModels = (): void => {
    dropdown.selectEl.empty();
    if (models.length === 0) {
      dropdown.addOption('', loading ? 'Loading models…' : 'No models found');
    } else {
      for (const m of models) dropdown.addOption(m.id, m.label);
      if (selected !== null) dropdown.setValue(selected);
    }
  };
  const renderDisabled = (): void => {
    dropdown.setDisabled(generating || models.length === 0);
    history.disabled = generating;
    create.disabled = generating;
  };
  const renderHint = (text: string | null): void => {
    hint.setText(text ?? '');
    hint.hidden = text === null;
  };

  renderModels();
  renderDisabled();
  renderHint(initial.modelHint);

  const offs = [
    port.events.on('status', (e) => {
      generating = e.status === 'generating';
      if (e.status === 'disabled' && loading) {
        loading = false;
        renderModels();
      }
      renderDisabled();
    }),
    port.events.on('models', (e) => {
      loading = false;
      models = e.models;
      selected = e.selected;
      renderModels();
      renderDisabled();
    }),
    port.events.on('model-hint', (e) => {
      renderHint(e.text);
    }),
  ];
  return {
    dispose: () => {
      for (const off of offs) off();
      root.remove();
    },
  };
}
