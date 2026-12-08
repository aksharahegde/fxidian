import { describe, expect, it } from 'vitest';
import { parseSettings } from '../src/settings';

const DEFAULTS = {
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  defaultModel: '',
  temperature: 0.7,
  thinking: 'show',
  numCtx: null,
  instructionsOverride: '',
  autoApply: false,
  brainstormFolder: 'Brainstorm',
  chatFolder: 'fxidian-chats',
  autosave: true,
  lastChatId: null,
};

describe('parseSettings', () => {
  it('returns defaults for undefined', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULTS);
  });

  it('keeps valid fields and resets invalid ones', () => {
    const s = parseSettings({ temperature: 5, chatFolder: 'x' });
    expect(s.chatFolder).toBe('x');
    expect(s.temperature).toBe(0.7);
  });

  it('falls back to show for an invalid thinking value', () => {
    expect(parseSettings({ thinking: 'loud' }).thinking).toBe('show');
    expect(parseSettings({ thinking: 'off' }).thinking).toBe('off');
  });

  it('normalizes folders', () => {
    expect(parseSettings({ chatFolder: '' }).chatFolder).toBe('fxidian-chats');
    expect(parseSettings({ chatFolder: 'fxidian-chats/' }).chatFolder).toBe('fxidian-chats');
    expect(parseSettings({ chatFolder: '\\Logs\\Chats\\' }).chatFolder).toBe('Logs/Chats');
    expect(parseSettings({ brainstormFolder: ' Brainstorm ' }).brainstormFolder).toBe('Brainstorm');
    expect(parseSettings({ brainstormFolder: '/ / ' }).brainstormFolder).toBe('Brainstorm');
  });

  it('normalizes the base URL and restricts the protocol', () => {
    expect(parseSettings({ ollamaBaseUrl: 'http://127.0.0.1:11434/' }).ollamaBaseUrl).toBe('http://127.0.0.1:11434');
    expect(parseSettings({ ollamaBaseUrl: 'ftp://x' }).ollamaBaseUrl).toBe(DEFAULTS.ollamaBaseUrl);
  });

  it('falls back to the default URL for an invalid URL', () => {
    expect(parseSettings({ ollamaBaseUrl: 'nope' }).ollamaBaseUrl).toBe(DEFAULTS.ollamaBaseUrl);
  });
});
