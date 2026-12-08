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

export function noModelsBanner(): Banner {
  return {
    kind: 'warning',
    message: 'No chat models found. Run ollama pull qwen3:8b.',
    code: 'ollama pull qwen3:8b',
    actions: ['retry'],
  };
}

export const NO_TOOLS_HINT = "This model can't use tools: no note edits or search.";

export const missingModelHint = (model: string, current: string): string => `${model} not installed, using ${current}.`;

export function modelSwitchBanner(reason: string): Banner {
  return { kind: 'error', message: `Couldn't switch model: ${reason}`, actions: ['retry'] };
}
