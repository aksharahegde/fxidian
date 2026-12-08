export const TOOL_NAMES = [
  'get_active_note',
  'read_note',
  'search_notes',
  'edit_note',
  'create_note',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export const WRITE_TOOLS: readonly ToolName[] = ['edit_note', 'create_note'];
