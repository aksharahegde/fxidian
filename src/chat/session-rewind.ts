import type { SessionHost } from './session-manager';
import type { SelectionAttachment } from './events';
import { errorReason, messageText, retrySeed, toStoredMessages } from './session';

export async function rewindChat(
  h: SessionHost,
  id: string,
  lastGood: Uint8Array | null,
): Promise<{ text: string; selection: SelectionAttachment | null } | null> {
  const { messages } = h.state;
  const reply = messages.at(-1);
  const prompt = messages.at(-2);
  if (reply?.role !== 'assistant' || reply.outcome !== 'error' || prompt?.role !== 'user') return null;
  const kept = messages.slice(0, -2);
  const seed = retrySeed(lastGood, toStoredMessages(kept));
  try {
    await h.deps.backend.reset(seed, id);
  } catch (err) {
    h.deps.notify(`Couldn't retry: ${errorReason(err)}`);
    return null;
  }
  h.emit({ type: 'chat-loaded', messages: kept });
  return { text: messageText(prompt), selection: prompt.selection ?? null };
}
