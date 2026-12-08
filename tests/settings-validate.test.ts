import { describe, expect, it } from 'vitest';
import { validateFolder } from '../src/settings-validate';

const opts = { configDir: '.obsidian' };
const PATH_ERROR = 'Enter a folder inside the vault, outside .obsidian.';

describe('validateFolder path guard', () => {
  it('accepts and normalizes a plain folder', () => {
    expect(validateFolder(' a\\b/ ', opts)).toEqual({ ok: true, value: 'a/b' });
  });

  it.each(['../out', 'a/../b', '..', '.obsidian', '.obsidian/plugins', 'a\\..\\b'])('rejects %s', (raw) => {
    expect(validateFolder(raw, opts)).toEqual({ ok: false, error: PATH_ERROR });
  });

  it('honours a custom config dir', () => {
    expect(validateFolder('.config/x', { configDir: '.config' })).toEqual({ ok: false, error: PATH_ERROR });
  });

  it.each(['fxidian-chats', 'fxidian-chats/sub'])('rejects brainstorm folder %s inside the chat folder', (raw) => {
    expect(validateFolder(raw, { ...opts, chatFolder: 'fxidian-chats' })).toEqual({
      ok: false,
      error: 'Brainstorm folder must differ from the chat folder.',
    });
  });

  it('allows a sibling that only shares a prefix with the chat folder', () => {
    expect(validateFolder('fxidian-chats-extra', { ...opts, chatFolder: 'fxidian-chats' })).toEqual({
      ok: true,
      value: 'fxidian-chats-extra',
    });
  });

  it('still rejects a blank folder', () => {
    expect(validateFolder('  ', opts)).toEqual({ ok: false, error: 'Enter a folder path.' });
  });
});
