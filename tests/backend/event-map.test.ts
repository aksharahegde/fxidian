import { describe, expect, it } from 'vitest';
import { mapTurnEvent } from '../../src/backend/event-map';

describe('mapTurnEvent', () => {
  it('maps deltas and drops user_message', () => {
    expect(mapTurnEvent({ type: 'text_delta', delta: 'a' })).toEqual({ type: 'text', delta: 'a' });
    expect(mapTurnEvent({ type: 'reasoning_delta', delta: 'b' })).toEqual({ type: 'reasoning', delta: 'b' });
    expect(mapTurnEvent({ type: 'user_message' })).toBeNull();
  });

  it('uses inputPreview for a truncated tool_start', () => {
    expect(mapTurnEvent({ type: 'tool_start', id: '1', name: 'read_note', inputPreview: '{"pa' })).toEqual({
      type: 'tool_start',
      id: '1',
      name: 'read_note',
      input: '{"pa',
    });
  });

  it('passes tool_end content through', () => {
    expect(mapTurnEvent({ type: 'tool_end', id: '1', name: 'x', isError: false, content: '{"error":"no"}' })).toEqual({
      type: 'tool_end',
      id: '1',
      name: 'x',
      isError: false,
      content: '{"error":"no"}',
    });
  });

  it('maps tool_end error flag', () => {
    expect(mapTurnEvent({ type: 'tool_end', id: '1', name: 'x', isError: true })).toEqual({
      type: 'tool_end',
      id: '1',
      name: 'x',
      isError: true,
    });
  });
});
