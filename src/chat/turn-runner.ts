import type { ToolOutcome } from '../approval/channel';
import type { ChatBackend, ChatEvent, PromptContext } from '../backend/types';
import { OllamaCorsError, OllamaUnreachableError } from '../ollama/errors';
import { TOOL_NAMES, WRITE_TOOLS, type ToolName } from '../tools/names';
import type { ChatViewEvent, ToolStatus } from './events';
import { inputSummary, toolErrorText } from './tool-info';
import type { ToolCallTracker } from './tool-tracker';

export type TurnResult = 'complete' | 'stopped' | 'error';

export interface RunTurnArgs {
  backend: ChatBackend;
  text: string;
  ctx: PromptContext;
  signal: AbortSignal;
  messageId: string;
  tracker: ToolCallTracker;
  outcomes: Map<string, ToolOutcome>;
  emit: (e: ChatViewEvent) => void;
  showReasoning?: boolean;
}

const isToolName = (name: string): name is ToolName => (TOOL_NAMES as readonly string[]).includes(name);

function targetOf(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const { path, query } = input as { path?: unknown; query?: unknown };
  if (typeof path === 'string') return path;
  return typeof query === 'string' ? query : undefined;
}

function endStatus(name: ToolName, outcome: ToolOutcome | undefined, isError: boolean): ToolStatus {
  if (outcome === 'applied' || outcome === 'rejected') return outcome;
  if (outcome === 'failed' || isError || WRITE_TOOLS.includes(name)) return 'error';
  return 'done';
}

function handle(e: ChatEvent, a: RunTurnArgs, names: Map<string, ToolName>): void {
  switch (e.type) {
    case 'text':
      a.emit({ type: 'text-delta', messageId: a.messageId, delta: e.delta });
      return;
    case 'reasoning':
      if (a.showReasoning === false) return;
      a.emit({ type: 'reasoning-delta', messageId: a.messageId, delta: e.delta });
      return;
    case 'tool_start': {
      if (!isToolName(e.name)) return;
      names.set(e.id, e.name);
      a.tracker.start(e.id, e.name);
      const detail = inputSummary(e.name, e.input);
      const tool = { callId: e.id, name: e.name, target: targetOf(e.input), status: 'running' as const, ...(detail && { detail }) };
      a.emit({ type: 'tool', messageId: a.messageId, tool });
      return;
    }
    case 'tool_end': {
      const name = names.get(e.id);
      if (!name) return;
      names.delete(e.id);
      const status = endStatus(name, a.outcomes.get(e.id), e.isError);
      const error = status === 'error' ? toolErrorText(name, e.content) : undefined;
      a.tracker.resolve(e.id);
      a.emit({ type: 'tool', messageId: a.messageId, tool: { callId: e.id, name, status, ...(error && { error }) } });
      return;
    }
    case 'done':
      return;
  }
}

export async function runTurn(a: RunTurnArgs): Promise<TurnResult> {
  const names = new Map<string, ToolName>();
  const end = (outcome: TurnResult, error?: string): TurnResult => {
    if (outcome === 'stopped') {
      for (const [callId, name] of names) a.emit({ type: 'tool', messageId: a.messageId, tool: { callId, name, status: 'error', error: 'stopped' } });
    }
    a.emit({ type: 'turn-ended', messageId: a.messageId, outcome, error });
    return outcome;
  };
  try {
    for await (const e of a.backend.send(a.text, a.ctx, a.signal)) {
      if (a.signal.aborted) break;
      handle(e, a, names);
    }
    return end(a.signal.aborted ? 'stopped' : 'complete');
  } catch (err) {
    if (a.signal.aborted) return end('stopped');
    if (err instanceof OllamaCorsError || err instanceof OllamaUnreachableError) {
      end('error', err.message);
      throw err;
    }
    return end('error', err instanceof Error ? err.message : String(err));
  }
}
