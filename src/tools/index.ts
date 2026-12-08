import { readTools } from './read-tools';
import { TOOL_NAMES } from './names';
import type { FxHostToolLike, ToolDeps } from './types';
import { writeTools } from './write-tools';

export function buildTools(deps: ToolDeps): FxHostToolLike[] {
  const all = [...readTools(deps), ...writeTools(deps)];
  return TOOL_NAMES.flatMap((name) => all.find((tool) => tool.name === name) ?? []);
}
