import { z } from 'zod';

export const GetActiveNoteInput = z.object({});

export const ReadNoteInput = z.object({
  path: z.string().describe('Vault-relative path of the note, ending in .md'),
});

export const SearchNotesInput = z.object({
  query: z.string().min(1).max(200).describe('Words to look for in note names, headings and tags'),
});

export const EditNoteInput = z.object({
  path: z.string().optional().describe('Vault-relative note path. Defaults to the active note'),
  edits: z
    .array(
      z.object({
        find: z.string().min(1).describe('Exact text to find. Must match exactly once'),
        replace: z.string().describe('Replacement text'),
      }),
    )
    .min(1)
    .max(20),
});

export const CreateNoteInput = z.object({
  path: z.string().describe('Vault-relative path for the new note, ending in .md'),
  content: z.string().describe('Markdown content of the new note'),
});

export type JsonSchemaObject = Record<string, unknown>;

export function toInputSchema(schema: z.ZodType): JsonSchemaObject {
  const json = z.toJSONSchema(schema, { target: 'draft-7' }) as JsonSchemaObject;
  delete json.$schema;
  return json;
}
