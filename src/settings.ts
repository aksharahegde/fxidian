import { z } from 'zod';

export const INSTRUCTIONS_BYTE_LIMIT = 65536;

const folderSetting = (fallback: string) =>
  z
    .string()
    .transform((v) =>
      v
        .replace(/\\/g, '/')
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s !== '')
        .join('/'),
    )
    .pipe(z.string().min(1))
    .default(fallback);

const urlSetting = z
  .url({ protocol: /^https?$/ })
  .transform((v) => v.replace(/\/+$/, ''))
  .default('http://127.0.0.1:11434');

export const SettingsSchema = z.object({
  ollamaBaseUrl: urlSetting,
  defaultModel: z.string().default(''),
  temperature: z.number().min(0).max(2).default(0.7),
  thinking: z.enum(['show', 'hide', 'off']).default('show'),
  numCtx: z.number().int().positive().nullable().default(null),
  instructionsOverride: z.string().default(''),
  autoApply: z.boolean().default(false),
  brainstormFolder: folderSetting('Brainstorm'),
  chatFolder: folderSetting('fxidian-chats'),
  autosave: z.boolean().default(true),
  lastChatId: z.string().nullable().default(null),
});

export type FxidianSettings = z.infer<typeof SettingsSchema>;

export function parseSettings(raw: unknown): FxidianSettings {
  const source: Record<string, unknown> =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(SettingsSchema.shape)) {
    const parsed = schema.safeParse(source[key]);
    result[key] = parsed.success ? parsed.data : schema.parse(undefined);
  }
  return SettingsSchema.parse(result);
}
