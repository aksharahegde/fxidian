import type { ChatControllerPort } from '../chat/port';
import type { ChatStatus } from '../chat/events';

export interface ChatUiState {
  status: ChatStatus;
  reason: string | null;
  selected: string | null;
  path: string | null;
  include: boolean;
}

export interface StateTracker {
  get(): ChatUiState;
  dispose(): void;
}

export const isBlocked = (s: ChatUiState): boolean => s.status === 'disabled' || s.selected === null;

export function trackState(port: ChatControllerPort, onChange: (s: ChatUiState) => void): StateTracker {
  const snap = port.snapshot();
  let state: ChatUiState = {
    status: snap.status,
    reason: snap.reason,
    selected: snap.selected,
    path: snap.context.path,
    include: snap.context.include,
  };
  const update = (patch: Partial<ChatUiState>): void => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const ev = port.events;
  const offs = [
    ev.on('status', (e) => {
      update({ status: e.status, reason: e.reason ?? null });
    }),
    ev.on('models', (e) => {
      update({ selected: e.selected });
    }),
    ev.on('context', (e) => {
      update({ path: e.context.path, include: e.context.include });
    }),
  ];
  return {
    get: () => state,
    dispose: () => {
      for (const off of offs) off();
    },
  };
}
