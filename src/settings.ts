import { z } from 'zod';

export const SettingsSchema = z.object({
  ollamaBaseUrl: z.url().default('http://127.0.0.1:11434'),
  defaultModel: z.string().default(''),
  temperature: z.number().min(0).max(2).default(0.7),
  numCtx: z.number().int().positive().nullable().default(null),
  instructionsOverride: z.string().default(''),
  autoApply: z.boolean().default(false),
  brainstormFolder: z.string().default('Brainstorm'),
  chatFolder: z.string().default('fxidian-chats'),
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
