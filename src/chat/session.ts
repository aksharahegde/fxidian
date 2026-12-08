import type { SessionSeed } from '../backend/types';
import type { StoredChat, StoredMessage, StoredTool } from '../history/types';
import type { ToolPillState, UiMessage, UiPart } from './events';

export interface SessionMeta {
  id: string;
  title: string;
  model: string;
  created: Date;
  updated: Date;
  context: string | null;
  extra?: StoredChat['extra'];
}

const toolOutcome = (status: ToolPillState['status']): StoredTool['outcome'] =>
  status === 'done' || status === 'applied' || status === 'rejected' ? status : 'error';

export function messageText(m: UiMessage): string {
  return m.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('');
}

function toStoredMessage(m: UiMessage): StoredMessage {
  const tools = m.parts.flatMap((p): StoredTool[] =>
    p.kind === 'tool'
      ? [{ callId: p.tool.callId, name: p.tool.name, ...(p.tool.target === undefined ? {} : { target: p.tool.target }), outcome: toolOutcome(p.tool.status) }]
      : [],
  );
  return {
    role: m.role,
    time: m.createdAt,
    ...(m.model === undefined ? {} : { model: m.model }),
    text: messageText(m),
    tools,
    ...(m.selection === undefined ? {} : { selection: m.selection }),
  };
}

export function toStoredMessages(messages: UiMessage[]): StoredMessage[] {
  const kept: UiMessage[] = [];
  for (const m of messages) {
    if (m.role === 'assistant' && m.outcome === 'error') {
      if (kept.at(-1)?.role === 'user') kept.pop();
      continue;
    }
    kept.push(m);
  }
  return kept.map(toStoredMessage);
}

export function toStored(messages: UiMessage[], meta: SessionMeta): StoredChat {
  return { ...meta, messages: toStoredMessages(messages) };
}

export function fromStored(chat: StoredChat): UiMessage[] {
  return chat.messages.map((m, i): UiMessage => {
    const parts: UiPart[] = m.tools.map((t) => ({
      kind: 'tool',
      tool: { callId: t.callId, name: t.name, status: t.outcome, ...(t.target === undefined ? {} : { target: t.target }) },
    }));
    if (m.text !== '') parts.push({ kind: 'text', text: m.text });
    return {
      id: `${chat.id}-${String(i)}`,
      role: m.role,
      createdAt: m.time,
      parts,
      ...(m.model === undefined ? {} : { model: m.model }),
      ...(m.selection === undefined ? {} : { selection: m.selection }),
      ...(m.role === 'assistant' ? { outcome: 'complete' as const } : {}),
    };
  });
}

export const errorReason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function retrySeed(lastGood: Uint8Array | null, transcript: StoredMessage[]): SessionSeed {
  return lastGood ? { kind: 'checkpoint', bytes: lastGood, fallback: transcript } : { kind: 'transcript', messages: transcript };
}
