const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const WIKILINK = /!?\[\[([^\]|#^\n]+)(?:[#^][^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g;

export function unescapeHtml(s: string): string {
  return s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}

export function safeHref(href: string): string | null {
  try {
    const url = new URL(unescapeHtml(href).trim());
    return SAFE_PROTOCOLS.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function appendExternalLink(parent: HTMLElement, href: string, fill: (a: HTMLElement) => void): boolean {
  const safe = safeHref(href);
  if (safe === null) return false;
  const a = parent.createEl('a', {
    cls: 'external-link',
    attr: { href: safe, target: '_blank', rel: 'noopener noreferrer' },
  });
  fill(a);
  return true;
}

export function appendTextWithWikilinks(parent: HTMLElement, text: string): void {
  let last = 0;
  for (const m of text.matchAll(WIKILINK)) {
    const target = (m[1] ?? '').trim();
    if (target === '') continue;
    if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    parent.createEl('a', {
      cls: 'internal-link',
      text: (m[2] ?? target).trim(),
      attr: { 'data-href': target, href: target },
    });
    last = m.index + m[0].length;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}
