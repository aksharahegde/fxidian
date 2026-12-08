import type { TFile } from 'obsidian';
import { applyEdits } from './edits';
import { CHAT_OFF_LIMITS, isChatLog } from './guards';
import { checkNotePath } from './paths';
import { isError, parseInput } from './read-tools';
import { CreateNoteInput, EditNoteInput, toInputSchema } from './schemas';
import type { FxHostToolLike, ToolDeps } from './types';

const OPEN_FAILED = 'Created, but could not open the note.';
const CONFLICT = 'The note changed while waiting for approval. Read it again and retry.';

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function ensureFolders(deps: ToolDeps, path: string): Promise<void> {
  const parts = path.split('/').slice(0, -1);
  let current = '';
  for (const part of parts) {
    current = current ? current + '/' + part : part;
    if (!deps.app.vault.getAbstractFileByPath(current)) await deps.app.vault.createFolder(current);
  }
}

async function commitEdit(deps: ToolDeps, file: TFile, before: string, after: string): Promise<boolean> {
  try {
    await deps.app.vault.process(file, (cur) => {
      if (cur !== before) throw new Error('conflict');
      return after;
    });
    return true;
  } catch (err) {
    if (message(err) === 'conflict') return false;
    throw err;
  }
}

async function editNote(deps: ToolDeps, input: unknown, executionId: string): Promise<unknown> {
  const args = parseInput(EditNoteInput, input);
  if (isError(args)) return args;
  const raw = args.path ?? deps.turn.current?.activePath ?? '';
  const { app, settings } = deps;
  const checked = checkNotePath(raw, settings().chatFolder, app.vault.configDir);
  if (!checked.ok) return { error: checked.error };
  const file = app.vault.getFileByPath(checked.path);
  if (!file) return { error: 'Note not found: ' + checked.path };
  if (isChatLog(app, file)) return { error: CHAT_OFF_LIMITS };
  let approved = false;
  try {
    const before = await app.vault.read(file);
    const result = applyEdits(before, args.edits);
    if (!result.ok) return { error: result.error };
    const decision = await deps.approver.confirm({
      tool: 'edit_note',
      path: checked.path,
      before,
      after: result.after,
      callId: executionId,
    });
    if (!decision.approved) {
      deps.reporter.report({ callId: executionId, name: 'edit_note', outcome: 'rejected' });
      return { rejected: true };
    }
    approved = true;
    if (!(await commitEdit(deps, file, before, result.after))) {
      deps.reporter.report({ callId: executionId, name: 'edit_note', outcome: 'failed' });
      return { error: CONFLICT };
    }
    deps.reporter.report({ callId: executionId, name: 'edit_note', outcome: 'applied' });
    return { ok: true, path: checked.path };
  } catch (err) {
    if (approved) deps.reporter.report({ callId: executionId, name: 'edit_note', outcome: 'failed' });
    return { error: message(err) };
  }
}

async function createNote(deps: ToolDeps, input: unknown, executionId: string): Promise<unknown> {
  const args = parseInput(CreateNoteInput, input);
  if (isError(args)) return args;
  const { app, settings } = deps;
  const target = args.path.includes('/') ? args.path : settings().brainstormFolder + '/' + args.path;
  const checked = checkNotePath(target, settings().chatFolder, app.vault.configDir);
  if (!checked.ok) return { error: checked.error };
  if (app.vault.getAbstractFileByPath(checked.path)) {
    return { error: 'A note already exists at ' + checked.path + '.' };
  }
  let approved = false;
  try {
    const decision = await deps.approver.confirm({
      tool: 'create_note',
      path: checked.path,
      before: '',
      after: args.content,
      callId: executionId,
    });
    if (!decision.approved) {
      deps.reporter.report({ callId: executionId, name: 'create_note', outcome: 'rejected' });
      return { rejected: true };
    }
    approved = true;
    await ensureFolders(deps, checked.path);
    const file = await app.vault.create(checked.path, args.content);
    const opened = await app.workspace.getLeaf('tab').openFile(file, { active: false }).then(() => true, () => false);
    deps.reporter.report({ callId: executionId, name: 'create_note', outcome: 'applied' });
    return opened ? { ok: true, path: checked.path } : { ok: true, path: checked.path, note: OPEN_FAILED };
  } catch (err) {
    if (approved) deps.reporter.report({ callId: executionId, name: 'create_note', outcome: 'failed' });
    return { error: message(err) };
  }
}

export function writeTools(deps: ToolDeps): FxHostToolLike[] {
  const edit: FxHostToolLike = {
    name: 'edit_note',
    description:
      'Edit a note with find/replace pairs. Each find must match exactly once. The user approves the diff first. Defaults to the active note.',
    inputSchema: toInputSchema(EditNoteInput),
    writes: true,
    execute: (input, context) => editNote(deps, input, context.executionId),
  };
  const create: FxHostToolLike = {
    name: 'create_note',
    description:
      'Create a new note. A bare file name goes in the brainstorm folder. Refuses to overwrite. The user approves first.',
    inputSchema: toInputSchema(CreateNoteInput),
    writes: true,
    execute: (input, context) => createNote(deps, input, context.executionId),
  };
  return [edit, create];
}
