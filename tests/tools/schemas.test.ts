import { describe, expect, it } from 'vitest';
import {
  CreateNoteInput,
  EditNoteInput,
  GetActiveNoteInput,
  ReadNoteInput,
  SearchNotesInput,
  toInputSchema,
} from '../../src/tools/schemas';

describe('toInputSchema', () => {
  it('emits an object schema without $schema', () => {
    const schema = toInputSchema(EditNoteInput);
    expect(schema.type).toBe('object');
    expect(schema.required).toEqual(['edits']);
    expect('$schema' in schema).toBe(false);
  });
});

describe('input schemas', () => {
  it('validates bounds', () => {
    expect(ReadNoteInput.safeParse({ path: 'a.md' }).success).toBe(true);
    expect(SearchNotesInput.safeParse({ query: '' }).success).toBe(false);
    expect(SearchNotesInput.safeParse({ query: 'x'.repeat(201) }).success).toBe(false);
    expect(EditNoteInput.safeParse({ edits: [] }).success).toBe(false);
    expect(EditNoteInput.safeParse({ edits: [{ find: '', replace: 'b' }] }).success).toBe(false);
    expect(EditNoteInput.safeParse({ edits: [{ find: 'a', replace: '' }] }).success).toBe(true);
    const many = Array.from({ length: 21 }, () => ({ find: 'a', replace: 'b' }));
    expect(EditNoteInput.safeParse({ edits: many }).success).toBe(false);
    expect(CreateNoteInput.safeParse({ path: 'a.md', content: '' }).success).toBe(true);
    expect(GetActiveNoteInput.safeParse({}).success).toBe(true);
  });
});
