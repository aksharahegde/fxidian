import type { ChatSnapshot } from './events';

export type SnapshotFields = Omit<ChatSnapshot, 'messages'>;

export function initialSnapshot(): SnapshotFields {
  return {
    status: 'idle',
    models: [],
    selected: null,
    modelHint: null,
    context: { path: null, include: true },
    selection: null,
    banner: null,
    reason: null,
  };
}
