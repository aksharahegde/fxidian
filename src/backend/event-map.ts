import type { ChatEvent } from './types';

export type TurnEventLike =
  | { type: 'text_delta'; delta: string }
  | { type: 'reasoning_delta'; delta: string }
  | { type: 'user_message' }
  | { type: 'tool_start'; id: string; name: string; input?: unknown; inputPreview?: unknown }
  | { type: 'tool_end'; id: string; name: string; isError?: boolean; content?: string };

export function mapTurnEvent(ev: TurnEventLike): ChatEvent | null {
  switch (ev.type) {
    case 'text_delta':
      return { type: 'text', delta: ev.delta };
    case 'reasoning_delta':
      return { type: 'reasoning', delta: ev.delta };
    case 'tool_start':
      return { type: 'tool_start', id: ev.id, name: ev.name, input: ev.input ?? ev.inputPreview };
    case 'tool_end':
      return { type: 'tool_end', id: ev.id, name: ev.name, isError: ev.isError === true, ...(ev.content === undefined ? {} : { content: ev.content }) };
    case 'user_message':
      return null;
  }
}
