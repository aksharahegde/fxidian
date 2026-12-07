const FORBIDDEN = /[\\/:*?"<>|#^[\]]/g;
const MAX_TITLE = 60;

const pad = (n: number): string => String(n).padStart(2, '0');

export function chatTitle(firstPrompt: string): string {
  const line = firstPrompt.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
  return line.trim().slice(0, MAX_TITLE);
}

export function chatFileName(created: Date, title: string): string {
  const stamp = `${String(created.getFullYear())}-${pad(created.getMonth() + 1)}-${pad(created.getDate())} ${pad(created.getHours())}${pad(created.getMinutes())}`;
  const clean = title.slice(0, MAX_TITLE).replace(FORBIDDEN, '').replace(/\s+/g, ' ').trim();
  return `${stamp} ${clean === '' ? 'Chat' : clean}.md`;
}
