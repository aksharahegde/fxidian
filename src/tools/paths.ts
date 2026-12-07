export type PathResult = { ok: true; path: string } | { ok: false; error: string };

const normalizeFolder = (folder: string): string =>
  folder.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase();

export function isInFolder(path: string, folder: string): boolean {
  const base = normalizeFolder(folder);
  if (!base) return false;
  const lower = path.toLowerCase();
  return lower === base || lower.startsWith(base + '/');
}

export function checkNotePath(raw: string, chatFolder: string): PathResult {
  const path = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!path) return { ok: false, error: 'Path must not be empty.' };
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
    return { ok: false, error: 'Use a vault-relative path.' };
  }
  if (path.split('/').includes('..')) {
    return { ok: false, error: 'Path must not contain "..".' };
  }
  if (isInFolder(path, '.obsidian')) {
    return { ok: false, error: 'The .obsidian folder is off limits.' };
  }
  if (isInFolder(path, chatFolder)) {
    return { ok: false, error: 'Chat history files are off limits.' };
  }
  if (!path.toLowerCase().endsWith('.md')) {
    return { ok: false, error: 'Only .md notes are supported.' };
  }
  return { ok: true, path };
}
