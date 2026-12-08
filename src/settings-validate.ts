import { INSTRUCTIONS_BYTE_LIMIT, SettingsSchema } from './settings';

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export const URL_ERROR = 'Enter a valid http(s) URL.';
export const FOLDER_ERROR = 'Enter a folder path.';
export const NUM_CTX_ERROR = 'Enter a positive whole number, or leave blank.';

export function validateUrl(raw: string): Validation<string> {
  const r = SettingsSchema.shape.ollamaBaseUrl.safeParse(raw.trim());
  return r.success ? { ok: true, value: r.data } : { ok: false, error: URL_ERROR };
}

export const FOLDER_PATH_ERROR = 'Enter a folder inside the vault, outside .obsidian.';
export const FOLDER_CONFLICT_ERROR = 'Brainstorm folder must differ from the chat folder.';

export interface FolderRules {
  configDir: string;
  chatFolder?: string;
}

const isWithin = (path: string, folder: string): boolean => path === folder || path.startsWith(folder + '/');

export function validateFolder(raw: string, rules: FolderRules): Validation<string> {
  const r = SettingsSchema.shape.chatFolder.safeParse(raw);
  if (!r.success) return { ok: false, error: FOLDER_ERROR };
  const path = r.data;
  const config = rules.configDir.replace(/^\/+|\/+$/g, '');
  if (path.split('/').includes('..') || (config !== '' && isWithin(path, config))) {
    return { ok: false, error: FOLDER_PATH_ERROR };
  }
  if (rules.chatFolder !== undefined && isWithin(path, rules.chatFolder)) {
    return { ok: false, error: FOLDER_CONFLICT_ERROR };
  }
  return { ok: true, value: path };
}

export function validateNumCtx(raw: string): Validation<number | null> {
  const text = raw.trim();
  if (text === '') return { ok: true, value: null };
  const r = /^\d+$/.test(text) ? SettingsSchema.shape.numCtx.safeParse(Number(text)) : null;
  return r?.success ? { ok: true, value: r.data } : { ok: false, error: NUM_CTX_ERROR };
}

export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

export const instructionsCounter = (text: string): { label: string; over: boolean } => {
  const n = byteLength(text);
  return { label: `${String(n)} / ${String(INSTRUCTIONS_BYTE_LIMIT)} bytes`, over: n > INSTRUCTIONS_BYTE_LIMIT };
};
