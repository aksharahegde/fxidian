const SAFE_LANGS = new Set([
  'js', 'javascript', 'ts', 'typescript', 'jsx', 'tsx', 'json', 'yaml', 'yml', 'toml', 'ini', 'py', 'python',
  'rb', 'ruby', 'go', 'rust', 'rs', 'java', 'kotlin', 'swift', 'c', 'cpp', 'c++', 'cs', 'csharp', 'php', 'sh',
  'bash', 'zsh', 'shell', 'powershell', 'sql', 'html', 'css', 'scss', 'xml', 'md', 'markdown', 'diff', 'text',
  'txt', 'plaintext', 'latex', 'tex', 'r', 'lua', 'dart', 'scala', 'haskell', 'elixir', 'erlang', 'clojure',
  'dockerfile', 'makefile', 'graphql', 'regex',
]);

const FENCE = /^((?:\s*>)*\s*(?:(?:[-*+]|\d+[.)])\s+)?)(`{3,}|~{3,})(.*)$/;
const INLINE_CODE = /(`+)(?!`)((?:(?!\1)[\s\S])*?)\1(?!`)/g;
const REMOTE_IMAGE = /!\[([^\]]*)\]\(\s*((?:https?:)?\/\/[^)\s]*)[^)]*\)/gi;
const RISKY_TAG = /<(\/?)(img|iframe|video|audio|source|embed|object)\b/gi;
const BLOCKED_ELEMENTS = 'iframe,object,embed';
const MEDIA_ELEMENTS = 'img,video,audio,source';

function sanitizeInfo(info: string): string {
  const word = info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (word === '' || SAFE_LANGS.has(word)) return info;
  return 'text';
}

function sanitizeInline(line: string): string {
  return line
    .replace(INLINE_CODE, (whole, ticks: string, content: string) =>
      /^\s*\$?=/.test(content) ? `${ticks}\u{200B}${content}${ticks}` : whole,
    )
    .replace(REMOTE_IMAGE, (_whole, alt: string, url: string) => `[${alt}](${url})`)
    .replace(RISKY_TAG, '&lt;$1$2');
}

export function sanitizeMarkdown(md: string): string {
  let open: { char: string; len: number } | null = null;
  return md
    .split('\n')
    .map((line) => {
      const m = FENCE.exec(line);
      const marks = m?.[2] ?? '';
      if (open) {
        if (m && marks[0] === open.char && marks.length >= open.len && (m[3] ?? '').trim() === '') open = null;
        return line;
      }
      if (!m) return sanitizeInline(line);
      open = { char: marks[0] ?? '`', len: marks.length };
      return `${m[1] ?? ''}${marks}${sanitizeInfo(m[3] ?? '')}`;
    })
    .join('\n');
}

function isSafeUrl(url: string): boolean {
  const u = url.trim();
  if (/^(app:\/\/|data:|blob:)/i.test(u)) return true;
  return !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
}

function urlsOf(el: Element): string[] {
  const src = el.getAttribute('src');
  const srcset = el.getAttribute('srcset') ?? '';
  const fromSet = srcset.split(',').map((s) => s.trim().split(/\s+/)[0] ?? '').filter((s) => s !== '');
  return [...(src === null ? [] : [src]), ...fromSet];
}

export function neutralizeRemote(el: HTMLElement): void {
  for (const node of Array.from(el.querySelectorAll(BLOCKED_ELEMENTS))) node.remove();
  for (const node of Array.from(el.querySelectorAll(MEDIA_ELEMENTS))) {
    const bad = urlsOf(node).find((u) => !isSafeUrl(u));
    if (bad === undefined) continue;
    node.removeAttribute('src');
    node.removeAttribute('srcset');
    const span = document.createElement('span');
    span.className = 'fxidian-blocked-remote';
    span.textContent = bad;
    node.replaceWith(span);
  }
}
