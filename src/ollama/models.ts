import type { ShowResponse, TagsResponse } from './schemas';

export interface ModelInfo {
  name: string;
  contextLength: number | null;
  supportsTools: boolean;
  supportsThinking: boolean;
}

export function isChatModel(capabilities: string[]): boolean {
  return capabilities.includes('completion') && !capabilities.includes('embedding');
}

export function contextFromModelInfo(info: ShowResponse['model_info']): number | null {
  if (!info) return null;
  for (const [key, value] of Object.entries(info)) {
    if (key.endsWith('.context_length') && typeof value === 'number') return value;
  }
  return null;
}

export function toModelInfo(
  name: string,
  capabilities: string[],
  contextLength: number | null,
): ModelInfo | null {
  if (!isChatModel(capabilities)) return null;
  return {
    name,
    contextLength,
    supportsTools: capabilities.includes('tools'),
    supportsThinking: capabilities.includes('thinking'),
  };
}

export function fromTagEntry(entry: TagsResponse['models'][number]): ModelInfo | null {
  if (!entry.capabilities) return null;
  return toModelInfo(entry.name, entry.capabilities, entry.details?.context_length ?? null);
}
