import type { Banner } from './events';

export function unreachableBanner(baseUrl: string): Banner {
  return { kind: 'error', message: `Can't reach Ollama at ${baseUrl}.`, actions: ['retry', 'open-settings'] };
}

export function corsBanner(): Banner {
  return {
    kind: 'error',
    message: 'Ollama blocked the request (CORS).',
    code: 'OLLAMA_ORIGINS=app://obsidian.md',
    hint: 'Restart Ollama after setting it.',
    actions: ['retry'],
  };
}
