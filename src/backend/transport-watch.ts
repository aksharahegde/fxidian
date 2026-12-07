import { OllamaCorsError, OllamaUnreachableError } from '../ollama/errors';
import { probeOllama } from '../ollama/probe';
import type { BackendDeps } from './engine-options';

const CLEAN_STOPS = new Set(['end_turn', 'cancelled']);

export function isFetchFailure(message: string): boolean {
  return message === 'TypeError' || message.includes('Failed to fetch');
}

export class TransportWatch {
  private failed = false;

  reset(): void {
    this.failed = false;
  }

  note(message: string): void {
    if (isFetchFailure(message)) this.failed = true;
  }

  endedBadly(stopReason: string): boolean {
    return this.failed && !CLEAN_STOPS.has(stopReason);
  }

  async classify(error: unknown, deps: Pick<BackendDeps, 'probe' | 'settings'>): Promise<unknown> {
    if (error instanceof TypeError && isFetchFailure(error.message)) this.failed = true;
    if (!this.failed) return error;
    const reachable = await (deps.probe ?? probeOllama)(deps.settings().ollamaBaseUrl);
    return reachable ? new OllamaCorsError() : new OllamaUnreachableError();
  }
}
