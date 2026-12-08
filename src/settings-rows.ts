import type { Setting, TextComponent } from 'obsidian';
import type { Validation } from './settings-validate';

export const ERROR_CLASS = 'fxidian-setting-error';

export function showDesc(setting: Setting, text: string, isError: boolean): void {
  setting.descEl.setText(text);
  setting.descEl.toggleClass(ERROR_CLASS, isError);
}

interface ValidatedTextOptions<T> {
  initial: string;
  desc: string;
  placeholder?: string;
  validate: (raw: string) => Validation<T>;
  commit: (value: T, text: TextComponent) => void;
}

export function validatedText<T>(setting: Setting, opts: ValidatedTextOptions<T>): TextComponent {
  let component: TextComponent | undefined;
  setting.setDesc(opts.desc);
  setting.addText((text) => {
    component = text;
    text.setValue(opts.initial);
    if (opts.placeholder !== undefined) text.setPlaceholder(opts.placeholder);
    text.inputEl.addEventListener('blur', () => {
      const result = opts.validate(text.getValue());
      if (!result.ok) {
        showDesc(setting, result.error, true);
        return;
      }
      showDesc(setting, opts.desc, false);
      opts.commit(result.value, text);
    });
  });
  if (!component) throw new Error('text component not created');
  return component;
}
