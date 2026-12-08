import { INSTRUCTIONS_BYTE_LIMIT, SettingsSchema } from './settings';

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export const URL_ERROR = 'Enter a valid http(s) URL.';
export const FOLDER_ERROR = 'Enter a folder path.';
export const NUM_CTX_ERROR = 'Enter a positive whole number, or leave blank.';

export function validateUrl(raw: string): Validation<string> {
  const r = SettingsSchema.shape.ollamaBaseUrl.safeParse(raw.trim());
  return r.success ? { ok: true, value: r.data } : { ok: false, error: URL_ERROR };
}

export function validateFolder(raw: string): Validation<string> {
  const r = SettingsSchema.shape.chatFolder.safeParse(raw);
  return r.success ? { ok: true, value: r.data } : { ok: false, error: FOLDER_ERROR };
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
