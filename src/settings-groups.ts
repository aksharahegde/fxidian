import { Setting, type App } from 'obsidian';
import { ERROR_CLASS, showDesc, validatedText } from './settings-rows';
import type { FxidianSettings } from './settings';
import { instructionsCounter, validateFolder, validateNumCtx, validateUrl } from './settings-validate';
import { FolderSuggest } from './ui/folder-suggest';

export interface GroupContext {
  app: App;
  container: HTMLElement;
  settings: FxidianSettings;
  save: (patch: Partial<FxidianSettings>) => void;
  modelNames: string[];
  testConnection: (baseUrl: string) => Promise<string>;
}

const parseThinking = (v: string): FxidianSettings['thinking'] => (v === 'hide' || v === 'off' ? v : 'show');

const heading = (c: HTMLElement, name: string): void => {
  new Setting(c).setName(name).setHeading();
};

export function buildConnection(ctx: GroupContext): void {
  const { container: c, settings: s } = ctx;
  heading(c, 'Connection');
  let current = s.ollamaBaseUrl;
  validatedText(new Setting(c).setName('Ollama base URL'), {
    initial: s.ollamaBaseUrl,
    desc: 'Where Ollama is listening.',
    validate: validateUrl,
    commit: (url, text) => {
      current = url;
      text.setValue(url);
      ctx.save({ ollamaBaseUrl: url });
    },
  });
  const test = new Setting(c).setName('Test connection').setDesc('Check that Ollama is reachable.');
  test.addButton((b) =>
    b.setButtonText('Test').onClick(() => {
      showDesc(test, 'Testing...', false);
      ctx.testConnection(current).then(
        (label) => { showDesc(test, label, !label.startsWith('Connected')); },
        (err: unknown) => { showDesc(test, err instanceof Error ? err.message : 'Connection test failed.', true); },
      );
    }),
  );
  test.descEl.addClass('fxidian-connection-result');
}

export function buildModel(ctx: GroupContext): void {
  const { container: c, settings: s } = ctx;
  heading(c, 'Model');
  const model = new Setting(c).setName('Default model').setDesc('Model used for new chats.');
  if (ctx.modelNames.length === 0) {
    model.addText((t) =>
      t.setValue(s.defaultModel).setPlaceholder('qwen3:8b').onChange((v) => { ctx.save({ defaultModel: v.trim() }); }),
    );
  } else {
    const names = s.defaultModel === '' || ctx.modelNames.includes(s.defaultModel) ? ctx.modelNames : [s.defaultModel, ...ctx.modelNames];
    model.addDropdown((d) => {
      d.addOption('', 'Select a model');
      for (const n of names) d.addOption(n, n);
      d.setValue(s.defaultModel).onChange((v) => { ctx.save({ defaultModel: v }); });
    });
  }
  new Setting(c)
    .setName('Temperature')
    .setDesc('Sampling temperature, 0 to 2.')
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- required by the spec; harmless on newer Obsidian
    .addSlider((sl) => sl.setLimits(0, 2, 0.1).setValue(s.temperature).setDynamicTooltip().onChange((v) => { ctx.save({ temperature: v }); }));
  new Setting(c)
    .setName('Thinking')
    .setDesc('Show displays the model reasoning. Hide keeps reasoning but does not display it. Off asks thinking models not to reason (faster, may be less accurate). Off applies to new chats and after switching model.')
    .addDropdown((d) => {
      d.addOption('show', 'Show').addOption('hide', 'Hide').addOption('off', 'Off (thinking models)');
      d.setValue(s.thinking).onChange((v) => { ctx.save({ thinking: parseThinking(v) }); });
    });
  validatedText(new Setting(c).setName('Context length'), {
    initial: s.numCtx === null ? '' : String(s.numCtx),
    desc: "Whole number of tokens (num_ctx), blank for the model default. Ollama's OpenAI-compatible endpoint ignores num_ctx, so set OLLAMA_CONTEXT_LENGTH on the Ollama side.",
    validate: validateNumCtx,
    commit: (n) => { ctx.save({ numCtx: n }); },
  });
}

export function buildBehavior(ctx: GroupContext): void {
  const { container: c, settings: s } = ctx;
  heading(c, 'Behavior');
  new Setting(c)
    .setName('Auto-apply edits')
    .setDesc('Apply note edits without a diff or confirmation. Off by default.')
    .addToggle((t) => t.setValue(s.autoApply).onChange((v) => { ctx.save({ autoApply: v }); }));
  const instr = new Setting(c).setName('Instructions override').setDesc('Replaces the default system instructions. Blank uses the default.');
  const counter = instr.infoEl.createDiv({ cls: 'fxidian-counter' });
  const render = (text: string): boolean => {
    const { label, over } = instructionsCounter(text);
    counter.setText(label);
    counter.toggleClass(ERROR_CLASS, over);
    return !over;
  };
  render(s.instructionsOverride);
  instr.addTextArea((t) => t.setValue(s.instructionsOverride).onChange((v) => {
    if (render(v)) ctx.save({ instructionsOverride: v });
  }));
}

export function buildFiles(ctx: GroupContext): void {
  const { container: c, settings: s } = ctx;
  heading(c, 'Files');
  let chatFolder = s.chatFolder;
  const folderRow = (name: string, desc: string, key: 'chatFolder' | 'brainstormFolder'): void => {
    const text = validatedText(new Setting(c).setName(name), {
      initial: s[key],
      desc,
      validate: (raw) =>
        validateFolder(raw, { configDir: ctx.app.vault.configDir, chatFolder: key === 'brainstormFolder' ? chatFolder : undefined }),
      commit: (folder, t) => {
        if (key === 'chatFolder') chatFolder = folder;
        t.setValue(folder);
        ctx.save({ [key]: folder });
      },
    });
    new FolderSuggest(ctx.app, text.inputEl, () => text.inputEl.dispatchEvent(new Event('blur')));
  };
  folderRow('Chat folder', 'Vault folder where chats are stored as Markdown.', 'chatFolder');
  folderRow('Brainstorm folder', 'Vault folder for notes created while brainstorming.', 'brainstormFolder');
  new Setting(c)
    .setName('Autosave chats')
    .setDesc('Write chats to the chat folder as they change.')
    .addToggle((t) => t.setValue(s.autosave).onChange((v) => { ctx.save({ autosave: v }); }));
}
