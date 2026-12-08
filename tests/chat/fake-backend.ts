import type { ChatBackend, ChatEvent, PromptContext, SessionSeed } from '../../src/backend/types';

export type Step = ChatEvent | 'hold' | (() => void) | { throws: Error };

export class FakeBackend implements ChatBackend {
  sends: Array<{ text: string; ctx: PromptContext }> = [];
  resets: Array<{ seed: SessionSeed | undefined; sessionId: string }> = [];

  setModels: string[] = [];
  setModelError: Error | null = null;
  checkpointError: Error | null = null;
  checkpointBytes = new Uint8Array([1]);
  resetError: Error | null = null;

  constructor(public script: Step[] = []) {}

  async *send(text: string, ctx: PromptContext, signal: AbortSignal): AsyncIterable<ChatEvent> {
    this.sends.push({ text, ctx });
    for (const step of this.script) {
      if (step === 'hold') {
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve();
          signal.addEventListener('abort', () => { resolve(); }, { once: true });
        });
        return;
      }
      if (typeof step === 'function') step();
      else if ('throws' in step) throw step.throws;
      else yield step;
      await Promise.resolve();
    }
  }

  setModel(id: string): Promise<void> {
    if (this.setModelError) return Promise.reject(this.setModelError);
    this.setModels.push(id);
    return Promise.resolve();
  }

  reset(seed: SessionSeed | undefined, sessionId: string): Promise<void> {
    if (this.resetError) return Promise.reject(this.resetError);
    this.resets.push({ seed, sessionId });
    return Promise.resolve();
  }

  checkpoint(): Promise<Uint8Array> {
    if (this.checkpointError) return Promise.reject(this.checkpointError);
    return Promise.resolve(this.checkpointBytes);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
